// Dependency-free SMTP mailer (implicit TLS, STARTTLS or plain) + admin-managed settings.
// The SMTP password is encrypted at rest (AES-256-GCM, key derived from JWT_SECRET) and
// is never sent back to any client.
import net from 'net';
import tls from 'tls';
import crypto from 'crypto';
import os from 'os';
import { config } from './config.js';
import { getSetting, setSetting } from './db.js';

const KEY = crypto.createHash('sha256').update(`smtp:${config.jwtSecret}`).digest();

function seal(plain) {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('hex')}:${c.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}
function unseal(blob) {
  try {
    const [v, iv, tag, enc] = String(blob || '').split(':');
    if (v !== 'v1') return '';
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv, 'hex'));
    d.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([d.update(Buffer.from(enc, 'hex')), d.final()]).toString('utf8');
  } catch { return ''; }
}

const DEFAULTS = {
  smtp_enabled: '0', smtp_host: '', smtp_port: '587', smtp_secure: 'starttls', // none | starttls | ssl
  smtp_user: '', smtp_from_name: 'mivoo', smtp_from_email: '',
  otp_ttl_minutes: '10', require_email_verification: '1', min_signup_age: '13', require_phone: '1',
};

export function authSettings() {
  const o = {};
  for (const [k, d] of Object.entries(DEFAULTS)) o[k] = getSetting(k, d);
  return o;
}
// What the admin panel sees: everything except the password itself.
export function publicSmtpSettings() {
  return { ...authSettings(), smtp_pass_set: getSetting('smtp_pass_enc', '') ? '1' : '0' };
}
const BOOL = new Set(['smtp_enabled', 'require_email_verification', 'require_phone']);
export function saveAuthSettings(input = {}) {
  const errors = [];
  for (const k of Object.keys(DEFAULTS)) {
    if (!(k in input)) continue;
    let v = String(input[k] ?? '').trim();
    if (BOOL.has(k)) v = v === '1' || v === 'true' ? '1' : '0';
    if (k === 'smtp_port' && !(Number(v) > 0 && Number(v) < 65536)) { errors.push('Port must be 1–65535'); continue; }
    if (k === 'smtp_secure' && !['none', 'starttls', 'ssl'].includes(v)) { errors.push('Invalid security mode'); continue; }
    if (k === 'otp_ttl_minutes' && !(Number(v) >= 3 && Number(v) <= 60)) { errors.push('Code lifetime must be 3–60 minutes'); continue; }
    if (k === 'min_signup_age' && !(Number(v) >= 0 && Number(v) <= 21)) { errors.push('Minimum age must be 0–21'); continue; }
    if (k === 'smtp_from_email' && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { errors.push('From email is not valid'); continue; }
    if (/[\r\n]/.test(v)) { errors.push('Invalid characters'); continue; }
    setSetting(k, v.slice(0, 200));
  }
  if (typeof input.smtp_pass === 'string' && input.smtp_pass !== '') setSetting('smtp_pass_enc', seal(input.smtp_pass));
  if (input.smtp_pass_clear) setSetting('smtp_pass_enc', '');
  return errors;
}

export function smtpReady() {
  const s = authSettings();
  return s.smtp_enabled === '1' && !!s.smtp_host && !!(s.smtp_from_email || s.smtp_user);
}

// ---- Minimal SMTP client ---------------------------------------------------
function smtpSend({ host, port, secure, user, pass, from, to, subject, text, html, attachments = [] }, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    let sock; let buf = ''; let waiter = null; let done = false;
    const fail = (e) => { if (done) return; done = true; clearTimeout(timer); try { sock?.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); };
    const timer = setTimeout(() => fail(new Error('SMTP timeout')), timeoutMs);
    const finish = () => { if (done) return; done = true; clearTimeout(timer); try { sock.end(); } catch {} resolve(); };

    const onData = (d) => {
      buf += d.toString('utf8');
      for (;;) {
        const lines = buf.split('\r\n');
        if (lines.length < 2) return;
        // A reply is complete at the first line shaped "NNN text" (space after the code).
        let end = -1;
        for (let i = 0; i < lines.length - 1; i++) if (/^\d{3}( |$)/.test(lines[i])) { end = i; break; }
        if (end < 0) return;
        const reply = lines.slice(0, end + 1);
        buf = lines.slice(end + 1).join('\r\n');
        if (waiter) { const w = waiter; waiter = null; w(reply); }
      }
    };
    const read = () => new Promise((r) => { waiter = r; });
    const cmd = async (line, ok) => {
      if (line !== null) sock.write(`${line}\r\n`);
      const reply = await read();
      const code = Number(reply[reply.length - 1].slice(0, 3));
      if (!ok.includes(code)) throw new Error(`SMTP ${code}: ${reply.join(' ').slice(0, 160)}`);
      return reply;
    };
    const attach = (s) => { sock = s; s.on('data', onData); s.on('error', fail); s.on('close', () => { if (!done) fail(new Error('Connection closed')); }); };

    const run = async () => {
      await cmd(null, [220]);
      const name = os.hostname() || 'localhost';
      let ehlo = await cmd(`EHLO ${name}`, [250]);
      if (secure === 'starttls') {
        if (!ehlo.some((l) => /STARTTLS/i.test(l))) throw new Error('Server does not support STARTTLS');
        await cmd('STARTTLS', [220]);
        const raw = sock;
        raw.removeAllListeners('data'); raw.removeAllListeners('error'); raw.removeAllListeners('close');
        buf = '';
        const t = tls.connect({ socket: raw, servername: host, rejectUnauthorized: true });
        await new Promise((res, rej) => { t.once('secureConnect', res); t.once('error', rej); });
        attach(t);
        ehlo = await cmd(`EHLO ${name}`, [250]);
      }
      if (user && pass) {
        const caps = ehlo.join(' ').toUpperCase();
        if (secure === 'none' && config.isProd) throw new Error('Refusing to send credentials without TLS');
        if (/AUTH[^\n]*PLAIN/.test(caps) || !/AUTH[^\n]*LOGIN/.test(caps)) {
          await cmd(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`).toString('base64')}`, [235]);
        } else {
          await cmd('AUTH LOGIN', [334]);
          await cmd(Buffer.from(user).toString('base64'), [334]);
          await cmd(Buffer.from(pass).toString('base64'), [235]);
        }
      }
      await cmd(`MAIL FROM:<${from.email}>`, [250]);
      await cmd(`RCPT TO:<${to}>`, [250, 251]);
      await cmd('DATA', [354]);
      const boundary = `b_${crypto.randomBytes(8).toString('hex')}`;
      const enc = (s) => `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`;
      const b64 = (s) => (Buffer.from(s, 'utf8').toString('base64').match(/.{1,76}/g) || []).join('\r\n');
      const domain = from.email.split('@')[1] || 'localhost';
      const body = [
        `--${boundary}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(text),
        `--${boundary}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(html),
        `--${boundary}--`, '',
      ];
      const alternative = `Content-Type: multipart/alternative; boundary="${boundary}"`;
      let content = [alternative, '', ...body];
      if (attachments.length) {
        // multipart/related so the HTML can show an attached image by its Content-ID.
        const outer = `r_${crypto.randomBytes(8).toString('hex')}`;
        content = [`Content-Type: multipart/related; boundary="${outer}"`, '', `--${outer}`, alternative, '', ...body];
        for (const a of attachments) {
          content.push(`--${outer}`, `Content-Type: ${a.contentType}; name="${a.filename}"`, 'Content-Transfer-Encoding: base64',
            `Content-Disposition: ${a.cid ? 'inline' : 'attachment'}; filename="${a.filename}"`);
          if (a.cid) content.push(`Content-ID: <${a.cid}>`);
          content.push('', (a.content.toString('base64').match(/.{1,76}/g) || []).join('\r\n'));
        }
        content.push(`--${outer}--`, '');
      }
      const msg = [
        `From: ${enc(from.name)} <${from.email}>`, `To: <${to}>`, `Subject: ${enc(subject)}`,
        `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${domain}>`,
        'MIME-Version: 1.0', ...content,
      ].join('\r\n');
      sock.write(`${msg}\r\n.\r\n`);
      const reply = await read();
      if (!reply[reply.length - 1].startsWith('250')) throw new Error(`SMTP rejected message: ${reply.join(' ').slice(0, 160)}`);
      try { sock.write('QUIT\r\n'); } catch {}
      finish();
    };

    const onConnect = () => run().catch(fail);
    try {
      if (secure === 'ssl') attach(tls.connect({ host, port, servername: host, rejectUnauthorized: true }, onConnect));
      else { const s = net.connect({ host, port }); attach(s); s.once('connect', onConnect); }
    } catch (e) { fail(e); }
  });
}

export async function sendMail({ to, subject, text, html, attachments }) {
  const s = authSettings();
  if (!smtpReady()) throw new Error('Email is not configured. An admin must set up SMTP first.');
  const pass = unseal(getSetting('smtp_pass_enc', ''));
  const email = s.smtp_from_email || s.smtp_user;
  await smtpSend({
    host: s.smtp_host, port: Number(s.smtp_port) || 587, secure: s.smtp_secure,
    user: s.smtp_user, pass, from: { name: s.smtp_from_name || 'mivoo', email }, to, subject, text, html, attachments,
  });
}

// ---- Branded templates -----------------------------------------------------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const SITE = 'https://mig33app.com';

// Branded, table-based HTML (works in Gmail/Outlook/Apple Mail). Colours follow the app's Aurora theme.
function shell({ preheader, heading, bodyHtml, name, footer = 'Never share this code with anyone &mdash; NAME staff will never ask for it.' }) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#e8f2fb;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8f2fb"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:22px;overflow:hidden;box-shadow:0 14px 40px rgba(8,64,120,.18)">
<tr><td align="center" style="background:#0aa5ec;background-image:linear-gradient(135deg,#09b4f3 0%,#0a86d6 55%,#3a6fe0 100%);padding:30px 24px 26px">
<img src="${SITE}/icons/logo.png?v=2" width="150" alt="${esc(name)}" style="display:block;border:0;outline:none;height:auto;margin:0 auto;background:#ffffff;border-radius:16px;padding:12px 16px">
<div style="color:#ffffff;font-size:23px;font-weight:800;letter-spacing:.2px;margin-top:16px">${esc(heading)}</div>
</td></tr>
<tr><td style="padding:28px 28px 6px;color:#1e293b;font-size:15.5px;line-height:1.6">${bodyHtml}</td></tr>
<tr><td style="padding:6px 28px 26px"><div style="height:1px;background:#e6eef6"></div></td></tr>
<tr><td align="center" style="padding:0 28px 8px">
<img src="${SITE}/levels/m0.png" width="34" height="34" alt="" style="vertical-align:middle;border:0">
<span style="color:#64748b;font-size:13px;vertical-align:middle">&nbsp;Chat, play and make friends on ${esc(name)}</span></td></tr>
<tr><td align="center" style="padding:6px 28px 26px"><a href="${SITE}" style="display:inline-block;background:#f4f8fc;border:1px solid #d5e4f2;color:#0a6fb8;text-decoration:none;font-weight:700;font-size:13px;padding:9px 20px;border-radius:999px">Open ${esc(name)}</a></td></tr>
</table>
<div style="max-width:520px;color:#8a9bb0;font-size:11.5px;line-height:1.6;padding:16px 18px;text-align:center">${footer.replace('NAME', esc(name))}<br>Sent by ${esc(name)} &middot; <a href="${SITE}" style="color:#8a9bb0">mig33app.com</a></div>
</td></tr></table></body></html>`;
}

export function otpEmail({ code, purpose, minutes, name = 'mivoo' }) {
  const kinds = {
    reset: { title: 'Reset your password', lead: 'Use this code to choose a new password for your account.', word: 'password reset' },
    verify: { title: 'Verify your email', lead: 'Confirm this is your email address to keep using your account.', word: 'verification' },
    register: { title: 'Welcome to ' + name + '!', lead: 'You are one step away. Enter this code to finish creating your account.', word: 'verification' },
  };
  const k = kinds[purpose] || kinds.register;
  const text = `${k.title}\n\n${k.lead}\nYour code: ${code}\nIt expires in ${minutes} minutes.\n\nIf you did not request this, ignore this email. Never share this code with anyone.`;
  const digits = String(code).split('').map((d) => `<td align="center" style="width:46px;height:58px;background:#f0f8ff;border:2px solid #b9dcf7;border-radius:12px;font:800 30px/58px 'Segoe UI',Arial,sans-serif;color:#0a6fb8">${esc(d)}</td>`).join('<td style="width:6px"></td>');
  const bodyHtml = `<p style="margin:0 0 18px">${esc(k.lead)}</p>
<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:6px auto 10px"><tr>${digits}</tr></table>
<p style="margin:14px 0 0;text-align:center;color:#64748b;font-size:13.5px">This code expires in <b style="color:#0a6fb8">${minutes} minutes</b>.</p>
<p style="margin:18px 0 0;color:#94a3b8;font-size:12.5px;text-align:center">Didn&rsquo;t ask for this? You can safely ignore this email.</p>`;
  const html = shell({ preheader: `${code} is your ${name} ${k.word} code`, heading: k.title, bodyHtml, name });
  return { subject: `${code} is your ${name} ${k.word} code`, text, html };
}

const nepalTime = (iso) => `${new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kathmandu' }).format(new Date(iso))} (Nepal time)`;
const icsText = (v) => String(v).replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\r?\n/g, '\\n');
const icsDate = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');

export function ticketEmail({ event, ticket, username, png, name = 'mivoo' }) {
  const when = nepalTime(event.starts_at);
  const where = [event.venue, event.city].filter(Boolean).join(', ');
  const paid = ticket.price_paid ? `${ticket.price_paid.toLocaleString('en-US')} mivooCredit` : 'Free';
  const text = `Your ticket for ${event.title}\n\nName: ${username}\nWhen: ${when}\nWhere: ${where}\nType: ${ticket.tier_name || 'General'}\nPrice: ${paid}\nTicket code: ${ticket.code}\n\nShow the QR code (or the ticket code) at the entrance. It admits one person, once. You can also open it in the ${name} app under Events > My tickets.`;
  const row = (k, v) => `<tr><td style="padding:4px 0;color:#64748b;width:84px;vertical-align:top">${k}</td><td style="padding:4px 0;font-weight:700">${esc(v)}</td></tr>`;
  const bodyHtml = `<p style="margin:0 0 14px">Hi ${esc(username)}, you are in! Show this QR code at the entrance.</p>
<div style="text-align:center;margin:0 0 6px"><img src="cid:ticketqr" width="220" height="220" alt="Ticket QR code" style="border:1px solid #e6eef6;border-radius:14px"></div>
<div style="text-align:center;font:800 22px 'Courier New',monospace;letter-spacing:3px;margin-bottom:16px">${esc(ticket.code)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${row('Event', event.title)}${row('When', when)}${row('Where', where)}${row('Type', ticket.tier_name || 'General')}${row('Price', paid)}</table>${event.lat != null ? `<p style="margin:12px 0 0"><a href="https://www.google.com/maps/dir/?api=1&amp;destination=${Number(event.lat)},${Number(event.lon)}">📍 Get directions</a></p>` : ''}
<p style="margin:16px 0 0;color:#94a3b8;font-size:12.5px">This ticket admits one person, once. Do not share it.</p>`;
  const html = shell({ preheader: `Your ticket for ${event.title}: ${ticket.code}`, heading: 'Your event ticket', bodyHtml, name, footer: 'Do not forward this email: anyone with the code can use your ticket.' });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//mivoo//Events//EN', 'BEGIN:VEVENT', `UID:ticket-${ticket.id}@mig33app.com`, `DTSTAMP:${icsDate(ticket.created_at)}`,
    `DTSTART:${icsDate(event.starts_at)}`, `DTEND:${icsDate(event.ends_at)}`, `SUMMARY:${icsText(event.title)}`, `LOCATION:${icsText(where)}`, `DESCRIPTION:${icsText(`Ticket code ${ticket.code}`)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  return {
    subject: `Your ticket: ${event.title}`.slice(0, 150),
    text,
    html,
    attachments: [
      { cid: 'ticketqr', filename: 'ticket-qr.png', contentType: 'image/png', content: png },
      { filename: 'event.ics', contentType: 'text/calendar; charset=utf-8', content: Buffer.from(ics, 'utf8') },
    ],
  };
}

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
  smtp_user: '', smtp_from_name: 'mig33', smtp_from_email: '',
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
function smtpSend({ host, port, secure, user, pass, from, to, subject, text, html }, timeoutMs = 20000) {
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
      const msg = [
        `From: ${enc(from.name)} <${from.email}>`, `To: <${to}>`, `Subject: ${enc(subject)}`,
        `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${domain}>`,
        'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${boundary}"`, '',
        `--${boundary}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(text),
        `--${boundary}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(html),
        `--${boundary}--`, '',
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

export async function sendMail({ to, subject, text, html }) {
  const s = authSettings();
  if (!smtpReady()) throw new Error('Email is not configured. An admin must set up SMTP first.');
  const pass = unseal(getSetting('smtp_pass_enc', ''));
  const email = s.smtp_from_email || s.smtp_user;
  await smtpSend({
    host: s.smtp_host, port: Number(s.smtp_port) || 587, secure: s.smtp_secure,
    user: s.smtp_user, pass, from: { name: s.smtp_from_name || 'mig33', email }, to, subject, text, html,
  });
}

// ---- Branded templates -----------------------------------------------------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function otpEmail({ code, purpose, minutes, name = 'mig33' }) {
  const title = purpose === 'reset' ? 'Reset your password' : 'Verify your email';
  const lead = purpose === 'reset'
    ? 'Use this code to choose a new password.'
    : 'Welcome! Use this code to finish creating your account.';
  const text = `${title}\n\n${lead}\nYour code: ${code}\nIt expires in ${minutes} minutes.\n\nIf you did not request this, ignore this email. Never share this code with anyone.`;
  const digits = String(code).split('').map((d) => `<td style="width:44px;height:54px;background:#eef6ff;border:1px solid #bcd9f5;border-radius:10px;font:800 28px/54px 'Segoe UI',Arial,sans-serif;color:#0b5394;text-align:center">${esc(d)}</td><td style="width:6px"></td>`).join('');
  const html = `<!doctype html><html><body style="margin:0;background:#eaf3fb;padding:24px 12px;font-family:'Segoe UI',Arial,sans-serif">
<table role="presentation" align="center" width="100%" style="max-width:480px;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 8px 28px rgba(5,51,76,.15)">
<tr><td style="background:#1e9bf0;padding:26px;text-align:center;color:#fff"><div style="font-size:28px;font-weight:900;letter-spacing:.5px">${esc(name)}</div><div style="opacity:.9;font-size:13px;margin-top:4px">${esc(title)}</div></td></tr>
<tr><td style="padding:26px 24px 8px;color:#334155;font-size:15px;line-height:1.5">${esc(lead)}</td></tr>
<tr><td align="center" style="padding:10px 24px 6px"><table role="presentation"><tr>${digits}</tr></table></td></tr>
<tr><td style="padding:14px 24px 4px;text-align:center;color:#64748b;font-size:13px">This code expires in <b>${minutes} minutes</b>.</td></tr>
<tr><td style="padding:18px 24px 26px;color:#94a3b8;font-size:12px;line-height:1.5;text-align:center">Didn't request this? You can safely ignore this email.<br/>Never share this code with anyone. ${esc(name)} staff will never ask for it.</td></tr>
</table></body></html>`;
  return { subject: `${code} is your ${name} ${purpose === 'reset' ? 'password reset' : 'verification'} code`, text, html };
}

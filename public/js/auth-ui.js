// Animated sign-in / sign-up / forgot-password flow with email OTP verification.
import { appealDialog } from './safety-ui.js';
import { api, collectClientMeta } from './api.js';
import { COUNTRIES, flagFor } from './countries.js';
import { DIAL } from './dialcodes.js';
import { celebrate } from './celebrate.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TZ = { 'Asia/Kathmandu': 'NP', 'Asia/Katmandu': 'NP', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK', 'Asia/Karachi': 'PK', 'Asia/Thimphu': 'BT', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Muscat': 'OM', 'Asia/Bahrain': 'BH', 'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Bangkok': 'TH', 'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Hong_Kong': 'HK', 'Asia/Shanghai': 'CN', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Tehran': 'IR', 'Asia/Baghdad': 'IQ', 'Asia/Jerusalem': 'IL', 'Asia/Beirut': 'LB', 'Asia/Amman': 'JO', 'Asia/Kabul': 'AF', 'Asia/Tashkent': 'UZ', 'Asia/Almaty': 'KZ', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Warsaw': 'PL', 'Europe/Lisbon': 'PT', 'Europe/Athens': 'GR', 'Europe/Istanbul': 'TR', 'Europe/Moscow': 'RU', 'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Africa/Cairo': 'EG', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA', 'Africa/Casablanca': 'MA', 'Africa/Accra': 'GH', 'Africa/Addis_Ababa': 'ET', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Mexico_City': 'MX', 'America/Sao_Paulo': 'BR', 'America/Argentina/Buenos_Aires': 'AR', 'America/Bogota': 'CO', 'America/Lima': 'PE', 'America/Santiago': 'CL', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Perth': 'AU', 'Pacific/Auckland': 'NZ' };
const CODES = new Set(COUNTRIES.map(([c]) => c));

async function detectCountry() {
  try { const g = await api.get('/auth/geo'); if (g.country) return { cc: g.country, how: 'location' }; } catch {}
  try {
    const tz = TZ[Intl.DateTimeFormat().resolvedOptions().timeZone]; if (tz) return { cc: tz, how: 'timezone' };
    const m = (navigator.language || '').match(/[-_]([A-Za-z]{2})$/); if (m && CODES.has(m[1].toUpperCase())) return { cc: m[1].toUpperCase(), how: 'language' };
  } catch {}
  return { cc: '', how: '' };
}

function strength(pw) {
  let n = 0;
  if (pw.length >= 8) n++;
  if (pw.length >= 12) n++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) n++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) n++;
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) n = Math.min(n, 1);
  return n; // 0..4
}
const STR_LABEL = ['Too weak', 'Weak', 'Okay', 'Good', 'Strong'];
const STR_COLOR = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#16a34a'];

const eye = (on) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${on ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/>' : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'}</svg>`;

function field({ name, type = 'text', icon, ph, ac = '', extra = '', pw = false, value = '' }) {
  return `<label class="au-f"><span class="au-ic">${icon}</span>
    <input name="${name}" type="${type}" placeholder="${ph}" autocomplete="${ac}" value="${esc(value)}" ${extra}/>
    ${pw ? `<button type="button" class="au-eye" data-eye aria-label="Show password">${eye(false)}</button>` : ''}
    <span class="au-st" data-st="${name}"></span></label>`;
}

export function mountAuth({ onSession, showError }) {
  // An invite link (?ref=CODE) is remembered until the person signs up.
  try { const ref = new URLSearchParams(location.search).get('ref'); if (ref) localStorage.setItem('mik_ref', ref.slice(0, 16)); } catch {}
  const stage = $('#auth-stage');
  const errEl = $('#auth-error');
  const S = { view: 'login', step: 1, cfg: { emailVerification: false, requirePhone: true, minAge: 13, otpMinutes: 10 }, detected: null,
    reg: { username: '', email: '', password: '', dob: '', country: '', dial: '', phone: '', gender: '' }, dialTouched: false,
    remember: true, pendingEmail: '', timer: null, resetEmail: '' };

  const setErr = (m) => {
    errEl.textContent = m || '';
    if (m) { const c = $('.auth-card'); c.classList.remove('au-shake'); void c.offsetWidth; c.classList.add('au-shake'); }
  };
  const busy = (btn, on, label) => { btn.disabled = on; btn.classList.toggle('au-busy', on); if (label) btn.querySelector('span').textContent = on ? label : btn.dataset.label; };
  const clearTimer = () => { clearInterval(S.timer); S.timer = null; };

  api.get('/auth/config').then((c) => { S.cfg = c; if (S.view === 'register') renderReg(); }).catch(() => {});
  S.detectP = detectCountry().then((d) => { S.detected = d; if (!S.reg.country && d.cc) { S.reg.country = d.cc; if (!S.dialTouched) S.reg.dial = DIAL[d.cc] || ''; } return d; });

  const swap = (html, dir = 1) => {
    stage.classList.remove('au-in-l', 'au-in-r'); stage.innerHTML = html; void stage.offsetWidth;
    stage.classList.add(dir >= 0 ? 'au-in-r' : 'au-in-l');
    $$('[data-eye]', stage).forEach((b) => (b.onclick = () => {
      const i = b.parentElement.querySelector('input'); const show = i.type === 'password';
      i.type = show ? 'text' : 'password'; b.innerHTML = eye(show);
    }));
  };
  const submitBtn = (label) => `<button type="submit" class="au-btn" data-label="${label}"><span>${label}</span><i class="au-spin"></i></button>`;

  // ---- tabs --------------------------------------------------------------------
  $$('.tab').forEach((t) => (t.onclick = () => {
    $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
    go(t.dataset.tab === 'register' ? 'register' : 'login');
  }));
  function go(view, dir = 1) {
    clearTimer(); setErr(''); S.view = view;
    $('.tabs').classList.toggle('hidden', view === 'forgot' || (view === 'register' && S.step === 3));
    if (view === 'login') renderLogin(dir); else if (view === 'register') { S.step = 1; renderReg(dir); } else renderForgot(1, dir);
  }

  // ---- login -------------------------------------------------------------------
  function renderLogin(dir = 1) {
    swap(`<form class="au-form" id="au-login" novalidate>
      ${field({ name: 'login', icon: '👤', ph: 'Username or email', ac: 'username', extra: 'autocapitalize="none" spellcheck="false" required' })}
      ${field({ name: 'password', type: 'password', icon: '🔒', ph: 'Password', ac: 'current-password', pw: true, extra: 'required' })}
      <div class="au-row">
        <label class="au-switch"><input type="checkbox" name="remember" ${S.remember ? 'checked' : ''}/><i></i><span>Remember me</span></label>
        <button type="button" class="au-link" id="au-forgot">Forgot password?</button>
      </div>
      ${submitBtn('Log in')}
      <p class="au-note">🔐 Stay signed in on this device for 30 days. Use it only on devices you trust.</p>
    </form>`, dir);
    $('#au-forgot').onclick = () => go('forgot');
    $('#au-login').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target); const btn = $('.au-btn', e.target);
      const login = String(f.get('login') || '').trim().toLowerCase(); const password = String(f.get('password') || '');
      S.remember = !!f.get('remember'); setErr('');
      if (!login || !password) return setErr('Enter your username/email and password');
      busy(btn, true, 'Signing in…');
      try { const r = await api.post('/auth/login', { login, password, remember: S.remember, client: collectClientMeta() }); onSession(r, S.remember); }
      catch (err) {
        setErr(err.message); busy(btn, false, true);
        if (err.code === 'BANNED') {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'au-link'; b.textContent = ' Appeal this ban';
          b.onclick = () => appealDialog(login, password);
          errEl.appendChild(b);
        }
      }
    };
  }

  // ---- register ----------------------------------------------------------------
  const stepper = () => {
    const names = S.cfg.emailVerification ? ['Account', 'About you', 'Verify'] : ['Account', 'About you'];
    return `<div class="au-steps" style="--n:${names.length}">${names.map((n, i) => `<div class="au-stp ${S.step > i + 1 ? 'done' : ''} ${S.step === i + 1 ? 'on' : ''}"><b>${S.step > i + 1 ? '✓' : i + 1}</b><span>${n}</span></div>`).join('')}<i class="au-bar" style="width:${((S.step - 1) / (names.length - 1)) * 100}%"></i></div>`;
  };
  function renderReg(dir = 1) {
    $('.tabs').classList.toggle('hidden', S.step === 3);
    if (S.step === 1) renderStep1(dir); else if (S.step === 2) renderStep2(dir); else renderStep3(dir);
  }
  function renderStep1(dir) {
    const r = S.reg;
    swap(`<form class="au-form" id="au-r1" novalidate>${stepper()}
      <div class="auth-bonus-pill">Sign up now &amp; get <b>20,000 FREE coins</b> + daily rewards!</div>
      ${field({ name: 'username', icon: '@', ph: 'Username (lowercase, min 6)', ac: 'username', value: r.username, extra: 'maxlength="20" autocapitalize="none" spellcheck="false" required' })}
      <div class="au-hint" id="au-uhint"></div>
      ${field({ name: 'email', type: 'email', icon: '✉️', ph: 'Email address', ac: 'email', value: r.email, extra: 'maxlength="254" required' })}
      ${field({ name: 'password', type: 'password', icon: '🔒', ph: 'Password (8+ with a number)', ac: 'new-password', pw: true, value: r.password, extra: 'maxlength="72" required' })}
      <div class="au-meter"><i id="au-m"></i></div><div class="au-hint" id="au-mt"></div>
      ${submitBtn('Continue →')}
    </form>`, dir);
    const u = $('[name=username]', stage), p = $('[name=password]', stage), em = $('[name=email]', stage);
    let t = null;
    const ust = $('[data-st=username]', stage), uh = $('#au-uhint');
    const checkUser = () => {
      const v = u.value = u.value.toLowerCase().replace(/[^a-z0-9_]/g, ''); ust.textContent = ''; uh.textContent = ''; uh.className = 'au-hint';
      if (!v) return; if (v.length < 6) { uh.textContent = `${6 - v.length} more character(s) needed`; return; }
      clearTimeout(t); ust.innerHTML = '<i class="au-spin dark"></i>';
      t = setTimeout(async () => {
        try { const d = await api.get(`/auth/check?username=${encodeURIComponent(v)}`); if (u.value !== v) return;
          const bad = d.username !== 'free'; ust.textContent = bad ? '✕' : '✓'; ust.className = `au-st ${bad ? 'bad' : 'good'}`;
          uh.textContent = d.username === 'taken' ? 'That username is taken' : d.username === 'reserved' ? 'That username is reserved' : d.username === 'invalid' ? 'Use a–z, 0–9 and _ only' : 'Username is available';
          uh.className = `au-hint ${bad ? 'bad' : 'good'}`; } catch { ust.textContent = ''; }
      }, 350);
    };
    u.oninput = checkUser; if (u.value) checkUser();
    const meter = () => {
      const s = strength(p.value); const m = $('#au-m'); m.style.width = p.value ? `${Math.max(1, s) * 25}%` : '0'; m.style.background = STR_COLOR[s];
      const t2 = $('#au-mt'); t2.textContent = p.value ? `${STR_LABEL[s]}${s < 2 ? ' — use 8+ characters with letters and numbers' : ''}` : ''; t2.style.color = STR_COLOR[s];
    };
    p.oninput = meter; meter();
    $('#au-r1').onsubmit = (e) => {
      e.preventDefault(); setErr('');
      const v = u.value.trim(), mail = em.value.trim().toLowerCase(), pw = p.value;
      if (!/^[a-z0-9_]{6,20}$/.test(v)) return setErr('Username must be lowercase, 6–20 characters (a–z, 0–9, _)');
      if (uh.classList.contains('bad')) return setErr(uh.textContent);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(mail)) return setErr('Enter a valid email address');
      if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return setErr('Password needs 8+ characters with a letter and a number');
      if (pw.toLowerCase().includes(v)) return setErr('Password must not contain your username');
      Object.assign(S.reg, { username: v, email: mail, password: pw }); S.step = 2; renderReg(1);
    };
  }
  function renderStep2(dir) {
    const r = S.reg; const maxDob = new Date(); maxDob.setFullYear(maxDob.getFullYear() - (S.cfg.minAge || 0));
    const det = S.detected?.cc && r.country === S.detected.cc ? `<div class="au-detect">📍 Detected from your ${S.detected.how === 'location' ? 'location' : S.detected.how}. You can change it now — it is locked once your account is created.</div>` : '<div class="au-detect warn">⚠️ Your country cannot be changed after sign-up.</div>';
    const dialOpts = COUNTRIES.filter(([c]) => DIAL[c]).map(([c]) => `<option value="${DIAL[c]}" data-c="${c}" ${DIAL[c] === r.dial && (r.country === c || !COUNTRIES.some(([x]) => x === r.country && DIAL[x] === r.dial)) ? 'selected' : ''}>${flagFor(c)} +${DIAL[c]}</option>`).join('');
    swap(`<form class="au-form" id="au-r2" novalidate>${stepper()}
      <label class="au-lbl">Date of birth</label>
      <label class="au-f"><span class="au-ic">🎂</span><input name="dob" type="date" value="${esc(r.dob)}" max="${maxDob.toISOString().slice(0, 10)}" min="1900-01-01" required/></label>
      <label class="au-lbl">Country</label>
      <label class="au-f"><span class="au-ic">🌍</span><select name="country" required><option value="">Select your country</option>${COUNTRIES.map(([c, n]) => `<option value="${c}" ${c === r.country ? 'selected' : ''}>${flagFor(c)} ${esc(n)}</option>`).join('')}</select></label>
      ${det}
      <label class="au-lbl">Phone number${S.cfg.requirePhone ? '' : ' (optional)'}</label>
      <div class="au-phone"><label class="au-f dial"><select name="dial">${dialOpts}</select></label>
        <label class="au-f"><span class="au-ic">📱</span><input name="phone" type="tel" inputmode="tel" placeholder="Phone number" autocomplete="tel-national" value="${esc(r.phone)}" maxlength="16"/></label></div>
      <label class="au-lbl">Gender <small>(optional)</small></label>
      <div class="au-chips">${[['male', '♂ Male'], ['female', '♀ Female'], ['other', '⚧ Other'], ['', 'Skip']].map(([v, l]) => `<button type="button" class="au-chip ${r.gender === v ? 'on' : ''}" data-g="${v}">${l}</button>`).join('')}</div>
      <label class="au-lbl">Invite code <small>(optional — you both get bonus credits)</small></label>
      <label class="au-f"><span class="au-ic">🤝</span><input name="ref" type="text" placeholder="Friend’s invite code" autocomplete="off" autocapitalize="characters" maxlength="16" value="${esc(r.ref || localStorage.getItem('mik_ref') || '')}"/></label>
      <p class="au-note">By creating an account you agree to the Terms of Use and Privacy Policy. <a href="/child-safety.html" target="_blank" rel="noopener">Child safety</a></p>
      <div class="au-two"><button type="button" class="au-btn ghost" id="au-back"><span>← Back</span></button>${submitBtn(S.cfg.emailVerification ? 'Send code' : 'Create account')}</div>
    </form>`, dir);
    const cs = $('[name=country]', stage), ds = $('[name=dial]', stage);
    cs.onchange = () => { r.country = cs.value; if (!S.dialTouched && DIAL[cs.value]) { ds.value = DIAL[cs.value]; const o = [...ds.options].find((x) => x.dataset.c === cs.value); if (o) o.selected = true; r.dial = DIAL[cs.value]; } };
    ds.onchange = () => { S.dialTouched = true; r.dial = ds.value; };
    if (!r.dial && r.country) ds.value = DIAL[r.country] || ds.value; r.dial = ds.value;
    $$('.au-chip', stage).forEach((c) => (c.onclick = () => { r.gender = c.dataset.g; $$('.au-chip', stage).forEach((x) => x.classList.toggle('on', x === c)); }));
    $('#au-back').onclick = () => { Object.assign(r, { dob: $('[name=dob]', stage).value, phone: $('[name=phone]', stage).value }); S.step = 1; renderReg(-1); };
    // Late geo answer: pre-select once it lands, if the user hasn't chosen yet.
    if (!r.country) S.detectP.then((d) => { if (S.step === 2 && !cs.value && d.cc) { cs.value = d.cc; cs.onchange(); } });
    $('#au-r2').onsubmit = async (e) => {
      e.preventDefault(); setErr('');
      r.dob = $('[name=dob]', stage).value; r.phone = $('[name=phone]', stage).value.trim(); r.country = cs.value; r.dial = ds.value;
      if (!r.dob) return setErr('Enter your date of birth');
      if (new Date(r.dob) > maxDob) return setErr(`You must be at least ${S.cfg.minAge} years old to join`);
      if (!r.country) return setErr('Please choose your country');
      if (S.cfg.requirePhone && !r.phone.replace(/\D/g, '')) return setErr('Enter your phone number');
      const btn = $('button[type=submit]', e.target); busy(btn, true, 'Please wait…');
      try {
        const res = await api.post('/auth/register', { username: r.username, email: r.email, password: r.password, dob: r.dob, country: r.country, gender: r.gender, phoneCode: r.dial, phone: r.phone, ref: ($('[name=ref]', stage)?.value || '').trim(), remember: true, client: collectClientMeta() });
        if (res.verify) { S.pendingEmail = res.email; S.step = 3; S.resendAt = Date.now() + (res.resendIn || 60) * 1000; renderReg(1); }
        else await welcome(res, true);
      } catch (err) { setErr(err.message); busy(btn, false, true); }
    };
  }
  function otpBoxes(onDone) {
    const wrap = $('.au-otp', stage); const ins = $$('input', wrap);
    const read = () => ins.map((i) => i.value).join('');
    ins.forEach((inp, i) => {
      inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(-1); inp.classList.toggle('on', !!inp.value); if (inp.value && ins[i + 1]) ins[i + 1].focus(); if (read().length === 6) onDone(read()); };
      inp.onkeydown = (e) => { if (e.key === 'Backspace' && !inp.value && ins[i - 1]) { ins[i - 1].focus(); ins[i - 1].value = ''; ins[i - 1].classList.remove('on'); } if (e.key === 'ArrowLeft' && ins[i - 1]) ins[i - 1].focus(); if (e.key === 'ArrowRight' && ins[i + 1]) ins[i + 1].focus(); };
      inp.onpaste = (e) => { const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (!t) return; e.preventDefault(); [...t].forEach((d, k) => { ins[k].value = d; ins[k].classList.add('on'); }); ins[Math.min(t.length, 5)].focus(); if (t.length === 6) onDone(t); };
    });
    ins[0].focus();
    return { clear: () => { ins.forEach((i) => { i.value = ''; i.classList.remove('on'); }); ins[0].focus(); wrap.classList.remove('au-shake'); void wrap.offsetWidth; wrap.classList.add('au-shake'); } };
  }
  const otpHtml = () => `<div class="au-otp">${[0, 1, 2, 3, 4, 5].map((i) => `<input inputmode="numeric" pattern="[0-9]*" maxlength="1" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'} aria-label="Digit ${i + 1}"/>`).join('')}</div>`;
  function resendUi(purpose) {
    const btn = $('#au-resend'); clearTimer();
    const tick = () => { const left = Math.max(0, Math.ceil((S.resendAt - Date.now()) / 1000)); if (left > 0) { btn.disabled = true; btn.textContent = `Resend code in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; } else { btn.disabled = false; btn.textContent = 'Resend code'; clearTimer(); } };
    tick(); S.timer = setInterval(tick, 500);
    btn.onclick = async () => {
      btn.disabled = true; setErr('');
      try { const r = await api.post('/auth/resend', { email: purpose === 'reset' ? S.resetEmail : S.pendingEmail, purpose }); S.resendAt = Date.now() + (r.resendIn || 60) * 1000; resendUi(purpose); toastMsg('A new code is on its way ✉️'); }
      catch (e) { setErr(e.message); if (e.retryAfter) S.resendAt = Date.now() + e.retryAfter * 1000; resendUi(purpose); }
    };
  }
  const toastMsg = (m) => { const n = $('#au-toast'); n.textContent = m; n.classList.add('show'); setTimeout(() => n.classList.remove('show'), 2200); };
  function renderStep3(dir) {
    swap(`<div class="au-form au-verify">${stepper()}
      <div class="au-mail"><span>✉️</span></div>
      <h3>Check your email</h3>
      <p class="au-sub">We sent a 6-digit code to<br/><b>${esc(S.pendingEmail)}</b></p>
      ${otpHtml()}
      <button type="button" class="au-btn" id="au-vbtn" data-label="Verify &amp; join"><span>Verify &amp; join</span><i class="au-spin"></i></button>
      <div class="au-row center"><button type="button" class="au-link" id="au-resend">Resend code</button><span class="au-dot">•</span><button type="button" class="au-link" id="au-edit">Change email</button></div>
      <p class="au-note">Code expires in ${S.cfg.otpMinutes || 10} minutes. Check your spam folder too.</p></div>`, dir);
    let sending = false;
    const verify = async (code) => {
      if (sending) return; sending = true; setErr(''); const btn = $('#au-vbtn'); busy(btn, true, 'Verifying…');
      try { const r = await api.post('/auth/verify', { email: S.pendingEmail, code, remember: true, client: collectClientMeta() }); await welcome(r, true); }
      catch (e) { setErr(e.message); busy(btn, false, true); otp.clear(); sending = false; }
    };
    const otp = otpBoxes(verify);
    $('#au-vbtn').onclick = () => { const c = $$('.au-otp input', stage).map((i) => i.value).join(''); if (c.length === 6) verify(c); else setErr('Enter the 6-digit code'); };
    $('#au-edit').onclick = () => { clearTimer(); S.step = 1; renderReg(-1); };
    resendUi('register');
  }
  async function welcome(res, keep) {
    clearTimer(); setErr('');
    swap(`<div class="au-form au-done"><svg viewBox="0 0 52 52" class="au-check"><circle cx="26" cy="26" r="24"/><path d="M14 27l8 8 16-17"/></svg><h3>Welcome to mig33!</h3><p class="au-sub">Your account is ready. 🎁 20,000 free coins added.</p></div>`, 1);
    $('.tabs').classList.add('hidden');
    try { celebrate('jackpot', 'Welcome aboard! 🎉', 'Your 20,000 bonus coins are waiting'); } catch {}
    await new Promise((r) => setTimeout(r, 1500));
    onSession(res, keep);
  }

  // ---- forgot password -----------------------------------------------------------
  function renderForgot(step, dir = 1) {
    $('.tabs').classList.add('hidden');
    if (step === 1) {
      swap(`<form class="au-form" id="au-f1" novalidate>
        <div class="au-mail"><span>🔑</span></div><h3>Forgot password?</h3>
        <p class="au-sub">Enter your account email and we'll send you a 6-digit reset code.</p>
        ${field({ name: 'email', type: 'email', icon: '✉️', ph: 'Email address', ac: 'email', value: S.resetEmail, extra: 'required' })}
        ${submitBtn('Send reset code')}
        <div class="au-row center"><button type="button" class="au-link" id="au-bk">← Back to log in</button></div></form>`, dir);
      $('#au-bk').onclick = () => { $$('.tab')[0].click(); };
      $('#au-f1').onsubmit = async (e) => {
        e.preventDefault(); setErr(''); const em = $('[name=email]', stage).value.trim().toLowerCase(); const btn = $('.au-btn', e.target);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(em)) return setErr('Enter a valid email address');
        busy(btn, true, 'Sending…');
        try { const r = await api.post('/auth/forgot', { email: em }); S.resetEmail = em; S.resendAt = Date.now() + (r.resendIn || 60) * 1000; renderForgot(2, 1); }
        catch (err) { setErr(err.message); busy(btn, false, true); }
      };
    } else {
      swap(`<form class="au-form au-verify" id="au-f2" novalidate>
        <div class="au-mail"><span>✉️</span></div><h3>Enter the code</h3>
        <p class="au-sub">If <b>${esc(S.resetEmail)}</b> has an account, a code is on its way.</p>
        ${otpHtml()}
        ${field({ name: 'password', type: 'password', icon: '🔒', ph: 'New password (8+ with a number)', ac: 'new-password', pw: true, extra: 'maxlength="72" required' })}
        <div class="au-meter"><i id="au-m"></i></div><div class="au-hint" id="au-mt"></div>
        ${submitBtn('Reset password')}
        <div class="au-row center"><button type="button" class="au-link" id="au-resend">Resend code</button><span class="au-dot">•</span><button type="button" class="au-link" id="au-bk">Cancel</button></div></form>`, dir);
      const otp = otpBoxes(() => $('#au-f2').requestSubmit()); resendUi('reset');
      $('#au-bk').onclick = () => $$('.tab')[0].click();
      const p = $('[name=password]', stage);
      p.oninput = () => { const s = strength(p.value); const m = $('#au-m'); m.style.width = p.value ? `${Math.max(1, s) * 25}%` : '0'; m.style.background = STR_COLOR[s]; const t = $('#au-mt'); t.textContent = p.value ? STR_LABEL[s] : ''; t.style.color = STR_COLOR[s]; };
      $('#au-f2').onsubmit = async (e) => {
        e.preventDefault(); setErr('');
        const code = $$('.au-otp input', stage).map((i) => i.value).join('');
        if (code.length !== 6) return setErr('Enter the 6-digit code');
        const btn = $('.au-btn', e.target); busy(btn, true, 'Updating…');
        try { await api.post('/auth/reset', { email: S.resetEmail, code, password: p.value }); toastMsg('Password updated — log in with your new password ✅'); $$('.tab')[0].click(); }
        catch (err) { setErr(err.message); busy(btn, false, true); if (/code|attempt/i.test(err.message)) otp.clear(); }
      };
    }
  }

  go('login');
  return { reset: () => go('login') };
}

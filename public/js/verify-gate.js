// Compulsory email verification for accounts that have not confirmed their address yet.
// Shows a full-screen step that e-mails a 6-digit code; resolves true once verified, false if the user logs out.
import { api } from './api.js';
import { esc } from './ui.js';

export function gateEmail(user, { onLogout } = {}) {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'vg-root';
    document.body.appendChild(root);
    let email = user.email || '';
    let timer = null;
    const done = (v) => { clearInterval(timer); root.remove(); resolve(v); };

    function stepSend(err = '') {
      clearInterval(timer);
      root.innerHTML = `<div class="vg-card">
        <img src="/icons/logo.png?v=2" alt="mivoo.me" class="vg-logo brand-light"/><img src="/icons/logo-dark.png?v=2" alt="mivoo.me" class="vg-logo brand-dark"/>
        <h2>Verify your email</h2>
        <p>To keep your account safe, please confirm your email. We'll send a 6-digit code to:</p>
        <div class="vg-mail"><span>✉️</span><b>${esc(email)}</b></div>
        <div class="vg-err">${esc(err)}</div>
        <button class="vg-btn" id="vg-send">Send code</button>
        <button class="vg-link" id="vg-change">Use a different email</button>
        <button class="vg-link dim" id="vg-out">Log out</button></div>`;
      root.querySelector('#vg-send').onclick = () => send(email);
      root.querySelector('#vg-change').onclick = stepChange;
      root.querySelector('#vg-out').onclick = () => { done(false); onLogout?.(); };
    }

    function stepChange(err = '') {
      root.innerHTML = `<div class="vg-card">
        <img src="/icons/logo.png?v=2" alt="mivoo.me" class="vg-logo brand-light"/><img src="/icons/logo-dark.png?v=2" alt="mivoo.me" class="vg-logo brand-dark"/>
        <h2>Which email should we use?</h2>
        <input class="vg-in" id="vg-em" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(email)}"/>
        <div class="vg-err">${typeof err === 'string' ? esc(err) : ''}</div>
        <button class="vg-btn" id="vg-go">Send code</button>
        <button class="vg-link" id="vg-bk">Back</button></div>`;
      const inp = root.querySelector('#vg-em');
      root.querySelector('#vg-go').onclick = () => send(inp.value.trim().toLowerCase(), true);
      root.querySelector('#vg-bk').onclick = () => stepSend();
      inp.focus();
    }

    async function send(addr, fromChange = false) {
      const btn = root.querySelector('.vg-btn'); btn.disabled = true; btn.textContent = 'Sending…';
      try {
        const r = await api.post('/auth/email/send', { email: addr });
        email = r.email; stepCode(Date.now() + (r.resendIn || 60) * 1000);
      } catch (e) { fromChange ? stepChange(e.message) : stepSend(e.message); }
    }

    function stepCode(resendAt) {
      root.innerHTML = `<div class="vg-card">
        <img src="/icons/logo.png?v=2" alt="mivoo.me" class="vg-logo brand-light"/><img src="/icons/logo-dark.png?v=2" alt="mivoo.me" class="vg-logo brand-dark"/>
        <h2>Enter the code</h2>
        <p>We sent a 6-digit code to<br/><b>${esc(email)}</b></p>
        <div class="au-otp">${[0,1,2,3,4,5].map((i) => `<input inputmode="numeric" pattern="[0-9]*" maxlength="1" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'} aria-label="Digit ${i + 1}"/>`).join('')}</div>
        <div class="vg-err"></div>
        <button class="vg-btn" id="vg-ok">Verify</button>
        <div class="vg-row"><button class="vg-link" id="vg-re">Resend code</button><span>•</span><button class="vg-link" id="vg-ch">Change email</button></div>
        <p class="vg-note">Check your spam folder too. The code expires in 10 minutes.</p></div>`;
      const ins = [...root.querySelectorAll('.au-otp input')];
      const errEl = root.querySelector('.vg-err');
      const read = () => ins.map((i) => i.value).join('');
      let busy = false;
      const submit = async () => {
        const code = read();
        if (code.length !== 6 || busy) { if (code.length !== 6) errEl.textContent = 'Enter the 6-digit code'; return; }
        busy = true; errEl.textContent = '';
        try { await api.post('/auth/email/confirm', { email, code }); user.emailVerified = true; user.email = email; done(true); }
        catch (e) {
          busy = false; errEl.textContent = e.message;
          ins.forEach((i) => { i.value = ''; i.classList.remove('on'); }); ins[0].focus();
        }
      };
      ins.forEach((inp, i) => {
        inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(-1); inp.classList.toggle('on', !!inp.value); if (inp.value && ins[i + 1]) ins[i + 1].focus(); if (read().length === 6) submit(); };
        inp.onkeydown = (e) => { if (e.key === 'Backspace' && !inp.value && ins[i - 1]) { ins[i - 1].focus(); ins[i - 1].value = ''; ins[i - 1].classList.remove('on'); } };
        inp.onpaste = (e) => { const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (!t) return; e.preventDefault(); [...t].forEach((d, k) => { ins[k].value = d; ins[k].classList.add('on'); }); ins[Math.min(t.length, 5)].focus(); if (t.length === 6) submit(); };
      });
      ins[0].focus();
      root.querySelector('#vg-ok').onclick = submit;
      root.querySelector('#vg-ch').onclick = stepChange;
      const re = root.querySelector('#vg-re');
      const tick = () => { const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)); re.disabled = left > 0; re.textContent = left > 0 ? `Resend in ${left}s` : 'Resend code'; };
      tick(); clearInterval(timer); timer = setInterval(tick, 1000);
      re.onclick = async () => {
        re.disabled = true;
        try { const r = await api.post('/auth/email/send', { email }); resendAt = Date.now() + (r.resendIn || 60) * 1000; errEl.textContent = ''; }
        catch (e) { errEl.textContent = e.message; }
        tick();
      };
    }
    stepSend();
  });
}

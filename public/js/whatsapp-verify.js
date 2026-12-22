// "Verify with WhatsApp" on Edit profile. Stays empty until the server has the gateway set up.
import { api } from './api.js';
import { esc, toast } from './ui.js';

export async function mountWhatsappVerify(host) {
  let s;
  try { s = await api.get('/whatsapp/status'); } catch { return; }
  if (!s.enabled || !host.isConnected) return;
  if (s.verified) { host.innerHTML = '<p class="muted">✅ Phone verified</p>'; return; }
  host.innerHTML = `<div class="field">
    ${s.phone ? '' : '<label>Phone number</label><input type="tel" inputmode="tel" placeholder="+97798XXXXXXXX" data-phone/>'}
    <button type="button" class="ui-soft" data-start>Verify with WhatsApp</button>
  </div>`;
  const button = host.querySelector('[data-start]');
  button.onclick = async () => {
    button.disabled = true;
    try {
      const r = await api.post('/whatsapp/start', { phone: host.querySelector('[data-phone]')?.value });
      // A link the user taps: opening WhatsApp by script after a request gets blocked as a pop-up.
      host.innerHTML = `<div class="field"><a class="ui-primary" href="${esc(r.link)}" target="_blank" rel="noopener">Open WhatsApp and press Send</a>
        <small class="muted">Send it from ${esc(r.phone)} within 10 minutes. Waiting…</small></div>`;
      poll(host, Date.now() + 10 * 60 * 1000);
    } catch (e) { button.disabled = false; toast(e.message, 'err'); }
  };
}

function poll(host, until) {
  setTimeout(async () => {
    if (!host.isConnected) return; // left the screen
    if (Date.now() > until) { mountWhatsappVerify(host); return; }
    try {
      if ((await api.get('/whatsapp/status')).verified) { toast('Phone verified', 'ok'); mountWhatsappVerify(host); return; }
    } catch { /* try again */ }
    poll(host, until);
  }, 3000);
}

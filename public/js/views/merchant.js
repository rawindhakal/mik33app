// Become a Merchant Screen (linked from Slide-Out Drawer YOU section).
import { api } from '../api.js';
import { State } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, esc, toast } from '../ui.js';

export async function renderMerchant(root) {
  let status = null;
  try {
    const s = await api.get('/community/settings');
    status = s.merchantStatus;
  } catch {}

  root.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="mc-back">←</button>
          <h2>Become a Merchant</h2>
          <span></span>
        </div>
      </div>

      <div class="v2-page v2-sub-body">
        <div class="v2-about-hero" style="padding:22px 16px">
          <div style="font-size:40px;margin-bottom:6px">🏪</div>
          <h3 style="color:#fff;margin:0 0 6px;font-size:19px">mig33 Community Merchant</h3>
          <span class="v2-about-ver">Official Partner Program · Level ${State.me?.level || 1}</span>
        </div>

        <div class="v2-card" style="padding:16px">
          <h3 style="margin:0 0 8px;font-size:15px">Merchant Benefits</h3>
          <ul style="margin:0;padding-left:18px;font-size:13.5px;line-height:1.7;color:var(--muted)">
            <li>Distinct Merchant badge in chatrooms &amp; profiles</li>
            <li>Host official community gift &amp; game contests</li>
            <li>Dedicated room promotion &amp; priority support</li>
          </ul>
        </div>

        <div class="v2-card" style="padding:16px;margin-top:12px">
          ${status === 'pending'
            ? `<div style="text-align:center;padding:10px">
                 <div style="font-size:32px">✅</div>
                 <h3 style="margin:8px 0 4px">Application Received</h3>
                 <p class="muted" style="font-size:13px">Your Merchant application is currently under review by the mig33 Super Admin team.</p>
               </div>`
            : `<h3 style="margin:0 0 10px;font-size:15px">Apply Now</h3>
               <div class="field"><label>Community / Brand Name</label><input id="mc-biz" maxlength="80" placeholder="e.g. Nepal Legends Hub"/></div>
               <div class="field"><label>Contact Email or Handle</label><input id="mc-contact" maxlength="120" value="${esc(State.me?.email || '')}" placeholder="email@example.com"/></div>
               <div class="field"><label>Why would you make a great Merchant?</label><textarea id="mc-note" rows="3" placeholder="Tell us about your community & rooms…"></textarea></div>
               <button class="btn-primary" id="mc-submit" style="width:100%">Submit Application</button>`}
        </div>
      </div>
    </div>
  `;

  $('#mc-back', root).onclick = () => Tabs.goBack();
  const submit = $('#mc-submit', root);
  if (submit) {
    submit.onclick = async () => {
      try {
        await api.post('/community/merchant-request', {
          businessName: $('#mc-biz', root).value.trim(),
          contact: $('#mc-contact', root).value.trim(),
          note: $('#mc-note', root).value.trim(),
        });
        toast('Merchant application submitted!', 'ok');
        renderMerchant(root);
      } catch (e) { toast(e.message, 'err'); }
    };
  }
}

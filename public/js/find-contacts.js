// "Find from contacts": who in your phone book is on mig33, and whether others may find you.
import { api } from './api.js';
import { State } from './app.js';
import { $, $$, esc, avatarHtml, modal, toast } from './ui.js';
import { viewUser } from './views/usermodal.js';

const canPick = () => 'contacts' in navigator && 'ContactsManager' in window;

// A browser cannot read the address book on its own, so the numbers the person picked stay on
// this device and are looked up again by themselves.
const storeKey = () => `mig33_contact_numbers_${State.me?.id}`;
const saved = () => { try { return JSON.parse(localStorage.getItem(storeKey()) || '[]'); } catch { return []; } };
let cache = null; // { at, key, users }

export async function contactMatches(force = false) {
  const list = saved();
  if (!list.length) return null; // nothing shared yet
  const key = storeKey();
  if (!force && cache && cache.key === key && Date.now() - cache.at < 30 * 60 * 1000) return cache.users;
  const names = new Map(list.map((c) => [c.number, c.name]));
  const { users } = await api.post('/friends/contacts', { numbers: [...names.keys()] });
  cache = { at: Date.now(), key, users: users.map((u) => ({ ...u, contactName: names.get(u.number) || u.number })) };
  return cache.users;
}

export function contactRow(u) {
  return `
    <div class="fc-row">
      <span data-viewuser="${u.id}">${avatarHtml(u.avatar, u.username, 'md', u.activeFrame)}</span>
      <span class="fc-mid" data-viewuser="${u.id}"><b>${esc(u.username)}</b><small>${esc(u.contactName)}</small></span>
      ${u.relation === 'friend' ? '<span class="v2-soft-tag">Friends</span>'
        : u.relation === 'following' ? '<span class="v2-soft-tag">Following</span>'
        : `<button type="button" class="v2-pill-btn primary" data-add="${u.id}">${u.followedBy ? 'Follow back' : 'Follow'}</button>`}
    </div>`;
}

export function bindContactRows(host, onChange) {
  $$('[data-viewuser]', host).forEach((x) => (x.onclick = () => viewUser(Number(x.dataset.viewuser))));
  $$('[data-add]', host).forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try {
      const r = await api.post(`/social/follow/${b.dataset.add}`);
      b.textContent = r.relation?.friend ? 'Friends' : 'Following';
      const u = cache?.users.find((x) => x.id === Number(b.dataset.add));
      if (u) u.relation = r.relation?.friend ? 'friend' : 'following';
      onChange?.();
    } catch (e) { b.disabled = false; toast(e.message, 'err'); }
  }));
}

export async function openFindContacts(onChange) {
  let me;
  try { me = await api.get('/friends/phone'); } catch (e) { return toast(e.message, 'err'); }
  modal('Find from contacts', `
    <div class="fc">
      <div id="fc-me"></div>
      <p class="fc-note">The numbers you choose are only compared with members who allow it. mig33 does not save your contacts.</p>
      ${canPick()
        ? '<button type="button" class="btn-primary" id="fc-pick">Allow contacts</button>'
        : `<textarea id="fc-text" rows="3" placeholder="Paste or type phone numbers, one per line"></textarea>
           <button type="button" class="btn-primary" id="fc-go">Show who is here</button>`}
      <div id="fc-out" aria-live="polite"></div>
      <button type="button" class="btn-ghost" id="fc-forget" ${saved().length ? '' : 'hidden'}>Stop using these contacts on this device</button>
      <button type="button" class="btn-ghost" data-close>Close</button>
    </div>`, (bg) => {
    const paintMe = () => {
      const host = $('#fc-me', bg);
      host.innerHTML = me.phone
        ? `<label class="fc-row fc-me"><span class="fc-mid"><b>Let people find me</b><small>Those who have ${esc(me.phone)} in their contacts see my profile</small></span>
             <span class="v2-switch"><input type="checkbox" id="fc-findable" ${me.findable ? 'checked' : ''}/><span class="v2-sw-track"></span></span></label>`
        : `<div class="fc-add"><b>Want friends to find you?</b><small>Add your number with the country code. You can then choose to be shown.</small>
             <div class="fc-line"><input id="fc-phone" type="tel" placeholder="+977 98XXXXXXXX" autocomplete="tel"/><button type="button" class="btn-ghost" id="fc-add">Add</button></div></div>`;
      const sw = $('#fc-findable', bg);
      if (sw) sw.onchange = async () => {
        try { await api.patch('/community/settings', { privacy: { find_by_phone: sw.checked } }); me.findable = sw.checked; }
        catch (e) { sw.checked = !sw.checked; toast(e.message, 'err'); }
      };
      const add = $('#fc-add', bg);
      if (add) add.onclick = async () => {
        try { me = await api.post('/friends/phone', { phone: $('#fc-phone', bg).value }); paintMe(); }
        catch (e) { toast(e.message, 'err'); }
      };
    };
    paintMe();

    const forget = $('#fc-forget', bg);
    const show = async (force) => {
      const out = $('#fc-out', bg);
      forget.hidden = !saved().length;
      if (!saved().length) { out.innerHTML = ''; return; }
      out.innerHTML = '<p class="fc-note">Looking…</p>';
      try {
        const users = await contactMatches(force);
        out.innerHTML = users.length ? users.map(contactRow).join('') : '<p class="fc-note">None of those numbers is on mig33 yet, or they have not allowed being found.</p>';
        bindContactRows(out, onChange);
      } catch (e) { out.innerHTML = `<p class="fc-note">${esc(e.message)}</p>`; }
    };
    const search = async (contacts) => {
      if (!contacts.length) return toast('No phone numbers there.', 'err');
      const all = new Map([...saved(), ...contacts].map((c) => [c.number, c]));
      localStorage.setItem(storeKey(), JSON.stringify([...all.values()].slice(-2000)));
      await show(true);
      onChange?.();
    };
    forget.onclick = () => { localStorage.setItem(storeKey(), '[]'); cache = null; show(false); onChange?.(); };
    show(false);

    const pick = $('#fc-pick', bg);
    if (pick) pick.onclick = async () => {
      let chosen = [];
      try { chosen = await navigator.contacts.select(['name', 'tel'], { multiple: true }); } catch (e) { return toast(e.message, 'err'); }
      search(chosen.flatMap((c) => (c.tel || []).map((number) => ({ number, name: c.name?.[0] || '' }))));
    };
    const go = $('#fc-go', bg);
    if (go) go.onclick = () => search($('#fc-text', bg).value.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).map((number) => ({ number, name: '' })));
  });
}

// Help & Support Screen — exact match to Screenshot 21 (Help / Game guides / Commands).
import { Tabs } from '../tabs.js';
import { $, $$, esc, toast } from '../ui.js';

let container = null;
let tab = 'help'; // help | guides | commands
let q = '';
let openFaq = -1;

const QUICK_FIXES = [
  { ic: '🔒', bg: '#dbeafe', q: "I can't log in", a: 'Double-check your lowercase username or email and password. If you forgot your password, contact any Admin in Peoples → Staff & Admins for a reset.' },
  { ic: '🪙', bg: '#fef3c7', q: "Coins didn't arrive after buying", a: 'Pull to refresh or reopen your Profile → Wallet tab. All credit grants and daily rewards sync in real time via Socket.IO.' },
  { ic: '🧾', bg: '#fef3c7', q: 'A gift, transfer or balance looks wrong', a: 'Check your Credit History in Profile → Wallet & PIN. Remember that LowCard, Dice, Teen Patti & Royale Battle deduct bets immediately when placed.' },
  { ic: '⏱️', bg: '#f1f5f9', q: 'The app is slow or frozen', a: 'Close extra inactive chatroom tabs from the Chats tab, or refresh the page / install the latest mig33 Android Beta APK from About.' },
  { ic: '🔄', bg: '#e0f2fe', q: 'Messages are missing or late', a: 'Public chatrooms are ephemeral for speed (only live messages since you joined appear). Private DMs preserve full history.' },
  { ic: '🛑', bg: '#fee2e2', q: 'Someone is scamming or harassing me', a: 'Long-press any message to delete or tap the user profile to report/block them, or message an Admin directly from the Peoples directory.' },
];

const TOPICS = [
  { ic: '🔐', bg: '#dbeafe', title: 'Account & login', tip: 'Manage password, MPIN, security questions & 2FA in Settings.' },
  { ic: '🪙', bg: '#fef3c7', title: 'Coins & purchases', tip: 'Claim up to 1M free coins daily in Store → Daily Rewards!' },
  { ic: '🎁', bg: '#fce7f3', title: 'Gifts', tip: 'Tap 🎁 inside any chatroom or type /gift @username rose.' },
  { ic: '💬', bg: '#e0f2fe', title: 'Chatrooms & messages', tip: 'Long-press any message to React, Reply, Copy, Tag or Delete.' },
];

const GAME_GUIDES = [
  { ic: '⚔️', title: 'Royale Battle (24/7 Live Arena)', desc: 'Continuous 30s betting + 9s 3D card showdown! Pick Knight vs Shadow (or bonus hand categories like Trail, Pure Sequence, Sequence, Color, Pair) and win instant payouts.' },
  { ic: '🃏', title: 'LowCard', desc: 'Type /lowcard <bet> to start. Players join with !j and draw cards (!d). Each round eliminates the lowest card until 1 champion wins the entire pot!' },
  { ic: '🎲', title: 'Dice', desc: 'Type /dice <bet> to start. Players join (!j) and roll 2d6 (!r). Highest total takes the pot (ties trigger sudden-death rerolls).' },
  { ic: '👑', title: 'Teen Patti', desc: 'Type /teenpatti <bet> to start a 3-card poker showdown! Trail > Pure Sequence > Sequence > Color > Pair > High Card.' },
];

const COMMANDS = [
  ['/gift @user <code|name>', 'Send a virtual gift to a user in the room'],
  ['/g all <code|name>', 'Gift Shower — send a gift to everyone in the room!'],
  ['/gift list', 'Show available virtual gifts & prices'],
  ['/lowcard <bet>', 'Start a LowCard game (!j to join, !d to draw)'],
  ['/dice <bet>', 'Start a Dice game (!j to join, !r to roll)'],
  ['/teenpatti <bet>', 'Start a Teen Patti showdown (!j to join)'],
  ['/royalebattle', 'Launch the 24/7 Royale Battle card arena'],
  ['/baccarat', 'Open a Speed Baccarat table (always open in the Baccarat room)'],
  ['/me <action>', 'Send a styled emote action line'],
  ['/kick @user', 'Kick a user from your room (Room Admin / Mod)'],
  ['/mute @user <mins>', 'Temporarily mute a user in your room'],
  ['/lock / /unlock', 'Lock or unlock your chatroom'],
  ['/help', 'Ask Mig Guide for instant help inside chat'],
];

export function renderHelp(root) {
  container = root;
  paint();
}

function paint() {
  const term = q.trim().toLowerCase();

  let content = '';
  if (tab === 'help') {
    const faqs = QUICK_FIXES.filter((f) => !term || f.q.toLowerCase().includes(term) || f.a.toLowerCase().includes(term));
    const topics = TOPICS.filter((t) => !term || t.title.toLowerCase().includes(term) || t.tip.toLowerCase().includes(term));
    content = `
      <div class="v2-help-hero">
        <h3>How can we help?</h3>
        <p>Try a quick fix, browse a topic or get in touch.</p>
      </div>
      <div class="v2-sec-head"><h3>Quick fixes</h3></div>
      <div class="v2-card v2-list-card">
        ${faqs.map((f, idx) => `
          <div class="v2-faq-item">
            <button class="v2-set-row clickable" data-faq="${idx}">
              <span class="v2-set-ic" style="background:${f.bg}">${f.ic}</span>
              <span class="v2-set-txt"><b>${esc(f.q)}</b></span>
              <span class="v2-chev">${openFaq === idx ? '⌃' : '⌄'}</span>
            </button>
            ${openFaq === idx ? `<div class="v2-faq-ans">${esc(f.a)}</div>` : ''}
          </div>`).join('') || '<div class="v2-empty">No matching help articles.</div>'}
      </div>
      <div class="v2-sec-head"><h3>Browse by topic</h3></div>
      <div class="v2-topic-grid">
        ${topics.map((t) => `
          <button class="v2-card v2-topic-card" data-tip="${esc(t.tip)}">
            <span class="v2-set-ic" style="background:${t.bg}">${t.ic}</span>
            <b>${esc(t.title)}</b>
          </button>`).join('')}
      </div>`;
  } else if (tab === 'guides') {
    const list = GAME_GUIDES.filter((g) => !term || g.title.toLowerCase().includes(term) || g.desc.toLowerCase().includes(term));
    content = `<div class="v2-stack">
      ${list.map((g) => `
        <div class="v2-card v2-guide-card">
          <div class="v2-ann-head">
            <span class="v2-set-ic" style="background:var(--accent-soft)">${g.ic}</span>
            <b>${esc(g.title)}</b>
          </div>
          <p class="v2-guide-p">${esc(g.desc)}</p>
        </div>`).join('')}
    </div>`;
  } else {
    const list = COMMANDS.filter(([c, d]) => !term || c.toLowerCase().includes(term) || d.toLowerCase().includes(term));
    content = `<div class="v2-card v2-list-card">
      ${list.map(([cmd, desc]) => `
        <div class="v2-cmd-row">
          <code>${esc(cmd)}</code>
          <small>${esc(desc)}</small>
        </div>`).join('') || '<div class="v2-empty">No matching commands.</div>'}
    </div>`;
  }

  container.innerHTML = `
    <div class="v2-sub-shell">
      <div class="v2-sub-header has-pill">
        <div class="v2-sh-row">
          <button class="v2-back-btn" id="hp-back">←</button>
          <h2>Help &amp; Support</h2>
          <div class="flex" style="gap:4px">
            <button class="v2-sh-act" id="hp-contact" title="Contact Support">🎧</button>
          </div>
        </div>
        <div class="v2-float-tabs three">
          ${[['help', 'Help'], ['guides', 'Game guides'], ['commands', 'Commands']].map(([k, lbl]) => `
            <button class="v2-ft-btn ${tab === k ? 'active' : ''}" data-ht="${k}">${lbl}</button>`).join('')}
        </div>
      </div>

      <div class="v2-page v2-sub-body">
        <div class="v2-search-wrap">
          <span class="v2-search-ic">🔍</span>
          <input id="hp-search" class="v2-search-in" placeholder="Search help and guides" value="${esc(q)}" autocomplete="off"/>
        </div>
        ${content}
      </div>
    </div>
  `;

  $('#hp-back', container).onclick = () => Tabs.goBack();
  $('#hp-contact', container).onclick = () => toast('Reach any Admin live in Peoples → Staff & Admins!', 'ok');
  $$('[data-ht]', container).forEach((b) => (b.onclick = () => { tab = b.dataset.ht; paint(); }));
  $('#hp-search', container).oninput = (e) => { q = e.target.value; paint(); };
  $$('[data-faq]', container).forEach((b) => (b.onclick = () => {
    const idx = Number(b.dataset.faq);
    openFaq = openFaq === idx ? -1 : idx;
    paint();
  }));
  $$('[data-tip]', container).forEach((b) => (b.onclick = () => toast(b.dataset.tip, 'ok')));
}

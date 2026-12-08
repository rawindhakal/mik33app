// mig33 Games Hub — 4 Official Chatroom Games (LowCard, Dice, Teen Patti, Royale Battle).
import { api } from '../api.js';
import { State, openTab, openRoomTab } from '../app.js';
import { Tabs } from '../tabs.js';
import { $, $$, esc, toast } from '../ui.js';

const GAMES = [
  {
    id: 'royalebattle', icon: '⚔️', name: 'Royale Battle', cmd: '/royalebattle',
    badge: '24/7 Royale Battle Room · 150× Tirel',
    desc: 'Exclusive to the official Royale Battle room — once started, rounds run continuously 24/7! Bet Red/Blue or winning hand (Jutt, Color, Run, Double Run, Tirel).',
    roomSlug: 'royale-battle',
  },
  {
    id: 'lowcard', icon: '🃏', name: 'LowCard', cmd: '/lowcard',
    badge: 'Classic Elimination',
    desc: 'Join the pot and draw each round. Ace high, 2 low. Lowest card drops out until one player takes the pot.',
  },
  {
    id: 'dice', icon: '🎲', name: 'Dice', cmd: '/dice',
    badge: '2d6 Pot Roll',
    desc: 'Join the round, roll two dice, and highest total wins the pot. Ties reroll automatically.',
  },
  {
    id: 'teenpatti', icon: '👑', name: 'Teen Patti', cmd: '/teenpatti',
    badge: '3-Card Showdown',
    desc: 'View your private 3-card hand in the room bar and play with See, Bet, Raise, Show, and Pack controls.',
  },
];

export async function renderFunZone(root) {
  root.innerHTML = `
    <div class="view-head">
      <button class="v2-inline-back" id="fz-back" aria-label="Back">←</button>
      <h2>🎮 Fun Zone</h2>
      <div class="sub">Balance: <b>${(State.me.mikCredit ?? 0).toLocaleString()} migCredit</b></div>
      <span class="spacer"></span>
      <button class="btn-cyan btn-sm" id="gm-rooms">Browse Rooms</button>
    </div>
    <div class="view-body">
      <div class="two-col">
        ${GAMES.map((g) => `
          <div class="card">
            <div class="flex" style="gap:10px;margin-bottom:8px">
              <span style="font-size:32px">${g.icon}</span>
              <div>
                <h3 style="margin:0">${esc(g.name)}</h3>
                <span class="lvl-pill">${esc(g.badge)}</span>
              </div>
            </div>
            <p class="muted" style="margin-bottom:12px">${esc(g.desc)}</p>
            <div class="row-between" style="gap:8px;flex-wrap:wrap">
              <code class="cmd-hint">Type ${g.cmd} ${g.roomSlug ? 'in Royale Battle room' : 'in chatroom'}</code>
              ${g.roomSlug
                ? `<button class="btn-primary btn-sm" data-openroom="${g.roomSlug}">⚔️ Open Arena</button>`
                : `<button class="btn-cyan btn-sm" data-copycmd="${g.cmd}">Copy Command</button>`}
            </div>
          </div>`).join('')}
      </div>
    </div>`;

  $('#fz-back', root).onclick = () => Tabs.goBack();
  $('#gm-rooms', root).onclick = () => openTab('rooms');
  $$('[data-openroom]', root).forEach((b) => (b.onclick = async () => {
    try {
      const { rooms } = await api.get('/rooms');
      const rb = rooms.find((r) => r.slug === b.dataset.openroom || r.name.toLowerCase() === 'royale battle');
      if (rb) openRoomTab(rb);
      else { toast('Royale Battle room not found — browse rooms', 'err'); openTab('rooms'); }
    } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-copycmd]', root).forEach((b) => (b.onclick = async () => {
    try {
      await navigator.clipboard?.writeText(b.dataset.copycmd);
      toast(`Copied ${b.dataset.copycmd} — paste in any chatroom to start`, 'ok');
    } catch {
      toast(`Type ${b.dataset.copycmd} in any chatroom to start`, 'ok');
    }
    openTab('rooms');
  }));
}

// Exact MigX-matched Interactive Chatroom Game GUI for all 4 mig33 games:
// 1. Royale Battle (20x28px fanned purple cards, 14px beads, 5-across / 3+2 hand tiles, 500..20k+Custom chips)
// 2. LowCard (emerald green felt table, 40x56px MigX white playing cards & purple M card backs)
// 3. Teen Patti (oval green felt table with mahogany rail, 22x30.8px fanned 3-card hands)
// 4. Dice (emerald green felt table)
// Games start ONLY via chatroom commands; once started, this non-scrollable responsive GUI appears.
import { FlappyRun } from './flappy-game.js';
import { State } from './app.js';
import { fx } from './fx.js';
import { Tabs } from './tabs.js';
import { $, $$, esc, avatarHtml, modal, toast } from './ui.js';

function getGaPref(key, def = true) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? def : v !== '0';
  } catch { return def; }
}
function setGaPref(key, val) {
  try { localStorage.setItem(key, val ? '1' : '0'); } catch {}
}

const RB_CHIPS = [
  { val: 500, label: '500' },
  { val: 1000, label: '1k' },
  { val: 2000, label: '2k' },
  { val: 5000, label: '5k' },
  { val: 10000, label: '10k' },
  { val: 20000, label: '20k' },
];

const RB_LABELS = {
  red: { name: 'RED', mult: '1.8×' },
  blue: { name: 'BLUE', mult: '1.8×' },
  jutt: { name: 'JUTT', mult: '2.5×' },
  color: { name: 'COLOR', mult: '10×' },
  run: { name: 'RUN', mult: '15×' },
  doublerun: { name: 'DOUBLE RUN', mult: '100×' },
  tirel: { name: 'TIREL', mult: '150×' },
};

function fmtK(n) {
  n = Number(n || 0);
  if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}m`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function parseCardText(txt) {
  if (!txt) return null;
  const m = String(txt).match(/^(10|[2-9JQKA])([♠♥♦♣])$/);
  if (!m) return null;
  return { rank: m[1], suit: m[2], isRed: m[2] === '♥' || m[2] === '♦' };
}

// Exact MigX purple card back SVG (#6d28d9 -> #4338ca + lattice + M circle)
function gkCardBack(sizeCls = 'gk-rb') {
  return `<span class="gk-card back ${sizeCls}" aria-hidden="true">
    <svg viewBox="0 0 20 28" width="100%" height="100%">
      <defs>
        <linearGradient id="gkb" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#6d28d9"/>
          <stop offset="100%" stop-color="#4338ca"/>
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="19" height="27" rx="1.6" fill="url(#gkb)" stroke="rgba(255,255,255,0.28)" stroke-width="0.8"/>
      <rect x="2.2" y="2.2" width="15.6" height="23.6" rx="1" fill="none" stroke="rgba(255,255,255,0.34)" stroke-width="0.6"/>
      <circle cx="10" cy="14" r="3.4" fill="none" stroke="#ffffff" stroke-width="0.9"/>
      <text x="10" y="16" text-anchor="middle" font-size="4.8" font-weight="900" fill="#ffffff" font-family="system-ui,sans-serif">M</text>
    </svg>
  </span>`;
}

// Exact MigX 3-card purple fan (each 20x28px, -9deg / 0deg / +9deg)
function gkFanBack(sizeCls = 'gk-rb') {
  return `<div class="gk-fan ${sizeCls}">
    <span class="gk-fan-l">${gkCardBack(sizeCls)}</span>
    <span class="gk-fan-c">${gkCardBack(sizeCls)}</span>
    <span class="gk-fan-r">${gkCardBack(sizeCls)}</span>
  </div>`;
}

const SUIT_FILE = { '♠': 'S', '♥': 'H', '♦': 'D', '♣': 'C' };

// Real card faces (public-domain deck, see public/cards/LICENSE.txt).
function gkFaceCard(card, sizeCls = 'gk-lc', { lowest = false } = {}) {
  const c = typeof card === 'string' ? parseCardText(card) : card;
  if (!c || !SUIT_FILE[c.suit]) return gkCardBack(sizeCls);
  // 2–10: a plain, easy-to-read card (rank written twice + one big suit). J, Q, K and Ace keep the picture art.
  if (/^(10|[2-9])$/.test(String(c.rank))) {
    const sc = { '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' }[c.suit];
    return `<span class="gk-card face num n-${sc} ${sizeCls} ${lowest ? 'lowest' : ''}" aria-label="${esc(c.rank)}${c.suit}"><b class="nc-tl">${esc(c.rank)}</b><b class="nc-c">${esc(c.rank)}</b><i class="nc-s">${c.suit}</i><b class="nc-br">${esc(c.rank)}</b></span>`;
  }
  return `<span class="gk-card face picture ${sizeCls} ${lowest ? 'lowest' : ''}"><img src="/cards/${esc(c.rank)}${SUIT_FILE[c.suit]}.png" alt="${esc(c.rank)}${c.suit}"/></span>`;
}

// Slow 3D flipping playing card (purple M back -> 4-color face)
function gkFlipCard(card, sizeCls = 'gk-tp', { delayMs = 0, durationMs = 950, alreadyRevealed = false, lowest = false } = {}) {
  const c = typeof card === 'string' ? parseCardText(card) : card;
  if (!c) return gkCardBack(sizeCls);
  if (alreadyRevealed) return gkFaceCard(c, sizeCls, { lowest });
  return `<span class="gk-flip ${sizeCls}" style="--flip-delay:${Math.round(delayMs)}ms;--flip-dur:${Math.round(durationMs)}ms">
    <span class="gk-flip-inner">
      <span class="gk-flip-side gk-flip-back">${gkCardBack(sizeCls)}</span>
      <span class="gk-flip-side gk-flip-front">${gkFaceCard(c, sizeCls, { lowest })}</span>
    </span>
  </span>`;
}

const RB_REVEAL_SCHEDULE = {
  red: [
    { delay: 200, dur: 950 },
    { delay: 1350, dur: 950 },
    { delay: 2600, dur: 1100 },
  ],
  blue: [
    { delay: 700, dur: 950 },
    { delay: 1850, dur: 950 },
    { delay: 3150, dur: 1100 },
  ],
  totalMs: 4250,
};

// Exact MigX 28x28px circular countdown ring
function countdownRing(secs, totalSecs = 30) {
  const pct = Math.max(0, Math.min(1, secs / Math.max(1, totalSecs)));
  const r = 12.6;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);
  const urgent = secs > 0 && secs <= 5;
  return `<span class="mx-ring ${urgent ? 'urgent' : ''}" data-gring-wrap>
    <svg viewBox="0 0 28 28" width="28" height="28">
      <circle cx="14" cy="14" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="2.6"/>
      <circle cx="14" cy="14" r="${r}" fill="none" stroke="${urgent ? '#ef4444' : '#f45b69'}" stroke-width="2.6"
        stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 14 14)" data-gring-arc/>
    </svg>
    <span class="mx-ring-num" data-gtimer>${secs > 0 ? secs : '•'}</span>
  </span>`;
}

export function createGamePanelController(view, sendRawCmd) {
  const sound = (name) => { if (Tabs.active === 'room:' + view.room?.id) fx(name); };
  const sendCmd = (cmd) => {
    if (cmd.startsWith('!') && cmd !== '!stop') sound('bet');
    if (cmd.startsWith('!bet')) uiState.betRound = uiState.game?.round;
    sendRawCmd(cmd);
  };
  // A card makes its sound at the moment it starts to turn over.
  view.miniGameEl?.addEventListener('animationstart', (e) => {
    if (e.target.classList?.contains('gk-flip-back')) sound('card');
  });
  const uiState = {
    collapsed: false,
    rbChip: 500,
    rbSelected: null,
    rbLive: false,
    lastTapOpt: null,
    lastTapAt: 0,
    tpHand: null,
    game: null,
    localEndsAt: 0,
    phaseKey: '',
    totalSecs: 30,
    lastSyncReqAt: 0,
    tickTimer: null,
    pointerActive: false,
    pendingRender: false,
    revealKey: null,
    revealStartedAt: 0,
    revealDone: false,
    revealTimer: null,
    lcSeenCards: new Set(),
    tpSeenKey: null,
    flappyChip: 500,
    flappy: null,
    bac: null,
  };

  function destroyFlappy() {
    view.root?.querySelector('.mx-stage')?.classList.remove('fl-big');
    if (uiState.flappy?.run) uiState.flappy.run.destroy();
    uiState.flappy = null;
    if (view.gameBarEl) delete view.gameBarEl.dataset.fkey;
  }

  function clearRevealTimer() {
    if (uiState.revealTimer) {
      clearTimeout(uiState.revealTimer);
      uiState.revealTimer = null;
    }
  }

  // Defer live room:game DOM replacements while user is mid-tap so clicks are NEVER dropped!
  const onPtrDown = () => { uiState.pointerActive = true; };
  const onPtrEnd = () => {
    if (!uiState.pointerActive) return;
    uiState.pointerActive = false;
    if (uiState.pendingRender) {
      uiState.pendingRender = false;
      setTimeout(() => { if (!uiState.pointerActive && uiState.game) render(); }, 0);
    }
  };
  view.gameBarEl?.addEventListener('pointerdown', onPtrDown, { passive: true });
  window.addEventListener('pointerup', onPtrEnd, { passive: true });
  window.addEventListener('pointercancel', onPtrEnd, { passive: true });

  function secsRemaining() {
    if (!uiState.localEndsAt) return 0;
    return Math.max(0, Math.ceil((uiState.localEndsAt - Date.now()) / 1000));
  }

  function updateCountdown() {
    const g = uiState.game;
    if (!g || !uiState.localEndsAt) return;
    const now = Date.now();
    const diffMs = uiState.localEndsAt - now;
    const secs = Math.max(0, Math.ceil(diffMs / 1000));
    $$('[data-gtimer]', view.root).forEach((el) => { el.textContent = secs > 0 ? String(secs) : '•'; });
    const pct = Math.max(0, Math.min(1, secs / Math.max(1, uiState.totalSecs)));
    const circ = 2 * Math.PI * 12.6;
    const offset = circ * (1 - pct);
    $$('[data-gring-arc]', view.root).forEach((arc) => {
      arc.setAttribute('stroke-dashoffset', offset.toFixed(1));
      arc.setAttribute('stroke', secs > 0 && secs <= 5 ? '#ef4444' : '#f45b69');
    });
    // Count down the last three seconds out loud while there is still something to do
    if (secs > 0 && secs <= 3 && secs !== uiState.lastTick && (g.state === 'betting' || g.state === 'joining')) sound('tick');
    uiState.lastTick = secs;
    // Auto-recover if browser tab was throttled past phase end without receiving next round
    if (diffMs < -1800 && State.socket?.connected && now - uiState.lastSyncReqAt > 3000) {
      uiState.lastSyncReqAt = now;
      State.socket.emit('room:game:sync', { roomId: view.room.id });
    }
  }

  function ensureTicker(on) {
    if (uiState.tickTimer) { clearInterval(uiState.tickTimer); uiState.tickTimer = null; }
    if (on) uiState.tickTimer = setInterval(updateCountdown, 250);
  }

  function syncTick(tick) {
    if (!tick || !uiState.game || uiState.game.type !== tick.type) {
      if (tick?.roomId && State.socket?.connected) {
        State.socket.emit('room:game:sync', { roomId: tick.roomId });
      }
      return;
    }
    if (tick.round !== uiState.game.round || tick.state !== uiState.game.state) {
      if (State.socket?.connected) {
        State.socket.emit('room:game:sync', { roomId: tick.roomId });
      }
      return;
    }
    if (typeof tick.phaseDurationMs === 'number' && tick.phaseDurationMs > 0) {
      uiState.totalSecs = Math.max(1, Math.round(tick.phaseDurationMs / 1000));
    }
    if (typeof tick.remainingMs === 'number') {
      const targetEndsAt = Date.now() + Math.max(0, tick.remainingMs);
      // Only re-anchor if clock drifted > 750ms so network jitter never bounces 15 -> 16 -> 15
      if (!uiState.localEndsAt || Math.abs(targetEndsAt - uiState.localEndsAt) > 750) {
        uiState.localEndsAt = targetEndsAt;
      }
      updateCountdown();
    }
  }

  function setHand(hand) {
    uiState.tpHand = hand;
    if (uiState.game?.type === 'teenpatti') render();
  }

  // Idle game room (LowCard / Cricket / Teen Patti): pick a bid and start the game right from the table.
  const LAUNCH_BIDS = [200, 500, 1000, 5000, 10000];
  function launchKind() {
    const hay = `${view.room?.slug || ''} ${view.room?.name || ''}`.toLowerCase();
    if (/big-game|big game/.test(hay)) return { name: 'Big Game', icon: '🃏', min: 20000, bids: [20000, 50000, 100000, 500000, 1000000] };
    if (/lowcard/.test(hay)) return { name: 'LowCard', icon: '🃏', min: 200, bids: LAUNCH_BIDS };
    if (/cricket/.test(hay)) return { name: 'Cricket', icon: '🏏', min: 200, bids: LAUNCH_BIDS };
    if (/teenpatti|teen-patti|teen patti/.test(hay)) return { name: 'Teen Patti', icon: '👑', min: 200, bids: LAUNCH_BIDS };
    return null;
  }
  function renderLauncher() {
    const kind = launchKind();
    const host = view.gameBarEl;
    if (!kind || !host || view.room?.isDm) return;
    if (!uiState.launchBid || uiState.launchBid < kind.min) uiState.launchBid = kind.min;
    host.classList.remove('hidden');
    $('.mx-stage', view.root)?.classList.add('has-game');
    host.innerHTML = `
      <div class="mx-game-shell mx-launch">
        <div class="mx-game-capsule">
          <span class="mx-g-title">${kind.icon} ${esc(kind.name)}</span>
          <span class="mx-g-pill open">Ready</span>
          <span class="spacer"></span>
        </div>
        <div class="mx-launch-body">
          <div class="mx-launch-lbl">Choose a bid — everyone joins with the same bid</div>
          <div class="mx-launch-bids">
            ${kind.bids.map((v) => `<button type="button" class="rb-chip ${v === uiState.launchBid ? 'active' : ''}" data-lbid="${v}">${v >= 1000000 ? v / 1000000 + 'M' : v >= 1000 ? v / 1000 + 'k' : v}</button>`).join('')}
          </div>
          <div class="mx-launch-custom">
            <input type="number" inputmode="numeric" min="${kind.min}" step="1" placeholder="Custom bid (min ${kind.min.toLocaleString()})" data-lcustom value="${kind.bids.includes(uiState.launchBid) ? '' : uiState.launchBid}"/>
          </div>
          <button type="button" class="rb-place-btn ready" data-launch>Start ${esc(kind.name)} · bid ${uiState.launchBid}</button>
        </div>
      </div>`;
    $$('[data-lbid]', host).forEach((b) => (b.onclick = () => { uiState.launchBid = Number(b.dataset.lbid); renderLauncher(); }));
    const go = $('[data-launch]', host);
    const custom = $('[data-lcustom]', host);
    if (custom) {
      // Typing a custom bid un-selects the chips and updates the button label without redrawing (keeps focus).
      custom.oninput = () => {
        const v = Math.floor(Number(custom.value));
        if (v >= kind.min) {
          uiState.launchBid = v;
          $$('[data-lbid]', host).forEach((b) => b.classList.toggle('active', Number(b.dataset.lbid) === v));
          if (go) go.textContent = `Start ${kind.name} · bid ${v}`;
        }
      };
    }
    if (go) go.onclick = () => {
      const typed = custom ? Math.floor(Number(custom.value)) : 0;
      sendCmd(`!start ${typed >= kind.min ? typed : uiState.launchBid}`);
    };
  }

  function setGame(game) {
    const stage = $('.mx-stage', view.root);
    // The All / Results switch only matters while a game is running in this room.
    $('[data-gfilter-seg]', view.root)?.classList.toggle('hidden', !game);
    if (!game) {
      uiState.game = null;
      uiState.localEndsAt = 0;
      uiState.tpHand = null;
      uiState.rbSelected = null;
      uiState.revealKey = null;
      uiState.revealDone = false;
      uiState.lcSeenCards.clear();
      uiState.tpSeenKey = null;
      clearRevealTimer();
      destroyFlappy();
      bacClearTimers();
      uiState.bac = null;
      ensureTicker(false);
      view.gameBarEl.classList.add('hidden');
      view.gameBarEl.innerHTML = '';
      view.miniGameEl?.classList.add('hidden');
      if (view.miniGameEl) view.miniGameEl.innerHTML = '';
      view.gameSubheadEl?.classList.add('hidden');
      stage?.classList.remove('has-game');
      renderLauncher();
      return;
    }
    const prevType = uiState.game?.type;
    const nextPhaseKey = `${game.type || ''}:${game.round || 0}:${game.state || ''}`;
    const phaseChanged = nextPhaseKey !== uiState.phaseKey;
    uiState.game = game;
    uiState.phaseKey = nextPhaseKey;
    const myTurn = (game.state === 'playing' && game.turnUserId === State.me.id)
      || (game.state === 'batting' && (game.players || []).some((p) => p.id === State.me.id && !p.out && !p.batted));
    if (myTurn && !uiState.myTurn) sound('turn');
    else if (phaseChanged && prevType && (game.state === 'betting' || game.state === 'joining')) sound('start');
    uiState.myTurn = myTurn;
    // Use server-computed remainingMs + exact phaseDurationMs (never bounce backward on mid-round bet updates!)
    if (typeof game.phaseDurationMs === 'number' && game.phaseDurationMs > 0) {
      uiState.totalSecs = Math.max(1, Math.round(game.phaseDurationMs / 1000));
    } else if (game.type === 'royalebattle') {
      uiState.totalSecs = game.state === 'reveal'
        ? Math.max(1, Math.round((game.revealDurationMs || 9000) / 1000))
        : 30;
    } else if (phaseChanged && typeof game.remainingMs === 'number') {
      uiState.totalSecs = Math.max(5, Math.ceil(game.remainingMs / 1000));
    }
    if (typeof game.remainingMs === 'number') {
      const targetEndsAt = Date.now() + Math.max(0, game.remainingMs);
      if (phaseChanged || !uiState.localEndsAt || Math.abs(targetEndsAt - uiState.localEndsAt) > 750) {
        uiState.localEndsAt = targetEndsAt;
      }
    } else if (game.endsAt) {
      if (phaseChanged || !uiState.localEndsAt) uiState.localEndsAt = game.endsAt;
    } else {
      uiState.localEndsAt = 0;
    }
    if (prevType !== game.type) {
      if (prevType === 'flappyrun') destroyFlappy();
      uiState.collapsed = false;
      uiState.lcSeenCards.clear();
      uiState.tpSeenKey = null;
    }
    if (game.type === 'royalebattle') {
      if (game.state === 'reveal' && game.reveal) {
        uiState.rbSelected = null;
        const rKey = `${game.round || 0}:${game.reveal.winSide}:${(game.reveal.redCards || []).map((c) => c.label || `${c.rank}${c.suit}`).join('')}`;
        if (uiState.revealKey !== rKey) {
          uiState.revealKey = rKey;
          clearRevealTimer();
          const fullDur = Number(game.revealDurationMs || 9000);
          const rem = typeof game.remainingMs === 'number' ? game.remainingMs : fullDur;
          const elapsed = Math.max(0, fullDur - rem);
          uiState.revealStartedAt = Date.now() - elapsed;
          const leftForFlip = RB_REVEAL_SCHEDULE.totalMs - elapsed;
          if (leftForFlip <= 100) {
            uiState.revealDone = true;
          } else {
            uiState.revealDone = false;
            uiState.revealTimer = setTimeout(() => {
              uiState.revealDone = true;
              applyRevealFinishDom();
            }, leftForFlip);
          }
        }
      } else {
        uiState.revealKey = null;
        uiState.revealDone = false;
        clearRevealTimer();
      }
    }
    if (game.type === 'flappyrun' && game.state === 'playing' && (game.players || []).some((p) => p.id === State.me.id && !p.dead)) uiState.collapsed = false;
    ensureTicker(!!uiState.localEndsAt);
    if (uiState.pointerActive) {
      uiState.pendingRender = true;
    } else {
      render();
    }
  }

  function render() {
    const g = uiState.game;
    const host = view.gameBarEl;
    const mini = view.miniGameEl;
    const stage = $('.mx-stage', view.root);
    if (!g || !host) return;

    const secs = secsRemaining();

    if (uiState.collapsed) {
      host.classList.add('hidden');
      host.innerHTML = '';
      view.gameSubheadEl?.classList.add('hidden');
      stage?.classList.remove('has-game');
      if (mini) {
        const pool = g.pool ?? g.pot ?? 0;
        mini.classList.remove('hidden');
        mini.innerHTML = `
          ${countdownRing(secs, uiState.totalSecs)}
          <span class="mx-mini-title">${esc(g.label)} · ${esc(g.state === 'betting' ? 'Bets open' : g.state)}</span>
          <span class="spacer"></span>
          ${pool ? `<span class="mx-mini-pool">Pool ${fmtK(pool)}</span>` : ''}
          <button class="mx-mini-up" data-expand title="Open game table">▲</button>`;
        $('[data-expand]', mini).onclick = () => { uiState.collapsed = false; render(); };
      }
      return;
    }

    mini?.classList.add('hidden');
    if (mini) mini.innerHTML = '';
    host.classList.remove('hidden');
    view.gameSubheadEl?.classList.remove('hidden');
    stage?.classList.add('has-game');

    if (g.type === 'royalebattle') renderRoyale(host, g, secs);
    else if (g.type === 'lowcard') renderLowcard(host, g, secs);
    else if (g.type === 'dice') renderDice(host, g, secs);
    else if (g.type === 'teenpatti') renderTeenPatti(host, g, secs);
    else if (g.type === 'cricket') renderCricket(host, g, secs);
    else if (g.type === 'flappyrun') renderFlappy(host, g, secs);
    else if (g.type === 'baccarat') renderBaccarat(host, g);
    // Official rooms: only staff may stop a game.
    if (view.room?.is_system && !['moderator', 'staff', 'admin', 'platform_admin', 'super_admin'].includes(State.me.role)) {
      $$('[data-gcmd="!stop"]', host).forEach((b) => b.remove());
    }
  }

  function applyRevealFinishDom() {
    const g = uiState.game;
    const rev = g?.reveal;
    const host = view.gameBarEl;
    if (!g || g.type !== 'royalebattle' || g.state !== 'reveal' || !rev || !host) return;
    const pill = $('[data-rb-pill]', host);
    const noWin = !!(rev.noWinners || !rev.winners?.length);
    if (pill) {
      pill.classList.remove('open');
      pill.classList.add('win');
      pill.textContent = noWin ? 'No one wins' : `${String(rev.winSide || '').toUpperCase()} wins`;
    }
    const redTag = $('[data-rb-hand="red"]', host);
    if (redTag) redTag.textContent = rev.redHand || '';
    const blueTag = $('[data-rb-hand="blue"]', host);
    if (blueTag) blueTag.textContent = rev.blueHand || '';
    const winCard = $(`.rb-side-card.${rev.winSide}`, host);
    if (winCard) winCard.classList.add('winner');
    const won = (rev.winners || []).some((w) => w.userId === State.me.id || w.id === State.me.id || w.name === State.me.username);
    if (won) sound('win');
    else if (uiState.betRound === g.round) sound('lose');
    if (rev.winHandKey) {
      const winCat = $(`.rb-cat-tile[data-rbopt="${rev.winHandKey}"]`, host);
      if (winCat) winCat.classList.add('winner');
    }
    const cta = $('[data-place-bet]', host);
    if (cta) {
      cta.textContent = noWin
        ? 'No one wins'
        : `🏆 ${String(rev.winSide || '').toUpperCase()} won (${rev.winHandName || ''})`;
    }
  }

  function openRbMenu(anchor, g) {
    document.querySelector('.rb-dot-menu-bg')?.remove();
    const openRooms = Tabs.openRooms().filter((t) => t.id !== Tabs.active);
    const sndOn = getGaPref('mig33_ga_sounds', true);
    const chatOn = getGaPref('mig33_ga_chat_msgs', true);

    const bg = document.createElement('div');
    bg.className = 'rb-dot-menu-bg';
    const rect = anchor.getBoundingClientRect();
    bg.innerHTML = `
      <div class="rb-dot-menu" style="top:${Math.min(window.innerHeight - 380, rect.bottom + 6)}px;right:${Math.max(10, window.innerWidth - rect.right)}px">
        <div class="rb-dm-sec">Your rooms</div>
        ${openRooms.length
          ? openRooms.slice(0, 4).map((t) => `
            <button type="button" class="rb-dm-item" data-dm-room="${esc(t.id)}">
              <span class="rb-dm-ic">🎮</span><span>${esc(t.title)}</span>
            </button>`).join('')
          : `<div class="rb-dm-muted">No other open rooms</div>`}
        <div class="rb-dm-div"></div>
        <button type="button" class="rb-dm-item" data-dm-act="live_score"><span class="rb-dm-ic">📊</span><span>Live score</span></button>
        <button type="button" class="rb-dm-item" data-dm-act="all_bets"><span class="rb-dm-ic">🪙</span><span>Everyone's bets</span></button>
        <button type="button" class="rb-dm-item" data-dm-act="quick_rules"><span class="rb-dm-ic">📖</span><span>Quick rules</span></button>
        <button type="button" class="rb-dm-item" data-dm-act="full_guide"><span class="rb-dm-ic">❓</span><span>How to play — full guide</span></button>
        <div class="rb-dm-div"></div>
        <button type="button" class="rb-dm-item rb-dm-toggle" data-dm-tog="sounds">
          <span>Game sounds</span><b class="rb-dm-pill ${sndOn ? 'on' : ''}">${sndOn ? 'ON' : 'OFF'}</b>
        </button>
        <button type="button" class="rb-dm-item rb-dm-toggle" data-dm-tog="chat">
          <span>Game messages in chat</span><b class="rb-dm-pill ${chatOn ? 'on' : ''}">${chatOn ? 'ON' : 'OFF'}</b>
        </button>
      </div>`;
    document.body.appendChild(bg);
    const closeMenu = () => bg.remove();
    bg.addEventListener('click', (e) => { if (e.target === bg) closeMenu(); });

    $$('[data-dm-room]', bg).forEach((b) => (b.onclick = () => {
      closeMenu();
      Tabs.activate(b.dataset.dmRoom);
    }));
    $$('[data-dm-tog]', bg).forEach((b) => (b.onclick = () => {
      const k = b.dataset.dmTog;
      const pill = $('.rb-dm-pill', b);
      if (k === 'sounds') {
        const next = !getGaPref('mig33_ga_sounds', true);
        setGaPref('mig33_ga_sounds', next);
        pill.textContent = next ? 'ON' : 'OFF';
        pill.classList.toggle('on', next);
      } else if (k === 'chat') {
        const next = !getGaPref('mig33_ga_chat_msgs', true);
        setGaPref('mig33_ga_chat_msgs', next);
        pill.textContent = next ? 'ON' : 'OFF';
        pill.classList.toggle('on', next);
        document.dispatchEvent(new CustomEvent('mik:ga-prefs-changed'));
      }
    }));
    $$('[data-dm-act]', bg).forEach((b) => (b.onclick = () => {
      const act = b.dataset.dmAct;
      closeMenu();
      const curG = uiState.game || g;
      if (act === 'live_score') {
        uiState.rbLive = true;
        render();
      } else if (act === 'all_bets') {
        const list = curG.allBettors || curG.bettorsSummary || [];
        modal("Everyone's Bets", list.length ? `
          <div class="v2-card v2-list-card" style="max-height:55vh;overflow-y:auto">
            ${list.map((x) => `
              <div class="v2-fr-row">
                <div class="v2-fr-mid"><b>${esc(x.name)}</b><small>${esc(x.parts || '')}</small></div>
                <b>${Number(x.total || 0).toLocaleString()}</b>
              </div>`).join('')}
          </div>
          <button class="btn-primary" data-close style="width:100%;margin-top:12px">Close</button>`
          : '<div class="muted" style="text-align:center;padding:18px">No bets placed yet this round.</div><button class="btn-primary" data-close style="width:100%;margin-top:10px">Close</button>');
      } else if (act === 'quick_rules') {
        modal('Quick Rules — Game Arena', `
          <ul style="margin:0 0 14px;padding-left:18px;font-size:13.5px;line-height:1.55">
            <li>Each round deals 3 Teen Patti cards to <b>Red</b> and <b>Blue</b> (deck sealed before betting opens).</li>
            <li>Bet on <b>Red (1.8×)</b> or <b>Blue (1.8×)</b>, or predict the winning hand category.</li>
            <li><b>Category bets pay only when the winning side holds that hand.</b></li>
            <li>If nobody wins their bet in the round, the result shows <b>No one wins</b>.</li>
          </ul>
          <button class="btn-primary" data-close style="width:100%">Got it</button>`);
      } else if (act === 'full_guide') {
        modal('How to Play — Full Guide', `
          <div style="font-size:13.2px;line-height:1.58">
            <p><b>1. Side Bets:</b> Pick <b>Red</b> or <b>Blue</b> for a <b>1.8×</b> return if that side beats the other.</p>
            <p><b>2. Winning Hand Multipliers (Highest → Lowest):</b></p>
            <ul style="padding-left:18px">
              <li><b>Tirel (Trio) — 150×</b> (e.g. A♠ A♥ A♦)</li>
              <li><b>Double Run (Pure Sequence) — 100×</b> (e.g. Q-K-A same suit)</li>
              <li><b>Run (Sequence) — 15×</b> (e.g. 5-6-7 mixed suits)</li>
              <li><b>Color (Flush) — 10×</b> (3 cards same suit)</li>
              <li><b>Jutt (Pair) — 2.5×</b> (2 cards same rank)</li>
            </ul>
          </div>
          <button class="btn-primary" data-close style="width:100%;margin-top:10px">Close</button>`);
      }
    }));
  }

  // --- 1. EXACT MIGX GAME ARENA GUI ---------------------------------------
  function renderRoyale(host, g, secs) {
    const t = g.tallies || { red: 0, blue: 0, streakSide: null, streakCount: 0 };
    const streakTxt = t.streakSide && t.streakCount > 1
      ? ` · <span class="rb-st-${t.streakSide}">${t.streakSide === 'red' ? 'Red' : 'Blue'} ×${t.streakCount} in a row</span>`
      : '';
    const hist = g.history || [];
    const rev = g.reveal;
    const isBetting = g.state === 'betting';
    const revealComplete = !!(rev && uiState.revealDone);
    const revealElapsed = rev ? Math.max(0, Date.now() - uiState.revealStartedAt) : 0;
    const totalPool = g.pool ?? (
      (g.sides?.red?.total || 0) + (g.sides?.blue?.total || 0) +
      Object.values(g.categories || {}).reduce((s, c) => s + (c?.total || 0), 0)
    );

    const sideSub = (s) => s?.count
      ? `<div class="rb-bettors">${(s.bettors || []).map((b) => avatarHtml(b.avatar, b.username, 'xs')).join('')}</div>
         <div class="rb-in">${fmtK(s.total)} in · ${s.count} bettor${s.count === 1 ? '' : 's'}</div>`
      : `<div class="rb-nobets">No bets yet</div>`;

    const selInfo = uiState.rbSelected ? RB_LABELS[uiState.rbSelected] : null;

    const renderRevealCards = (side, cards) => {
      const sched = RB_REVEAL_SCHEDULE[side];
      return `<div class="gk-reveal">${(cards || []).map((c, idx) => {
        const s = sched[idx] || { delay: idx * 700, dur: 950 };
        const already = revealComplete || revealElapsed >= s.delay + s.dur;
        return gkFlipCard(c, 'gk-tp', {
          delayMs: s.delay - revealElapsed,
          durationMs: s.dur,
          alreadyRevealed: already,
        });
      }).join('')}</div>`;
    };

    const noWinners = !!(revealComplete && (rev?.noWinners || !rev?.winners?.length));

    if (!isBetting) uiState.rbLive = false;
    const liveList = g.bettorsSummary || [];
    const liveBets = g.betCount ?? liveList.reduce((a, x) => a + (x.nBets || 1), 0);
    const liveHtml = `
      <div class="rb-live">
        <div class="rb-live-head"><span class="rb-live-ttl">📊 Live score</span><button type="button" class="rb-live-close" data-rb-live-close>✕ Close</button></div>
        <div class="rb-live-sum">Pool ${Number(totalPool || 0).toLocaleString()} · ${liveList.length} bettor${liveList.length === 1 ? '' : 's'} · ${liveBets} bet${liveBets === 1 ? '' : 's'}</div>
        <div class="rb-live-tbl">
          <div class="rb-live-th"><span>Bettor</span><span>Stake</span></div>
          ${liveList.length ? liveList.map((x) => `
            <div class="rb-live-tr">
              ${avatarHtml(x.avatar, x.name, 'xs')}
              <span class="rb-live-nm"><b>${esc(x.name)}</b>${x.sides ? ` <small>on ${esc(x.sides)}</small>` : ''}</span>
              <b class="rb-live-st">${Number(x.total || 0).toLocaleString()}</b>
            </div>`).join('') : '<div class="rb-live-empty">No bets placed yet this round.</div>'}
        </div>
      </div>`;

    host.innerHTML = `
      <div class="mx-game-shell ${rev && !isBetting ? 'rb-revealing' : ''}">
        <div class="mx-game-capsule">
          ${countdownRing(secs, uiState.totalSecs)}
          <span class="mx-g-title">Game Arena</span>
          <span class="mx-g-pill ${isBetting || !revealComplete ? 'open' : 'win'}" data-rb-pill>${isBetting ? 'Bets open' : revealComplete ? (noWinners ? 'No one wins' : `${esc(rev?.winSide?.toUpperCase())} wins`) : 'Revealing…'}</span>
          <span class="mx-g-meta">${totalPool ? `pool ${fmtK(totalPool)}` : ''}</span>
          <span class="spacer"></span>
          <button class="mx-g-ic" data-rb-menu title="Game Arena menu">⋯</button>
          <button class="mx-g-ic" data-collapse title="Minimize to chat">▾</button>
        </div>

        <div class="rb-board">
          ${uiState.rbLive && isBetting ? liveHtml : `<div class="rb-history-box">
            <div class="rb-hist-head">
              <span class="rb-hist-title">Last rounds</span>
              <span class="rb-hist-tallies"><span class="rb-c-red">Red ${t.red}</span> · <span class="rb-c-blue">Blue ${t.blue}</span>${streakTxt}</span>
            </div>
            <div class="rb-beads">
              ${hist.length
                ? [...hist].reverse().slice(0, 24).map((h, i) => `<span class="rb-bead ${h.side} ${i === 0 ? 'latest' : ''}">${esc(h.handCode || '')}</span>`).join('')
                : '<span class="rb-hist-empty">No rounds finished yet</span>'}
            </div>
            <div class="rb-hist-note">Past results only — every round is sealed before betting opens, so history can't predict the next one.</div>
          </div>

          <div class="rb-sides">
            <button class="rb-side-card red ${uiState.rbSelected === 'red' ? 'selected' : ''} ${revealComplete && rev?.winSide === 'red' ? 'winner' : ''}" data-rbopt="red" ${!isBetting ? 'disabled' : ''}>
              ${rev ? renderRevealCards('red', rev.redCards) : gkFanBack('gk-rb')}
              <div class="rb-side-title"><span class="rb-c-red">Red</span> <span class="rb-odds red">1.8×</span></div>
              ${rev ? `<div class="rb-hand-tag" data-rb-hand="red">${revealComplete ? esc(rev.redHand) : 'Revealing…'}</div>` : sideSub(g.sides?.red)}
            </button>

            <button class="rb-side-card blue ${uiState.rbSelected === 'blue' ? 'selected' : ''} ${revealComplete && rev?.winSide === 'blue' ? 'winner' : ''}" data-rbopt="blue" ${!isBetting ? 'disabled' : ''}>
              ${rev ? renderRevealCards('blue', rev.blueCards) : gkFanBack('gk-rb')}
              <div class="rb-side-title"><span class="rb-c-blue">Blue</span> <span class="rb-odds blue">1.8×</span></div>
              ${rev ? `<div class="rb-hand-tag" data-rb-hand="blue">${revealComplete ? esc(rev.blueHand) : 'Revealing…'}</div>` : sideSub(g.sides?.blue)}
            </button>
          </div>

          <div class="rb-sec-label">…or bet on the winning hand</div>
          <div class="rb-cats-grid">
            ${[
              ['jutt', 'Jutt', '2.5×', 'pair'],
              ['color', 'Color', '10×', 'flush'],
              ['run', 'Run', '15×', 'sequence'],
              ['doublerun', 'Double Run', '100×', 'pure seq.'],
              ['tirel', 'Tirel', '150×', 'trio'],
            ].map(([k, title, mult, sub]) => {
              const c = g.categories?.[k] || { total: 0 };
              return `<button class="rb-cat-tile ${uiState.rbSelected === k ? 'selected' : ''} ${revealComplete && rev?.winHandKey === k ? 'winner' : ''}" data-rbopt="${k}" ${!isBetting ? 'disabled' : ''}>
                <div class="rb-cat-name">${title}</div>
                <span class="rb-cat-mult">${mult}</span>
                <div class="rb-cat-sub">${sub}${c.total ? ` · ${fmtK(c.total)}` : ''}</div>
              </button>`;
            }).join('')}
          </div>
          <div class="rb-footnote">Category bets pay only when the winning side has that hand; a category on the losing side does not win.</div>

          <div class="rb-live-bets">
            ${(g.bettorsSummary && g.bettorsSummary.length)
              ? `<span class="rb-lb-lbl">Bids (${g.bettorsSummary.length}):</span>` +
                g.bettorsSummary.map((b) => `<span class="rb-lb-pill ${b.userId === State.me?.id ? 'mine' : ''}"><b>${esc(b.name)}</b> ${esc(b.parts)}</span>`).join('')
              : `<span class="rb-lb-empty">Live bids: No bets placed yet</span>`}
          </div>

          <div class="rb-chips-row">
            ${RB_CHIPS.map((ch) => `<button class="rb-chip ${uiState.rbChip === ch.val ? 'active' : ''}" data-chip="${ch.val}">${ch.label}</button>`).join('')}
            <button class="rb-chip rb-chip-custom" data-chip-custom>Custom</button>
          </div>
          <div class="rb-footnote">Any bet amount · double-tap a tile or tap bet repeatedly</div>

          <button class="rb-place-btn ${selInfo && isBetting ? 'ready' : ''}" data-place-bet ${!selInfo || !isBetting ? 'disabled' : ''}>
            ${selInfo && isBetting
              ? `Bet ${uiState.rbChip.toLocaleString()} on ${selInfo.name} (${selInfo.mult})`
              : isBetting
                ? 'Tap an option, then bet'
                : revealComplete
                  ? (noWinners ? 'No one wins' : `🏆 ${esc(rev?.winSide?.toUpperCase())} won (${esc(rev?.winHandName)})`)
                  : 'Revealing cards…'}
          </button>

          <div class="rb-footer-line">Bet on a side or a hand type</div>`}
        </div>
      </div>`;

    $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
    const liveCloseBtn = $('[data-rb-live-close]', host);
    if (liveCloseBtn) liveCloseBtn.onclick = () => { uiState.rbLive = false; render(); };
    const dotMenuBtn = $('[data-rb-menu]', host);
    if (dotMenuBtn && uiState.rbLive) dotMenuBtn.classList.add('on');
    if (dotMenuBtn) dotMenuBtn.onclick = (e) => { e.stopPropagation(); openRbMenu(dotMenuBtn, g); };

    $$('[data-chip]', host).forEach((b) => (b.onclick = () => {
      uiState.rbChip = Number(b.dataset.chip);
      render();
    }));
    $('[data-chip-custom]', host).onclick = () => {
      const raw = String(prompt('Custom bet amount (500 – 500,000, e.g. 750, 50k, 500k):', String(uiState.rbChip)) || '').trim().toLowerCase().replace(/,/g, '');
      if (!raw) return;
      const m = raw.match(/^(\d+(?:\.\d+)?)([km])?$/);
      const val = m ? Math.floor(Number(m[1]) * (m[2] === 'm' ? 1_000_000 : m[2] === 'k' ? 1_000 : 1)) : 0;
      if (Number.isFinite(val) && val >= 500 && val <= 500_000) { uiState.rbChip = val; render(); }
      else toast('Enter an amount between 500 and 500,000 coins', 'err');
    };

    $$('[data-rbopt]', host).forEach((b) => (b.onclick = () => {
      if (!isBetting) return;
      const opt = b.dataset.rbopt;
      const now = Date.now();
      if (uiState.lastTapOpt === opt && now - uiState.lastTapAt < 420) {
        uiState.lastTapOpt = null;
        sendCmd(`!bet ${opt} ${uiState.rbChip}`);
        return;
      }
      uiState.lastTapOpt = opt;
      uiState.lastTapAt = now;
      uiState.rbSelected = opt;
      render();
    }));

    $('[data-place-bet]', host).onclick = () => {
      if (!uiState.rbSelected || !isBetting) return;
      sendCmd(`!bet ${uiState.rbSelected} ${uiState.rbChip}`);
    };
  }

  // --- Speed Baccarat (solo: instant deal, own pace, own roadmap) ---------------
  const BAC_TILES = [
    ['tie', 'Tie', '8:1'], ['ppair', 'P. Pair', '11:1'], ['bpair', 'B. Pair', '11:1'],
    ['perfect', 'Perfect', '25:1'], ['small', 'Small', '1.5:1'], ['big', 'Big', '0.54:1'],
  ];
  const BAC_NAMES = { player: 'Player', banker: 'Banker', tie: 'Tie', ppair: 'Player Pair', bpair: 'Banker Pair', perfect: 'Perfect Pair', small: 'Small', big: 'Big' };
  const BAC_CHIP_LABEL = (n) => (n >= 1000 ? `${n / 1000}k` : String(n));
  const bacSum = (bets) => Object.values(bets || {}).reduce((s, v) => s + v, 0);

  function bacClearTimers() {
    const b = uiState.bac;
    if (b?.timers) b.timers.forEach(clearTimeout);
    if (b) b.timers = [];
  }

  function bacInit(g) {
    if (uiState.bac && uiState.bac.roomId === g.roomId) return uiState.bac;
    bacClearTimers();
    const chips = g.chips || [100, 500, 1000, 5000, 10000, 50000];
    uiState.bac = {
      roomId: g.roomId, chip: chips.includes(1000) ? 1000 : chips[0], bets: {}, stack: [], last: null,
      phase: 'idle', result: null, hist: null, balance: null, msg: '', timers: [], min: g.minBet || 100, maxTotal: g.maxTotal || 500000,
    };
    State.socket?.emit('baccarat:state', { roomId: g.roomId }, (res) => {
      const b = uiState.bac;
      if (!b || b.roomId !== g.roomId) return;
      if (res?.ok) { b.hist = res.history || []; b.balance = res.balance; } else { b.hist = []; b.msg = res?.error || ''; }
      if (uiState.game?.type === 'baccarat') render();
    });
    return uiState.bac;
  }

  function bacAddBet(key) {
    const b = uiState.bac;
    if (!b || b.phase === 'dealing') return;
    const total = bacSum(b.bets);
    if (total + b.chip > b.maxTotal) { b.msg = `Maximum ${b.maxTotal.toLocaleString()} per hand.`; render(); return; }
    // Player/Banker and Big/Small are either-or.
    const rival = { player: 'banker', banker: 'player', big: 'small', small: 'big' }[key];
    if (rival && b.bets[rival]) { b.stack = b.stack.filter((s) => s[0] !== rival); delete b.bets[rival]; }
    b.bets[key] = (b.bets[key] || 0) + b.chip;
    b.stack.push([key, b.chip]);
    b.msg = '';
    sound('bet');
    render();
  }

  function bacUndo() {
    const b = uiState.bac;
    if (!b || b.phase === 'dealing' || !b.stack.length) return;
    const [key, amt] = b.stack.pop();
    b.bets[key] = (b.bets[key] || 0) - amt;
    if (b.bets[key] <= 0) delete b.bets[key];
    b.msg = '';
    render();
  }

  function bacClear() {
    const b = uiState.bac;
    if (!b || b.phase === 'dealing') return;
    b.bets = {}; b.stack = []; b.msg = '';
    render();
  }

  function bacDeal() {
    const b = uiState.bac;
    if (!b || b.phase === 'dealing') return;
    if (!bacSum(b.bets) && b.last) { b.bets = { ...b.last }; b.stack = Object.entries(b.last); } // Rebet & Deal
    const bets = { ...b.bets };
    if (!bacSum(bets)) return;
    b.phase = 'dealing';
    b.msg = '';
    b.result = null;
    render();
    State.socket?.emit('baccarat:deal', { roomId: b.roomId, bets }, (res) => {
      if (!uiState.bac || uiState.bac !== b) return;
      if (!res?.ok) { b.phase = 'idle'; b.msg = res?.error || 'Could not deal.'; render(); return; }
      b.result = res.result;
      b.sentBets = bets;
      const r = res.result;
      // Card order: Player, Banker, Player, Banker, then any third cards.
      const order = [];
      const pc = r.player.cards; const bc = r.banker.cards;
      order.push(['p', 0], ['b', 0], ['p', 1], ['b', 1]);
      if (pc[2]) order.push(['p', 2]);
      if (bc[2]) order.push(['b', 2]);
      b.delays = {};
      order.forEach(([side, i], n) => { b.delays[`${side}${i}`] = 150 + n * 420 + (n >= 4 ? 350 : 0); });
      const lastDelay = 150 + (order.length - 1) * 420 + (order.length > 4 ? 350 : 0);
      b.cardKey = `${r.hand}`;
      order.forEach((_, n) => b.timers.push(setTimeout(() => sound('card'), 150 + n * 420 + (n >= 4 ? 350 : 0) + 120)));
      render();
      b.timers.push(setTimeout(() => bacFinish(), lastDelay + 700 + 400));
    });
  }

  function bacFinish() {
    const b = uiState.bac;
    if (!b || !b.result) return;
    const r = b.result;
    b.phase = 'result';
    b.balance = r.balance;
    b.hist = [...(b.hist || []), r.entry].slice(-72);
    b.last = { ...b.sentBets };
    b.bets = {}; b.stack = [];
    sound(r.net > 0 ? 'win' : r.net < 0 ? 'lose' : 'bet');
    if (uiState.game?.type === 'baccarat') render();
  }

  function bacBeads(hist) {
    const list = [...(hist || [])].reverse().slice(0, 30);
    if (!list.length) return '<span class="rb-hist-empty">No hands yet — deal your first!</span>';
    return list.map((h, i) => `<span class="rb-bead bac-${h.o === 'P' ? 'p' : h.o === 'B' ? 'b' : 't'} ${i === 0 ? 'latest' : ''}" title="${h.pt}–${h.bt}">${h.o}${h.pp ? '<i class="bd-pp"></i>' : ''}${h.bp ? '<i class="bd-bp"></i>' : ''}</span>`).join('');
  }

  function renderBaccarat(host, g) {
    const b = bacInit(g);
    const r = b.result;
    const dealing = b.phase === 'dealing';
    const showing = r && (dealing || b.phase === 'result');
    const done = b.phase === 'result' && r;
    const hist = b.hist || [];
    const tally = hist.reduce((t, h) => { t[h.o] = (t[h.o] || 0) + 1; return t; }, {});
    const total = bacSum(b.bets);
    const lastTotal = bacSum(b.last);

    const cardsFor = (side, cards) => {
      if (!showing) return gkFanBack('gk-rb');
      return `<div class="gk-reveal">${cards.map((c, i) => {
        const delay = b.delays?.[`${side}${i}`] ?? 0;
        return dealing ? gkFlipCard(c, 'gk-tp', { delayMs: delay, durationMs: 620 }) : gkFaceCard(c, 'gk-tp');
      }).join('')}</div>`;
    };
    const sideCard = (key, side, cls, label, mult) => {
      const cards = r ? (key === 'player' ? r.player.cards : r.banker.cards) : [];
      const tot = r ? (key === 'player' ? r.player.total : r.banker.total) : null;
      const winner = done && r.outcome === key;
      const mine = b.bets[key];
      return `<button class="rb-side-card ${cls} ${mine ? 'selected' : ''} ${winner ? 'winner' : ''}" data-bac-bet="${key}" ${dealing ? 'disabled' : ''}>
        ${cardsFor(side, cards)}
        <div class="rb-side-title"><span class="${cls === 'blue' ? 'rb-c-blue' : 'rb-c-red'}">${label}</span> <span class="rb-odds ${cls}">${mult}</span>${done ? `<span class="bac-total">${tot}</span>` : ''}</div>
        <div class="${mine ? 'rb-in' : 'rb-nobets'}">${mine ? `Bet ${fmtK(mine)}` : (key === 'player' ? '1 : 1' : '0.95 : 1')}${done && r.rows.find((x) => x.key === key) ? ` · ${r.rows.find((x) => x.key === key).status === 'win' ? 'WON' : r.rows.find((x) => x.key === key).status === 'push' ? 'PUSH' : 'lost'}` : ''}</div>
      </button>`;
    };

    let banner = '';
    if (done) {
      const won = r.outcome === 'tie' ? 'Tie' : `${BAC_NAMES[r.outcome]} wins`;
      const pairs = [r.playerPair ? 'Player Pair' : '', r.bankerPair ? 'Banker Pair' : '', r.perfectPair ? 'Perfect Pair' : ''].filter(Boolean).join(' · ');
      const netTxt = r.net > 0 ? `+${r.net.toLocaleString()}` : r.net < 0 ? `−${Math.abs(r.net).toLocaleString()}` : '±0';
      banner = `<div class="bac-banner ${r.net > 0 ? 'win' : r.net < 0 ? 'lose' : 'push'}">
        <b>${won}</b> ${r.player.total}–${r.banker.total}${r.natural ? ' · natural' : ''}${pairs ? ` · ${pairs}` : ''}
        <span class="bac-net">${netTxt}</span></div>`;
    } else if (b.msg) {
      banner = `<div class="bac-banner lose">${esc(b.msg)}</div>`;
    } else {
      banner = `<div class="bac-banner idle">Pick a chip, tap Player or Banker (and any side bets), then Deal.</div>`;
    }

    const tile = ([key, name, mult]) => {
      const mine = b.bets[key];
      const win = done && r.rows.some((x) => x.key === key && x.status === 'win');
      return `<button class="rb-cat-tile ${mine ? 'selected' : ''} ${win ? 'winner' : ''}" data-bac-bet="${key}" ${dealing ? 'disabled' : ''}>
        <div class="rb-cat-name">${name}</div>
        <span class="rb-cat-mult">${mult}</span>
        <div class="rb-cat-sub">${mine ? fmtK(mine) : '&nbsp;'}</div>
      </button>`;
    };

    const dealLabel = dealing ? 'Dealing…' : total ? `Deal ${total.toLocaleString()}` : lastTotal ? `Rebet & Deal ${lastTotal.toLocaleString()}` : 'Place a bet';
    const canDeal = !dealing && (total > 0 || lastTotal > 0);

    host.innerHTML = `
      <div class="mx-game-shell bac-shell">
        <div class="mx-game-capsule">
          <span class="mx-g-ic bac-logo">🎴</span>
          <span class="mx-g-title">Baccarat</span>
          <span class="mx-g-pill open">Speed</span>
          <span class="mx-g-meta">${b.balance != null ? `💰 ${b.balance.toLocaleString()}` : ''}</span>
          <span class="spacer"></span>
          <button class="mx-g-ic" data-bac-rules title="Rules & payouts">ⓘ</button>
          <button class="mx-g-ic" data-collapse title="Minimize to chat">▾</button>
        </div>
        <div class="rb-board">
          <div class="rb-history-box">
            <div class="rb-hist-head">
              <span class="rb-hist-title">Roadmap</span>
              <span class="rb-hist-tallies"><span class="rb-c-blue">P ${tally.P || 0}</span> · <span class="rb-c-red">B ${tally.B || 0}</span> · <span class="bac-c-tie">T ${tally.T || 0}</span>${b.hist === null ? ' · …' : ''}</span>
            </div>
            <div class="rb-beads">${bacBeads(hist)}</div>
          </div>
          <div class="rb-sides">
            ${sideCard('player', 'p', 'blue', 'Player', '2.0×')}
            ${sideCard('banker', 'b', 'red', 'Banker', '1.95×')}
          </div>
          ${banner}
          <div class="rb-cats-grid bac-grid">${BAC_TILES.map(tile).join('')}</div>
          <div class="rb-chips-row bac-chips">
            ${(g.chips || [100, 500, 1000, 5000, 10000, 50000]).map((c) => `<button class="rb-chip ${b.chip === c ? 'active' : ''}" data-bac-chip="${c}" ${dealing ? 'disabled' : ''}>${BAC_CHIP_LABEL(c)}</button>`).join('')}
          </div>
          <div class="bac-actions">
            <button class="bac-mini" data-bac-undo ${dealing || !b.stack.length ? 'disabled' : ''}>↶ Undo</button>
            <button class="bac-mini" data-bac-clear ${dealing || !total ? 'disabled' : ''}>Clear</button>
            <button class="rb-place-btn bac-deal ${canDeal ? 'ready' : ''}" data-bac-deal ${canDeal ? '' : 'disabled'}>${dealLabel}</button>
          </div>
        </div>
      </div>`;

    $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
    $('[data-bac-rules]', host).onclick = () => modal('Speed Baccarat — rules & payouts', `
      <div class="bac-rules">
        <p>Deal as fast as you like — every hand is yours alone, from your own 8-deck shoe. Closest to 9 wins (A = 1, 10/J/Q/K = 0).</p>
        <table>
          <tr><td>Player</td><td>1 : 1 (2.0×)</td></tr>
          <tr><td>Banker</td><td>0.95 : 1 (1.95×)</td></tr>
          <tr><td>Tie</td><td>8 : 1 — Player/Banker bets are returned on a tie</td></tr>
          <tr><td>Player Pair / Banker Pair</td><td>11 : 1 — first two cards same rank</td></tr>
          <tr><td>Perfect Pair</td><td>25 : 1 — either hand's first two cards identical (rank and suit)</td></tr>
          <tr><td>Small</td><td>1.5 : 1 — 4 cards in total</td></tr>
          <tr><td>Big</td><td>0.54 : 1 — 5 or 6 cards in total</td></tr>
        </table>
        <p>Minimum bet ${b.min.toLocaleString()} per box, up to ${b.maxTotal.toLocaleString()} per hand. Roadmap: <b style="color:#60a5fa">blue = Player</b>, <b style="color:#f87171">red = Banker</b>, <b style="color:#4ade80">green = Tie</b>; a small corner dot marks a Player/Banker pair. The shoe is reshuffled when about 25% is left.</p>
      </div>`);
    $$('[data-bac-bet]', host).forEach((el) => (el.onclick = () => bacAddBet(el.dataset.bacBet)));
    $$('[data-bac-chip]', host).forEach((el) => (el.onclick = () => { b.chip = Number(el.dataset.bacChip); render(); }));
    $('[data-bac-undo]', host).onclick = bacUndo;
    $('[data-bac-clear]', host).onclick = bacClear;
    $('[data-bac-deal]', host).onclick = bacDeal;
  }

  // --- 2. EXACT MIGX LOWCARD GREEN FELT TABLE (40x56px cards) ---------------
  function renderLowcard(host, g, secs) {
    const me = g.players.find((p) => p.id === State.me.id);
    const canJoin = g.state === 'joining' && !me;
    const canDraw = g.state === 'drawing' && me && me.alive && !me.drawn;
    const aliveCount = g.players.filter((p) => p.alive).length;
    const waitingCount = g.players.filter((p) => p.alive && !p.drawn).length;

    host.innerHTML = `
      <div class="mx-game-shell">
        <div class="mx-game-capsule">
          ${countdownRing(secs, 20)}
          <span class="mx-g-title">Lowcard</span>
          <span class="mx-g-pill open">${g.round ? `Round ${g.round}` : 'Joining'}</span>
          <span class="mx-g-meta">${aliveCount} left${g.state === 'drawing' ? ` · ${waitingCount} waiting` : ''}</span>
          <span class="spacer"></span>
          <button class="mx-g-ic" data-collapse title="Minimize">▾</button>
          <button class="mx-g-ic" data-gcmd="!stop" title="Stop">✕</button>
        </div>

        <div class="mx-felt-board">
          <div class="mx-felt-table">
            <div class="mx-felt-top">
              <span class="mx-felt-pill">${g.round ? `Round ${g.round}` : 'Open to Join'}</span>
              <span class="spacer"></span>
              <span class="mx-felt-pill">👥 ${aliveCount} left</span>
              <span class="mx-felt-pill">Entry ${g.bet} · Pot 🪙 ${g.pot}</span>
            </div>

            <div class="mx-lc-seats ${g.players.length > 8 ? 'compact' : ''} ${g.players.length > 20 ? 'scroll' : ''}">
              ${g.players.map((p) => {
                const cObj = p.cardObj || parseCardText(p.card);
                const showBack = g.state === 'drawing' && p.alive && !cObj;
                let cardHtml = `<span class="gk-card slot gk-lc">${!p.alive ? '💀' : '✓'}</span>`;
                if (cObj) {
                  const lcKey = `${g.round || 0}:${p.id}:${cObj.rank}${cObj.suit}`;
                  const already = uiState.lcSeenCards.has(lcKey);
                  uiState.lcSeenCards.add(lcKey);
                  cardHtml = gkFlipCard(cObj, 'gk-lc', { delayMs: 60, durationMs: 850, alreadyRevealed: already, lowest: !!cObj.isLowest });
                } else if (showBack) {
                  cardHtml = gkCardBack('gk-lc');
                }
                return `<div class="mx-lc-seat ${!p.alive ? 'out' : ''} ${cObj?.isLowest ? 'lowest' : ''}">
                  ${cardHtml}
                  <div class="mx-lc-player">
                    <span class="mx-lc-av">${esc(p.name.slice(0, 1).toUpperCase())}</span>
                    <span class="mx-lc-name">${esc(p.name)}</span>
                  </div>
                </div>`;
              }).join('')}
            </div>

            <div class="mx-felt-bottom">
              <span class="mx-felt-rule">Lowest card is out</span>
            </div>
          </div>

          <div class="mx-felt-cta-row">
            ${canJoin ? `<button class="rb-place-btn ready" data-gcmd="!j">Join LowCard (${g.bet})</button>` : ''}
            ${canDraw ? `<button class="rb-place-btn ready" data-gcmd="!d">Draw Card</button>` : ''}
            ${!canJoin && !canDraw ? `<div class="mx-watch-pill">${
              g.state === 'joining' && me
                ? `You joined (${g.players.length} in) — waiting for players…`
                : g.state === 'drawing' && me && me.drawn
                  ? `You drew ${esc(me.card || '')} — waiting for others`
                  : `You're watching — start next game with /lowcard or !start`
            }</div>` : ''}
          </div>
        </div>
      </div>`;

    $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
    $$('[data-gcmd]', host).forEach((b) => (b.onclick = () => sendCmd(b.dataset.gcmd)));
  }

  // --- 3. MIGX EMERALD DICE TABLE -------------------------------------------
  function renderDice(host, g, secs) {
    const me = g.players.find((p) => p.id === State.me.id);
    const canJoin = g.state === 'joining' && !me;

    host.innerHTML = `
      <div class="mx-game-shell">
        <div class="mx-game-capsule">
          ${countdownRing(secs, 25)}
          <span class="mx-g-title">Dice</span>
          <span class="mx-g-pill open">Entry ${g.bet}</span>
          <span class="mx-g-meta">pot ${fmtK(g.pot)}</span>
          <span class="spacer"></span>
          <button class="mx-g-ic" data-collapse title="Minimize">▾</button>
          <button class="mx-g-ic" data-gcmd="!stop" title="Stop">✕</button>
        </div>

        <div class="mx-felt-board">
          <div class="mx-felt-table">
            <div class="mx-felt-top">
              <span class="mx-felt-pill">2d6 Roll-Off</span>
              <span class="spacer"></span>
              <span class="mx-felt-pill">Entry ${g.bet} · Pot 🪙 ${g.pot}</span>
            </div>
            <div class="mx-lc-seats">
              ${g.players.map((p) => `
                <div class="mx-lc-seat">
                  <div class="mx-dice-box">${p.total ? `🎲 ${p.total}` : '🎲'}</div>
                  <div class="mx-lc-player">
                    <span class="mx-lc-av">${esc(p.name.slice(0, 1).toUpperCase())}</span>
                    <span class="mx-lc-name">${esc(p.name)}</span>
                  </div>
                </div>`).join('')}
            </div>
            <div class="mx-felt-bottom"><span class="mx-felt-rule">Highest 2d6 total wins the pot</span></div>
          </div>
          <div class="mx-felt-cta-row">
            ${canJoin
              ? `<button class="rb-place-btn ready" data-gcmd="!j">Join Dice (${g.bet})</button>`
              : `<div class="mx-watch-pill">Joined — auto-rolling when timer ends</div>`}
          </div>
        </div>
      </div>`;

    $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
    $$('[data-gcmd]', host).forEach((b) => (b.onclick = () => sendCmd(b.dataset.gcmd)));
  }

  // --- 4. EXACT MIGX TEEN PATTI OVAL FELT TABLE (22x30.8px cards) -----------
  function renderTeenPatti(host, g, secs) {
    const me = g.players.find((p) => p.id === State.me.id);
    const canJoin = g.state === 'joining' && !me;
    const myTurn = g.state === 'playing' && g.turnUserId === State.me.id;
    const hand = uiState.tpHand;

    host.innerHTML = `
      <div class="mx-game-shell">
        <div class="mx-game-capsule">
          ${countdownRing(secs, 25)}
          <span class="mx-g-title">Teen Patti</span>
          <span class="mx-g-pill open">Boot ${g.boot}</span>
          <span class="mx-g-meta">${g.activeCount}/${g.players.length} in · pot ${fmtK(g.pot)}</span>
          <span class="spacer"></span>
          <button class="mx-g-ic" data-collapse title="Minimize">▾</button>
          <button class="mx-g-ic" data-gcmd="!stop" title="Stop">✕</button>
        </div>

        <div class="mx-felt-board">
          <div class="mx-tp-oval">
            <div class="mx-tp-center-pot">
              <span class="mx-tp-pot-pill">Pot <b>${Number(g.pot || 0).toLocaleString()}</b></span>
              <span class="mx-tp-stake">Stake ${g.stake}</span>
            </div>
            <div class="mx-tp-seats">
              ${g.players.map((p) => {
                const isMe = p.id === State.me.id;
                const showMyCards = isMe && g.state === 'playing' && !p.packed && hand?.seen && hand?.cards?.length;
                let tpCardsHtml = gkFanBack('gk-tp');
                if (showMyCards) {
                  const tpKey = hand.cards.map((c) => c.label || `${c.rank}${c.suit}`).join('');
                  const already = uiState.tpSeenKey === tpKey;
                  uiState.tpSeenKey = tpKey;
                  tpCardsHtml = `<div class="gk-reveal">${hand.cards.map((c, idx) => gkFlipCard(c, 'gk-tp', {
                    delayMs: idx * 320,
                    durationMs: 900,
                    alreadyRevealed: already,
                  })).join('')}</div>`;
                }
                return `<div class="mx-tp-seat ${p.packed ? 'packed' : ''} ${p.id === g.turnUserId ? 'turn' : ''}">
                  ${tpCardsHtml}
                  <div class="mx-tp-name">${esc(p.name)}</div>
                  <span class="mx-tp-tag ${p.packed ? 'packed' : p.seen ? 'seen' : ''}">
                    ${p.packed ? 'Packed' : p.seen ? 'Seen' : 'Blind'}
                  </span>
                </div>`;
              }).join('')}
            </div>
          </div>

          <div class="mx-felt-cta-row">
            ${canJoin ? `<button class="rb-place-btn ready" data-gcmd="!j">Join Teen Patti (${g.boot})</button>` : ''}
            ${g.state === 'playing' && me && !me.packed && hand && !hand.seen
              ? `<button class="mx-tp-btn cyan" data-gcmd="!see">See</button>` : ''}
            ${myTurn ? `
              <button class="mx-tp-btn coral" data-gcmd="!bet">Bet ${g.stake}</button>
              <button class="mx-tp-btn amber" data-gcmd="!raise">Raise ${(g.stake * 2).toLocaleString()}</button>
              ${g.activeCount === 2 ? `<button class="mx-tp-btn green" data-gcmd="!show">Show</button>` : ''}
              <button class="mx-tp-btn dark" data-gcmd="!pack">Pack</button>
            ` : (!canJoin ? `<div class="mx-watch-pill">${g.state === 'joining' ? `Joined (${g.players.length}) — waiting for table…` : g.turnName ? `⏳ ${esc(g.turnName)}'s turn` : 'Watching table'}</div>` : '')}
          </div>
        </div>
      </div>`;

    $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
    $$('[data-gcmd]', host).forEach((b) => (b.onclick = () => sendCmd(b.dataset.gcmd)));
  }

  // --- 5. CRICKET OVER CHALLENGE GUI ---------------------------------------
  function renderCricket(host, g, secs) {
    const me = (g.players || []).find((p) => p.id === State.me.id);
    const canJoin = g.state === 'joining' && !me;
    const maxBalls = g.maxBalls || 6;
    const batting = g.state === 'batting';
    const canBat = batting && me && !me.out && !me.batted;

    host.innerHTML = `
      <div class="mx-game-shell">
        <div class="mx-game-capsule">
          ${countdownRing(secs, uiState.totalSecs)}
          <span class="mx-g-title">Cricket</span>
          <span class="mx-g-pill open">${g.isSuperOver ? 'Super Over' : g.state === 'joining' ? `Bet ${fmtK(g.bet)}` : `Ball ${g.ball}/${maxBalls}`}</span>
          <span class="mx-g-meta">${(g.players || []).length} players · pot ${fmtK(g.pot)}</span>
          <span class="spacer"></span>
          <button class="mx-g-ic" data-collapse title="Minimize">▾</button>
          <button class="mx-g-ic" data-gcmd="!stop" title="Stop">✕</button>
        </div>

        <div class="mx-felt-board crk-board">
          <div class="mx-felt-inner">
            <div class="crk-grid">
              ${(g.players || []).map((p) => `
                <div class="crk-seat ${batting && !p.out && !p.batted ? 'turn' : ''} ${p.out ? 'out' : ''}">
                  <div class="crk-seat-top">
                    <span class="mx-lc-av">${esc((p.name || 'P').slice(0, 1).toUpperCase())}</span>
                    <b class="crk-name">${esc(p.name)}</b>
                    ${p.out ? `<span class="crk-badge out">${esc((p.lastShot || 'OUT').replace(/^SO: /, '').replace(/[!☝️\uFE0F\s]+$/gu, '') || 'OUT')}</span>` : batting && !p.batted ? '<span class="crk-badge bat">BAT</span>' : ''}
                  </div>
                  <div class="crk-score">${p.runs || 0} runs · ${p.balls || 0}/${maxBalls} balls${p.lastShot ? ` · ${esc(p.lastShot)}` : ''}</div>
                </div>`).join('')}
            </div>
            <div class="mx-felt-bottom"><span class="mx-felt-rule">${g.lastOutcome ? esc(g.lastOutcome) : 'Highest score wins! Avoid OUT balls.'}</span></div>
          </div>
          <div class="mx-felt-cta-row">
            ${canJoin ? `<button class="rb-place-btn ready" data-gcmd="!j">Join Cricket (${g.bet})</button>` : ''}
            ${canBat ? `<button class="rb-place-btn ready" data-gcmd="!bat">🏏 Swing Bat — ball ${g.ball}</button>` : ''}
            ${!canJoin && !canBat ? `<div class="mx-watch-pill">${g.state === 'joining' ? 'Joined — waiting for toss…' : me?.out ? 'You are out' : me?.batted ? 'Shot played — next ball soon' : 'Match in progress'}</div>` : ''}
          </div>
        </div>
      </div>`;

    $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
    $$('[data-gcmd]', host).forEach((b) => (b.onclick = () => sendCmd(b.dataset.gcmd)));
  }

  // --- 6. FLAPPY RUN: pick a bet, then everyone flies the same course ----------
  function flappyBoardHtml(g) {
    const players = g.players || [];
    const top = Math.max(1, ...players.map((p) => p.score || 0));
    return players.map((p, i) => `
      <div class="fl-row ${p.id === State.me.id ? 'me' : ''} ${p.dead ? 'dead' : ''}">
        <span class="fl-rank">${i + 1}</span>
        <span class="fl-name">${esc(p.name)}</span>
        <span class="fl-bar"><i style="width:${Math.max(4, Math.round(((p.score || 0) / top) * 100))}%"></i></span>
        <b class="fl-score">${p.score || 0}${p.dead ? ' 💥' : ''}</b>
      </div>`).join('');
  }

  function renderFlappy(host, g, secs) {
    const me = (g.players || []).find((p) => p.id === State.me.id);
    const header = (pill, pillCls) => `
      <div class="mx-game-capsule">
        ${g.state === 'betting' ? countdownRing(secs, uiState.totalSecs) : '<span class="mx-ring"><span style="font-size:18px">🐤</span></span>'}
        <span class="mx-g-title">Flappy Run</span>
        <span class="mx-g-pill ${pillCls}">${pill}</span>
        <span class="mx-g-meta">pot ${fmtK(g.pot)}</span>
        <span class="spacer"></span>
        ${g.state === 'playing' && me && !me.dead ? '' : '<button class="mx-g-ic" data-collapse title="Minimize to chat">▾</button>'}
        <button class="mx-g-ic" data-gcmd="!stop" title="Stop">✕</button>
      </div>`;

    // ---- Betting: choose your bet first, then join -------------------------
    if (g.state === 'betting') {
      destroyFlappy();
      const bet = g.bet || 500;
      host.innerHTML = `
        <div class="mx-game-shell">
          ${header('Bets open', 'open')}
          <div class="fl-lobby">
            <div class="fl-hero">🐤<div><b>Everyone plays for ${fmtK(bet)}</b><span>Highest score takes the pot. Tap or press Space to flap.</span></div></div>
            <button class="rb-place-btn ${me ? '' : 'ready'}" data-fjoin ${me ? 'disabled' : ''}>${me ? `Joined ✓ — ${fmtK(me.bet)} in` : `🐤 Join for ${bet.toLocaleString()}`}</button>
            <div class="fl-players">
              ${(g.players || []).map((p) => `<span class="rb-lb-pill ${p.id === State.me.id ? 'mine' : ''}"><b>${esc(p.name)}</b> ${fmtK(p.bet)}</span>`).join('')}
            </div>
            <div class="rb-footnote">Needs 2+ flyers · winner takes the pot (house fee applies)</div>
          </div>
        </div>`;
      $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
      $$('[data-gcmd]', host).forEach((b) => (b.onclick = () => sendCmd(b.dataset.gcmd)));
      const joinBtn = $('[data-fjoin]', host);
      if (joinBtn && !me) joinBtn.onclick = () => sendCmd('!fjoin');
      return;
    }

    // ---- Playing: the canvas stays alive while only the live board refreshes ----
    if (g.state === 'playing') {
      const key = `${g.round}:${g.seed}`;
      if (uiState.flappy?.key === key && host.dataset.fkey === key) {
        const board = $('[data-fboard]', host);
        if (board) board.innerHTML = flappyBoardHtml(g);
        return;
      }
      destroyFlappy();
      // The race takes over about three quarters of the screen.
      view.root?.querySelector('.mx-stage')?.classList.add('fl-big');
      host.dataset.fkey = key;
      const flying = !!me && !me.dead;
      host.innerHTML = `
        <div class="mx-game-shell">
          ${header(flying ? 'You are flying' : me ? 'Watching' : 'Race live', 'open')}
          <div class="fl-stage">
            ${me ? '<canvas class="fl-canvas" data-fcanvas></canvas>' : '<div class="fl-spectate">🐤 Race in progress — watch the scores climb</div>'}
            <div class="fl-board" data-fboard>${flappyBoardHtml(g)}</div>
          </div>
        </div>`;
      $('[data-collapse]', host)?.addEventListener('click', () => { uiState.collapsed = true; render(); });
      $$('[data-gcmd]', host).forEach((b) => (b.onclick = () => sendCmd(b.dataset.gcmd)));
      uiState.flappy = { key, run: null };
      const canvas = $('[data-fcanvas]', host);
      if (canvas && me) {
        const startAt = Date.now() + (g.startsInMs || 0);
        // Rejoining a run that is already under way means you have crashed out of it.
        if (me.dead || (g.startsInMs || 0) < -800) {
          const run = new FlappyRun(canvas, { seed: g.seed, startAt, playable: false });
          run.dead = true;
          run.score = me.score || 0;
          run.start();
          uiState.flappy.run = run;
          if (!me.dead) State.socket?.emit('flappy:score', { roomId: view.room.id, score: me.score || 0, dead: true });
        } else {
          let lastSent = 0;
          const run = new FlappyRun(canvas, {
            seed: g.seed, startAt,
            onScore: (score) => { lastSent = score; State.socket?.emit('flappy:score', { roomId: view.room.id, score, dead: false }); },
            onDead: (score) => { State.socket?.emit('flappy:score', { roomId: view.room.id, score: Math.max(score, lastSent), dead: true }); },
          });
          run.start();
          uiState.flappy.run = run;
        }
      }
      return;
    }

    // ---- Result ---------------------------------------------------------------
    destroyFlappy();
    const r = g.result;
    host.innerHTML = `
      <div class="mx-game-shell">
        ${header('Finished', 'win')}
        <div class="fl-lobby">
          <div class="fl-winner">🏆 <b>${esc(r?.winnerName || '—')}</b> wins ${fmtK(r?.won || 0)} with a score of ${r?.score ?? 0}</div>
          <div class="fl-board">${flappyBoardHtml(g)}</div>
        </div>
      </div>`;
    $('[data-collapse]', host).onclick = () => { uiState.collapsed = true; render(); };
    $$('[data-gcmd]', host).forEach((b) => (b.onclick = () => sendCmd(b.dataset.gcmd)));
    if (r && uiState.flappyResultKey !== `${g.round}:${r.winnerId}:${r.score}`) {
      uiState.flappyResultKey = `${g.round}:${r.winnerId}:${r.score}`;
      sound(r.winnerId === State.me.id ? 'win' : 'lose');
    }
  }

  return {
    setGame,
    syncTick,
    setHand,
    destroy: () => {
      ensureTicker(false);
      clearRevealTimer();
      bacClearTimers();
      view.gameBarEl?.removeEventListener('pointerdown', onPtrDown);
      window.removeEventListener('pointerup', onPtrEnd);
      window.removeEventListener('pointercancel', onPtrEnd);
    },
  };
}

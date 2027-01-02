// Fun room commands run by the mivoo bot: /rashifal, /ask, /joke, /fact, /suggest, /tod, /poll + /vote,
// /quiz (room trivia host) and /wordchain. The "buddy" answers from built-in rules, not from an AI service.
import crypto from 'node:crypto';
import { db } from './db.js';
import { roomParticipants } from './realtime.js';
import { botSay, botWhisper } from './bot.js';
import { addCredit, getCredit } from './leveling.js';
import { QUIZ } from './routes/brain.routes.js';
import { addPassXp } from './engage.js';

const pick = (a) => a[crypto.randomInt(a.length)];
const day = () => new Date().toISOString().slice(0, 10);
const fmt = (n) => Number(n || 0).toLocaleString();

// ─────────── Rashifal ───────────
const SIGNS = [
  ['mesh', 'Mesh (Aries) ♈'], ['brish', 'Brish (Taurus) ♉'], ['mithun', 'Mithun (Gemini) ♊'], ['karkat', 'Karkat (Cancer) ♋'],
  ['singha', 'Singha (Leo) ♌'], ['kanya', 'Kanya (Virgo) ♍'], ['tula', 'Tula (Libra) ♎'], ['brischik', 'Brischik (Scorpio) ♏'],
  ['dhanu', 'Dhanu (Sagittarius) ♐'], ['makar', 'Makar (Capricorn) ♑'], ['kumbha', 'Kumbha (Aquarius) ♒'], ['meen', 'Meen (Pisces) ♓'],
];
const ALIASES = { aries: 'mesh', taurus: 'brish', gemini: 'mithun', cancer: 'karkat', leo: 'singha', virgo: 'kanya', libra: 'tula', scorpio: 'brischik', sagittarius: 'dhanu', capricorn: 'makar', aquarius: 'kumbha', pisces: 'meen', brishabha: 'brish', brishchik: 'brischik', vrischik: 'brischik', simha: 'singha' };
const R_LOVE = ['Aaj maya ko mausam ramro chha 💕', 'Purano sathi le message garna sakchha 📱', 'Single hunuhunchha bhane natlaunus — naya chinari huna sakchha ✨', 'Partner sanga chhoto jhagada hola, tara mitho sulaha 🤝'];
const R_MONEY = ['Paisa ko bare ma dhyan dinus — aaj kharcha kam garnus 💰', 'Aakasmik laabh ko yog chha 🍀', 'Purano udhaar farkina sakchha 💳', 'Game ma limit rakhera khelnus — lobh nagarnus 🎲'];
const R_WORK = ['Kaam ma saphalta milchha 💼', 'Naya avasar ko khabar aauna sakchha 📢', 'Saathi haru ko sahayog milchha 👥', 'Dhairya rakhnus, mehnat ko phal ahile aaudaina ⏳'];
function rashifal(signKey) {
  const h = crypto.createHash('sha256').update(`${day()}:${signKey}`).digest();
  const p = (arr, i) => arr[h[i] % arr.length];
  return { love: p(R_LOVE, 0), money: p(R_MONEY, 1), work: p(R_WORK, 2), lucky: 1 + (h[3] % 9), color: ['Rato', 'Hariyo', 'Nilo', 'Pahelo', 'Seto', 'Gulabi', 'Kalo'][h[4] % 7], stars: 3 + (h[5] % 3) };
}

// ─────────── Buddy ───────────
const JOKES = [
  'Why did the phone go to school? To get smarter! 📱', 'Momo ko manoj? “Steam”-ing hot! 🥟', 'Wi-Fi ra maya — dui ota ma signal weak huda sabai kura bigrchha 😅',
  'Why was the computer cold? It left its Windows open! 🪟', 'Teacher: Why are you late? Student: Sir, “Load-shedding” le alarm bajena! 🔌', 'Programmer ko wife: “Poila kinmel gara.” Programmer: “Tara kina?” 🛒',
];
const FACTS = [
  'Mount Everest grows about 4 mm higher every year 🏔️', 'Nepal is the only country in the world without a rectangular flag 🇳🇵', 'A group of flamingos is called a “flamboyance” 🦩',
  'Honey never spoils — jars found in Egyptian tombs were still edible 🍯', 'Octopuses have three hearts 🐙', 'Lumbini, Nepal is the birthplace of Lord Buddha ☸️',
];
const GAME_TIPS = [
  ['🚀 Live Crash', 'Cash out before the rocket flies away — open Game Lounge → Live Crash.'], ['⚔️ Duels', 'Challenge a friend to Tic-Tac-Toe from their profile.'],
  ['🧠 Trivia Blitz', 'Quick Nepal & world quiz — earns credits every round.'], ['🔤 Daily Word', 'One new 5-letter word every day.'], ['🎰 Lucky Draw', 'Buy a ticket — a winner is drawn every hour.'],
  ['🎴 Baccarat', 'Open the Baccarat room for instant hands.'], ['🎟️ Season Pass', 'Play, chat and level up to unlock monthly rewards.'],
];
function buddyReply(user, q) {
  const s = q.toLowerCase();
  if (/\b(hi|hello|namaste|hey)\b/.test(s)) return `Namaste @${user.username}! 👋 Ma mivoo buddy hu. “/joke”, “/fact”, “/suggest”, “/rashifal mesh” ya “/quiz” try garnus.`;
  if (/(credit|balance|paisa)/.test(s)) return `💳 Tapai ko balance ${fmt(getCredit(user.id))} mivooCredit chha. Daily rewards ra Season Pass bata aru kamaauna sakinchha.`;
  if (/(game|khel|play)/.test(s)) { const [n, t] = pick(GAME_TIPS); return `${n}: ${t}`; }
  if (/(friend|saathi|dm|message)/.test(s)) return 'Profile ma “Follow” thichnus — unle follow back garepachhi friend banchha, ani Direct Message garna milchha. 💬';
  if (/(gift|upahar)/.test(s)) return 'Gift pathauna: /gift @user <gift> ya /g all <gift>. Same gift chhitai pathayo bhane COMBO banchha! 🔥';
  if (/(joke|hasau|funny)/.test(s)) return pick(JOKES);
  if (/(level|xp)/.test(s)) return `⭐ Tapai Level ${user.level} ma hunuhunchha. Chat garera, game khelera, daily rewards bata XP badhaunus.`;
  if (/(who are you|tapai ko ho|who r u)/.test(s)) return 'Ma mivoo buddy — chhoto sahayogi bot. Ma AI model haina, tara dherai kura bata sakchhu! 🤖';
  return `Hmm, “${q.slice(0, 60)}” ko thik jawaf malai thaha chhaina 🤔 — “/suggest”, “/joke”, “/fact” ya “/help” try garnus.`;
}

// ─────────── Room state: polls, quiz, word chain ───────────
const polls = new Map();   // roomId -> {q, options, votes:Map(userId->idx), by}
const quizzes = new Map(); // roomId -> {q, answers[], correct, timer, reward}
const chains = new Map();  // roomId -> {last, used:Set, scores:Map, lastUser}

const realIds = (roomId) => roomParticipants(roomId).filter((id) => id > 0);
const nameOf = (id) => db.prepare('SELECT username FROM users WHERE id = ?').get(id)?.username || 'someone';

function tally(p) {
  const counts = p.options.map(() => 0);
  for (const i of p.votes.values()) counts[i]++;
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  return p.options.map((o, i) => `${i + 1}. ${o} — ${counts[i]} (${Math.round((counts[i] / total) * 100)}%)`).join('\n');
}

function endQuiz(roomId, timedOut) {
  const z = quizzes.get(roomId); if (!z) return;
  clearTimeout(z.timer); quizzes.delete(roomId);
  if (timedOut) botSay(roomId, `⏰ Time up! The answer was *${z.answers[z.correct]}*.`);
}

// Called for every normal chat message in a public room.
export function onRoomChatMessage({ roomId, user, content }) {
  const z = quizzes.get(roomId);
  if (z) {
    const t = content.trim().toLowerCase();
    const hit = t === String.fromCharCode(97 + z.correct) || t === String(z.correct + 1) || t === z.answers[z.correct].toLowerCase();
    if (hit) {
      endQuiz(roomId, false);
      addCredit(user.id, z.reward, 'room quiz win');
      addPassXp(user.id, 4);
      botSay(roomId, `🎉 @${user.username} got it first! *${z.answers[z.correct]}* — +${fmt(z.reward)} mivooCredit.`);
    }
  }
  const c = chains.get(roomId);
  if (c && !content.startsWith('/')) {
    const w = content.trim().toLowerCase().replace(/[^a-z]/g, '');
    if (w.length >= 3 && w.length <= 20 && w[0] === c.last && !c.used.has(w) && c.lastUser !== user.id && content.trim().split(/\s+/).length === 1) {
      c.used.add(w); c.last = w[w.length - 1]; c.lastUser = user.id;
      c.scores.set(user.id, (c.scores.get(user.id) || 0) + w.length);
      botSay(roomId, `✅ @${user.username}: *${w}* (+${w.length}) → next word starts with *${c.last.toUpperCase()}*`);
    }
  }
}

// Returns true when the text was one of these commands.
export function handleFunCommand({ roomId, user, text }) {
  const parts = text.trim().split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const rest = parts.slice(1).join(' ').trim();

  switch (cmd) {
    case '/rashifal':
    case '/horoscope': {
      const key = ALIASES[rest.toLowerCase()] || rest.toLowerCase();
      const sign = SIGNS.find(([k]) => k === key);
      if (!sign) { botWhisper(roomId, user.id, `🔮 Rashifal: “/rashifal <rashi>” — ${SIGNS.map(([k]) => k).join(', ')}`); return true; }
      const r = rashifal(sign[0]);
      botSay(roomId, `🔮 *Aajako Rashifal — ${sign[1]}*  ${'⭐'.repeat(r.stars)}\n❤️ ${r.love}\n💰 ${r.money}\n💼 ${r.work}\n🍀 Lucky number: ${r.lucky} · Lucky colour: ${r.color}`);
      return true;
    }
    case '/ask':
    case '/buddy':
      if (!rest) { botWhisper(roomId, user.id, '🤖 “/ask <kura>” — ma mivoo buddy! Jokes, facts, game suggestions ra help dinchhu.'); return true; }
      botSay(roomId, `🤖 @${user.username}: ${buddyReply(user, rest)}`);
      return true;
    case '/joke': botSay(roomId, `😂 ${pick(JOKES)}`); return true;
    case '/fact': botSay(roomId, `💡 Did you know? ${pick(FACTS)}`); return true;
    case '/suggest': { const [n, t] = pick(GAME_TIPS); botSay(roomId, `🎮 @${user.username}, try ${n} — ${t}`); return true; }

    case '/tod':
    case '/truthordare':
    case '/spin': {
      const ids = realIds(roomId);
      if (ids.length < 2) { botWhisper(roomId, user.id, '🍾 Need at least 2 people in the room to spin the bottle.'); return true; }
      const target = pick(ids);
      const truth = ['Tapai ko sabai bhanda lajjaspad moment ke thiyo?', 'Aaja samma ko sabai bhanda ajib sapana?', 'Yo room ma kasle sabai bhanda ramro chat garchha?', 'Kunai secret talent?', 'Last pataka kina ro-era?'];
      const dare = ['Aafno sabai bhanda pyaro emoji 5 patak pathaunus!', 'Room lai ek ota joke sunaunus!', 'Aafno naam ulto lekhera pathaunus!', 'Yo room ko kunai ek jana lai compliment dinus!', 'Hajur ko status 10 minute ko lagi “I love momo” banaunus 🥟'];
      const isTruth = crypto.randomInt(2) === 0;
      botSay(roomId, `🍾 The bottle points to @${nameOf(target)}!\n${isTruth ? '🔍 TRUTH' : '🔥 DARE'}: ${pick(isTruth ? truth : dare)}`);
      return true;
    }

    case '/poll': {
      const bits = rest.split('|').map((s) => s.trim()).filter(Boolean);
      if (bits.length < 3 || bits.length > 7) { botWhisper(roomId, user.id, '📊 Usage: /poll Question | option 1 | option 2 [| option 3 …] (max 6 options)'); return true; }
      polls.set(roomId, { q: bits[0].slice(0, 120), options: bits.slice(1).map((o) => o.slice(0, 40)), votes: new Map(), by: user.id });
      const p = polls.get(roomId);
      botSay(roomId, `📊 *POLL by @${user.username}:* ${p.q}\n${tally(p)}\nVote with /vote <number> · close with /pollend`);
      return true;
    }
    case '/vote': {
      const p = polls.get(roomId);
      if (!p) { botWhisper(roomId, user.id, '📊 There is no open poll in this room.'); return true; }
      const n = Number(rest) - 1;
      if (!(n >= 0 && n < p.options.length)) { botWhisper(roomId, user.id, `📊 Vote with /vote 1-${p.options.length}`); return true; }
      const changed = p.votes.has(user.id);
      p.votes.set(user.id, n);
      botSay(roomId, `🗳️ @${user.username} ${changed ? 'changed their vote' : 'voted'}!\n📊 ${p.q}\n${tally(p)}`);
      return true;
    }
    case '/pollend': {
      const p = polls.get(roomId);
      if (!p) { botWhisper(roomId, user.id, '📊 No open poll.'); return true; }
      if (p.by !== user.id && !['admin', 'super_admin', 'platform_admin', 'moderator', 'staff'].includes(user.role)) { botWhisper(roomId, user.id, '📊 Only the poll creator or a moderator can close it.'); return true; }
      polls.delete(roomId);
      botSay(roomId, `📊 *Poll closed:* ${p.q}\n${tally(p)}`);
      return true;
    }

    case '/quiz':
    case '/trivia': {
      if (quizzes.has(roomId)) { botWhisper(roomId, user.id, '🧠 A quiz question is already running!'); return true; }
      const q = pick(QUIZ);
      const correctText = q[1][q[2]];
      const reward = 1500;
      const z = { q: q[0], answers: q[1], correct: q[2], reward, timer: setTimeout(() => endQuiz(roomId, true), 25_000) };
      z.timer.unref?.();
      quizzes.set(roomId, z);
      botSay(roomId, `🧠 *QUIZ TIME!* (${q[3]}) — first correct answer wins ${fmt(reward)} mivooCredit!\n${q[0]}\n${q[1].map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n')}\nType the letter (A–D) or the answer. 25 seconds!`);
      void correctText;
      return true;
    }

    case '/wordchain':
    case '/wc': {
      const sub = rest.toLowerCase();
      if (sub === 'end' || sub === 'stop') {
        const c = chains.get(roomId);
        if (!c) { botWhisper(roomId, user.id, '🔤 No word chain running.'); return true; }
        chains.delete(roomId);
        const board = [...c.scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, s], i) => `${['🥇', '🥈', '🥉', '4.', '5.'][i]} @${nameOf(id)} — ${s}`).join('\n') || 'Nobody played.';
        botSay(roomId, `🔤 *Word chain over!*\n${board}`);
        const top = [...c.scores.entries()].sort((a, b) => b[1] - a[1])[0];
        if (top && top[1] >= 15) { addCredit(top[0], 1000, 'word chain win'); botSay(roomId, `🏆 @${nameOf(top[0])} wins +1,000 mivooCredit!`); }
        return true;
      }
      if (chains.has(roomId)) { botWhisper(roomId, user.id, '🔤 A word chain is already running. Use /wordchain end to stop it.'); return true; }
      const start = pick(['apple', 'river', 'mountain', 'star', 'night', 'dream', 'train', 'music']);
      chains.set(roomId, { last: start[start.length - 1], used: new Set([start]), scores: new Map(), lastUser: 0 });
      botSay(roomId, `🔤 *WORD CHAIN started!* First word: *${start}*\nType one English word that starts with *${start[start.length - 1].toUpperCase()}*. Each word must start with the last letter of the previous one, and you can't go twice in a row. Longer words score more. /wordchain end to finish.`);
      return true;
    }
    default:
      return false;
  }
}

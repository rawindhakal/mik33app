// Brain games: daily Wordle, Trivia Blitz and Reaction Race. All scoring happens on the server.
import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import { authRequired } from '../middleware.js';
import { writeLimiter } from '../security.js';
import { addCredit, getCredit, grantAchievement } from '../leveling.js';
import { recordGameStat } from '../games-suite.js';
import { addPassXp, onGameResult } from '../engage.js';

export const brainRouter = Router();

db.exec(`
CREATE TABLE IF NOT EXISTS wordle_games (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  guesses TEXT DEFAULT '[]',
  status  TEXT DEFAULT 'playing',            -- playing | won | lost
  PRIMARY KEY (user_id, day)
);
CREATE TABLE IF NOT EXISTS brain_scores (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game    TEXT NOT NULL,                     -- trivia | reaction
  day     TEXT NOT NULL,
  score   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_brain_scores ON brain_scores(game, day, score);
`);

const day = () => new Date().toISOString().slice(0, 10);
const pad = (b) => b;

// ───────────── Wordle ─────────────
const WORDS = ('about above actor adult after again agent alarm album alert alive angel anger angle apple arena armor arrow audio award baker beach beard begin '
  + 'black blade blame blank blast blind block blood bloom board boost brain brave bread break brick bride brief bring brown brush build bunch cabin cable candy '
  + 'carry catch chain chair chalk charm chart chase cheap check cheek chess chest chief child chill china civil claim class clean clear clerk click cliff climb '
  + 'clock close cloud coach coast color coral couch could count court cover crack craft crane crash crazy cream crime cross crowd crown cycle daily dance death '
  + 'delay depth devil diary dirty doubt dozen draft drama dream dress drink drive eager early earth eight elbow elder empty enemy enjoy enter equal error event '
  + 'every exact extra fable faith false fancy fault feast fever field fifty fight final flame flash fleet float flood floor flour fluid focus force forge frame '
  + 'fresh front fruit funny ghost giant glass globe glory grace grade grain grand grape grass great green greet group guard guess guest guide habit happy heart '
  + 'heavy hello honey horse hotel house human humor ideal image index inner input issue ivory jelly jewel joint juice knife label large laser laugh layer learn '
  + 'lemon level light limit local logic loose lucky lunch magic major maple march match mayor media melon metal might minor mixed model money month moral motor '
  + 'mount mouse mouth movie music nerve never night noble noise north novel nurse ocean offer olive onion opera orbit order other outer owner panel paper party '
  + 'peace pearl phase phone photo piano pilot pitch pizza place plain plane plant plate point polar power press price pride prime print prize proof proud pulse '
  + 'queen quest quick quiet radio raise range rapid ratio reach ready realm river robot rocky round route royal rural salad scale scene score sense seven shade '
  + 'shake shape share sharp sheep shelf shell shine shirt shock shoot short sight silly since sixty skill sleep slice small smart smile smoke snake solid solve '
  + 'sound south space spare speak speed spend spice spoon sport staff stage stair stamp stand star start state steam steel stick stone store storm story sugar '
  + 'suite sunny super sweet swift table taste teach tease tenth thank theme thick thing think third three throw tiger tight title toast today tooth topic total '
  + 'touch tower trace track trade trail train treat trend trial tribe trick truck trust truth twice uncle under union unity until upper urban usual valid value '
  + 'video virus visit vital voice waste watch water wheel where which while white whole whose widow world worry worth would wound youth zebra').split(' ');
function wordOfDay() {
  const h = crypto.createHash('sha256').update(`mig33-wordle-${day()}`).digest();
  return WORDS[h.readUInt32BE(0) % WORDS.length];
}
function mark(guess, answer) {
  const res = Array(5).fill('x');
  const left = answer.split('');
  for (let i = 0; i < 5; i++) if (guess[i] === answer[i]) { res[i] = 'g'; left[i] = null; }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 'g') continue;
    const k = left.indexOf(guess[i]);
    if (k >= 0) { res[i] = 'y'; left[k] = null; }
  }
  return res.join('');
}
function wordleState(userId) {
  const g = db.prepare('SELECT * FROM wordle_games WHERE user_id = ? AND day = ?').get(userId, day());
  const guesses = g ? JSON.parse(g.guesses) : [];
  const answer = wordOfDay();
  const status = g?.status || 'playing';
  return { status, rows: guesses.map((w) => ({ word: w, marks: mark(w, answer) })), left: 6 - guesses.length,
    answer: status === 'lost' ? answer : undefined };
}
brainRouter.get('/wordle', authRequired, (req, res) => res.json(wordleState(req.user.id)));
brainRouter.post('/wordle/guess', authRequired, writeLimiter, (req, res) => {
  const word = String(req.body?.word || '').toLowerCase().trim();
  if (!/^[a-z]{5}$/.test(word)) return res.status(400).json({ error: 'Enter a 5-letter word.' });
  const st = wordleState(req.user.id);
  if (st.status !== 'playing') return res.status(400).json({ error: 'You already finished today’s word.' });
  const answer = wordOfDay();
  const guesses = [...st.rows.map((r) => r.word), word];
  const won = word === answer;
  const status = won ? 'won' : guesses.length >= 6 ? 'lost' : 'playing';
  db.prepare(`INSERT INTO wordle_games (user_id, day, guesses, status) VALUES (?, ?, ?, ?)
              ON CONFLICT(user_id, day) DO UPDATE SET guesses = excluded.guesses, status = excluded.status`)
    .run(req.user.id, day(), JSON.stringify(guesses), status);
  let reward = 0;
  if (won) {
    reward = 4000 - (guesses.length - 1) * 500;
    addCredit(req.user.id, reward, 'wordle win');
    grantAchievement(req.user.id, 'wordle_win');
    addPassXp(req.user.id, 20);
  } else if (status === 'lost') addPassXp(req.user.id, 5);
  res.json({ ...wordleState(req.user.id), reward, mikCredit: getCredit(req.user.id) });
});

// ───────────── Trivia Blitz ─────────────
// [question, [options], answerIndex, category]
export const QUIZ = [
  ['What is the capital of Nepal?', ['Pokhara', 'Kathmandu', 'Lalitpur', 'Biratnagar'], 1, 'Nepal'],
  ['Which is the highest mountain in the world?', ['K2', 'Kangchenjunga', 'Everest', 'Lhotse'], 2, 'Nepal'],
  ['Birthplace of Lord Buddha is…', ['Lumbini', 'Janakpur', 'Bhaktapur', 'Gorkha'], 0, 'Nepal'],
  ['The national flower of Nepal is…', ['Lotus', 'Rhododendron', 'Rose', 'Marigold'], 1, 'Nepal'],
  ['Nepal’s national animal is the…', ['Tiger', 'Yak', 'Cow', 'Elephant'], 2, 'Nepal'],
  ['Which festival is called the Festival of Lights in Nepal?', ['Dashain', 'Tihar', 'Holi', 'Teej'], 1, 'Nepal'],
  ['How many provinces does Nepal have?', ['5', '6', '7', '8'], 2, 'Nepal'],
  ['The longest river of Nepal is…', ['Koshi', 'Karnali', 'Gandaki', 'Bagmati'], 1, 'Nepal'],
  ['Which city is known as the City of Lakes in Nepal?', ['Pokhara', 'Dharan', 'Butwal', 'Hetauda'], 0, 'Nepal'],
  ['Which Nepali currency unit is used?', ['Taka', 'Rupee', 'Dinar', 'Ringgit'], 1, 'Nepal'],
  ['Who was the first person to summit Everest with Hillary?', ['Tenzing Norgay', 'Ang Rita', 'Appa Sherpa', 'Pasang Lhamu'], 0, 'Nepal'],
  ['The Nepal flag is unique because it is…', ['Round', 'Square', 'Non-rectangular', 'Triangular only'], 2, 'Nepal'],
  ['Which planet is known as the Red Planet?', ['Venus', 'Mars', 'Jupiter', 'Mercury'], 1, 'Science'],
  ['What gas do plants absorb from the air?', ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'], 2, 'Science'],
  ['H2O is the chemical formula for…', ['Salt', 'Water', 'Hydrogen', 'Oxygen'], 1, 'Science'],
  ['How many bones are in the adult human body?', ['106', '206', '306', '406'], 1, 'Science'],
  ['What is the largest planet in our solar system?', ['Saturn', 'Earth', 'Jupiter', 'Neptune'], 2, 'Science'],
  ['Light travels fastest in…', ['Water', 'Glass', 'Vacuum', 'Air'], 2, 'Science'],
  ['Which blood group is the universal donor?', ['A', 'B', 'AB', 'O negative'], 3, 'Science'],
  ['What is the hardest natural substance?', ['Gold', 'Iron', 'Diamond', 'Quartz'], 2, 'Science'],
  ['The Sun is a…', ['Planet', 'Star', 'Moon', 'Comet'], 1, 'Science'],
  ['How many continents are there?', ['5', '6', '7', '8'], 2, 'World'],
  ['Which is the largest ocean?', ['Atlantic', 'Indian', 'Arctic', 'Pacific'], 3, 'World'],
  ['Which country has the largest population?', ['USA', 'India', 'Indonesia', 'Brazil'], 1, 'World'],
  ['The Great Wall is in which country?', ['Japan', 'India', 'China', 'Korea'], 2, 'World'],
  ['Which is the longest river in the world?', ['Amazon', 'Nile', 'Yangtze', 'Mississippi'], 1, 'World'],
  ['Capital of Japan?', ['Osaka', 'Kyoto', 'Tokyo', 'Nagoya'], 2, 'World'],
  ['Which country gifted the Statue of Liberty to the USA?', ['England', 'France', 'Spain', 'Italy'], 1, 'World'],
  ['Which is the smallest country in the world?', ['Monaco', 'Vatican City', 'Malta', 'Nauru'], 1, 'World'],
  ['Sahara desert is on which continent?', ['Asia', 'Africa', 'Australia', 'Europe'], 1, 'World'],
  ['Who wrote “Romeo and Juliet”?', ['Dickens', 'Shakespeare', 'Austen', 'Twain'], 1, 'General'],
  ['How many players are in a football team on the pitch?', ['9', '10', '11', '12'], 2, 'Sports'],
  ['Which sport uses a shuttlecock?', ['Tennis', 'Badminton', 'Squash', 'Golf'], 1, 'Sports'],
  ['In cricket, how many runs is a “six”?', ['4', '5', '6', '8'], 2, 'Sports'],
  ['How many rings are on the Olympic flag?', ['4', '5', '6', '7'], 1, 'Sports'],
  ['Which country won the 2022 FIFA World Cup?', ['France', 'Brazil', 'Argentina', 'Germany'], 2, 'Sports'],
  ['“HTML” stands for…', ['HyperText Markup Language', 'High Tech Modern Language', 'Home Tool Markup Language', 'Hyperlink Text Mode'], 0, 'Tech'],
  ['Who founded Microsoft?', ['Steve Jobs', 'Bill Gates', 'Elon Musk', 'Larry Page'], 1, 'Tech'],
  ['What does “CPU” stand for?', ['Central Processing Unit', 'Computer Power Unit', 'Core Program Utility', 'Central Print Unit'], 0, 'Tech'],
  ['Which company makes the iPhone?', ['Samsung', 'Apple', 'Google', 'Nokia'], 1, 'Tech'],
  ['The original mig33 was a…', ['Mobile social network', 'Bank', 'Airline', 'Game console'], 0, 'Tech'],
  ['How many days are in a leap year?', ['364', '365', '366', '367'], 2, 'General'],
  ['Which colour is made by mixing blue and yellow?', ['Purple', 'Green', 'Orange', 'Brown'], 1, 'General'],
  ['How many minutes are in two hours?', ['100', '120', '180', '90'], 1, 'General'],
  ['What is 12 × 12?', ['124', '134', '144', '154'], 2, 'General'],
  ['Which month has the fewest days?', ['January', 'February', 'April', 'June'], 1, 'General'],
  ['How many sides does a hexagon have?', ['5', '6', '7', '8'], 1, 'General'],
  ['What is the opposite of “ancient”?', ['Old', 'Modern', 'Historic', 'Classic'], 1, 'General'],
  ['Which animal is the fastest on land?', ['Lion', 'Horse', 'Cheetah', 'Leopard'], 2, 'General'],
  ['Which instrument has black and white keys?', ['Guitar', 'Piano', 'Flute', 'Drum'], 1, 'General'],
  ['The Mona Lisa was painted by…', ['Van Gogh', 'Picasso', 'Da Vinci', 'Monet'], 2, 'General'],
];
const TRIVIA_Q = 10, TRIVIA_MS = 15_000, TRIVIA_DAILY = 5;
const trivia = new Map(); // userId -> session
brainRouter.get('/trivia', authRequired, (req, res) => {
  const played = db.prepare("SELECT COUNT(*) c FROM brain_scores WHERE user_id = ? AND game = 'trivia' AND day = ?").get(req.user.id, day()).c;
  const top = db.prepare(`SELECT u.display_name, u.username, MAX(s.score) score FROM brain_scores s JOIN users u ON u.id = s.user_id
                          WHERE s.game = 'trivia' AND s.day = ? GROUP BY s.user_id ORDER BY score DESC LIMIT 10`).all(day());
  res.json({ left: Math.max(0, TRIVIA_DAILY - played), perDay: TRIVIA_DAILY, questions: TRIVIA_Q,
    top: top.map((t) => ({ name: t.display_name || t.username, score: t.score })) });
});
function triviaView(s) {
  const q = QUIZ[s.order[s.i]];
  return { n: s.i + 1, of: TRIVIA_Q, category: q[3], question: q[0], options: q[1], ms: TRIVIA_MS, score: s.score };
}
brainRouter.post('/trivia/start', authRequired, writeLimiter, (req, res) => {
  const played = db.prepare("SELECT COUNT(*) c FROM brain_scores WHERE user_id = ? AND game = 'trivia' AND day = ?").get(req.user.id, day()).c;
  if (played >= TRIVIA_DAILY) return res.status(400).json({ error: 'No more Trivia rounds today — come back tomorrow!' });
  const idx = QUIZ.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  // a finished/abandoned round still counts, so quitting is not a free re-roll
  db.prepare("INSERT INTO brain_scores (user_id, game, day, score) VALUES (?, 'trivia', ?, 0)").run(req.user.id, day());
  const rowId = db.prepare('SELECT last_insert_rowid() id').get().id;
  const s = { order: idx.slice(0, TRIVIA_Q), i: 0, score: 0, correct: 0, shownAt: Date.now(), rowId };
  trivia.set(req.user.id, s);
  res.json(triviaView(s));
});
brainRouter.post('/trivia/answer', authRequired, writeLimiter, (req, res) => {
  const s = trivia.get(req.user.id);
  if (!s) return res.status(400).json({ error: 'Start a round first.' });
  const q = QUIZ[s.order[s.i]];
  const elapsed = Math.max(0, Date.now() - s.shownAt);
  const pick = Number(req.body?.choice);
  const ok = elapsed <= TRIVIA_MS + 1500 && pick === q[2];
  const gained = ok ? 100 + Math.max(0, Math.round((TRIVIA_MS - elapsed) / 150)) : 0;
  s.score += gained; if (ok) s.correct++;
  const out = { correct: ok, answer: q[2], gained, score: s.score };
  s.i++;
  if (s.i >= TRIVIA_Q) {
    const reward = s.score * 3;
    db.prepare('UPDATE brain_scores SET score = ? WHERE id = ?').run(s.score, s.rowId);
    addCredit(req.user.id, reward, 'trivia blitz');
    recordGameStat(req.user.id, 'trivia', s.correct >= 6, reward);
    onGameResult(req.user.id, s.correct >= 6, reward);
    addPassXp(req.user.id, 10 + s.correct * 2);
    if (s.correct === TRIVIA_Q) grantAchievement(req.user.id, 'quiz_master');
    trivia.delete(req.user.id);
    return res.json({ ...out, done: true, correctCount: s.correct, reward, mikCredit: getCredit(req.user.id) });
  }
  s.shownAt = Date.now() + 1200; // the client shows the answer for ~1.2s before the next question appears
  res.json({ ...out, done: false, next: triviaView(s) });
});

// ───────────── Reaction Race ─────────────
const reactions = new Map(); // userId -> {readyAt, startedAt}
const REACT_DAILY = 10;
brainRouter.get('/reaction', authRequired, (req, res) => {
  const played = db.prepare("SELECT COUNT(*) c FROM brain_scores WHERE user_id = ? AND game = 'reaction' AND day = ?").get(req.user.id, day()).c;
  const top = db.prepare(`SELECT u.display_name, u.username, MIN(s.score) ms FROM brain_scores s JOIN users u ON u.id = s.user_id
                          WHERE s.game = 'reaction' AND s.day = ? GROUP BY s.user_id ORDER BY ms ASC LIMIT 10`).all(day());
  const best = db.prepare("SELECT MIN(score) ms FROM brain_scores WHERE user_id = ? AND game = 'reaction' AND score > 0").get(req.user.id)?.ms || null;
  res.json({ left: Math.max(0, REACT_DAILY - played), perDay: REACT_DAILY, best, top: top.map((t) => ({ name: t.display_name || t.username, ms: t.ms })) });
});
brainRouter.post('/reaction/start', authRequired, (req, res) => {
  const played = db.prepare("SELECT COUNT(*) c FROM brain_scores WHERE user_id = ? AND game = 'reaction' AND day = ?").get(req.user.id, day()).c;
  if (played >= REACT_DAILY) return res.status(400).json({ error: 'No more tries today.' });
  const delay = crypto.randomInt(1500, 5500);
  reactions.set(req.user.id, { readyAt: Date.now() + delay });
  res.json({ delay });
});
brainRouter.post('/reaction/tap', authRequired, (req, res) => {
  const r = reactions.get(req.user.id);
  if (!r) return res.status(400).json({ error: 'Start first.' });
  reactions.delete(req.user.id);
  const ms = Date.now() - r.readyAt;
  if (ms < 0) {
    db.prepare("INSERT INTO brain_scores (user_id, game, day, score) VALUES (?, 'reaction', ?, 0)").run(req.user.id, day());
    return res.json({ early: true });
  }
  const shown = Math.max(60, ms - 30); // rough allowance for network delay
  db.prepare("INSERT INTO brain_scores (user_id, game, day, score) VALUES (?, 'reaction', ?, ?)").run(req.user.id, day(), shown);
  const reward = shown < 220 ? 800 : shown < 300 ? 400 : shown < 450 ? 150 : 0;
  if (reward) addCredit(req.user.id, reward, 'reaction race');
  addPassXp(req.user.id, 2);
  res.json({ ms: shown, reward, mikCredit: getCredit(req.user.id) });
});

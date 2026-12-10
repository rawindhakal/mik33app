// Live room polls: "/poll Question | A | B" then "!vote 2". Results post automatically after 60s.
import { botSay, botWhisper } from './bot.js';

const polls = new Map(); // roomId -> { question, options, votes: Map<userId, index>, timer }
const DURATION_MS = 60000;

function results(poll) {
  const counts = poll.options.map(() => 0);
  for (const i of poll.votes.values()) counts[i]++;
  const total = poll.votes.size || 1;
  return poll.options.map((o, i) => {
    const pct = Math.round((counts[i] / total) * 100);
    return `${i + 1}. ${o}  ${'▰'.repeat(Math.round(pct / 10))}${'▱'.repeat(10 - Math.round(pct / 10))} ${pct}% (${counts[i]})`;
  }).join('\n');
}

export function handlePollCommand({ roomId, user, text }) {
  const raw = String(text).trim();
  const cmd = raw.split(/\s+/)[0].toLowerCase();
  if (cmd !== '/poll' && cmd !== '!vote') return false;
  const poll = polls.get(roomId);
  if (cmd === '!vote') {
    const n = Number(raw.split(/\s+/)[1]);
    if (!poll) botWhisper(roomId, user.id, '📊 No poll is running. Start one: /poll Question | Option A | Option B');
    else if (!Number.isInteger(n) || n < 1 || n > poll.options.length) botWhisper(roomId, user.id, `📊 Vote with !vote 1-${poll.options.length}`);
    else {
      poll.votes.set(user.id, n - 1);
      botWhisper(roomId, user.id, `📊 Your vote: ${poll.options[n - 1]}`);
    }
    return true;
  }
  const [question, ...options] = raw.slice(5).split('|').map((s) => s.trim().slice(0, 80)).filter(Boolean);
  if (poll) botWhisper(roomId, user.id, '📊 A poll is already running in this room.');
  else if (!question || options.length < 2 || options.length > 6) botWhisper(roomId, user.id, '📊 Usage: /poll Question | Option A | Option B (2-6 options)');
  else {
    const next = { question, options, votes: new Map() };
    next.timer = setTimeout(() => {
      polls.delete(roomId);
      botSay(roomId, `📊 Poll closed: ${next.question}\n${results(next)}`);
    }, DURATION_MS);
    next.timer.unref?.();
    polls.set(roomId, next);
    botSay(roomId, `📊 @${user.username} asks: ${question}\n${options.map((o, i) => `${i + 1}. ${o}`).join('\n')}\nVote with !vote <number> · closes in 60s`);
  }
  return true;
}

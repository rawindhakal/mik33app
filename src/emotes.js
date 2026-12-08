// mig33-style emote/action commands. Typing "/cmd" posts a third-person action
// in the room; "/cmd [username]" targets someone. Actions are attributed to the
// actor and rendered as italic action lines (no "username:" prefix).
import { db } from './db.js';
import { io, roomParticipants } from './realtime.js';
import { hydrateMessage } from './routes/messages.routes.js';

// {a} = actor display name, {t} = target display name.
// s = solo form, t = targeted form. Missing s => target-only, missing t => solo-only.
const EMOTES = {
  agree:     { s: `{a} agrees`, t: `{a} agrees with {t}` },
  apologize: { s: `{a} apologizes`, t: `{a} apologizes to {t}` },
  argh:      { s: `{a} screams loudly in frustration`, t: `{a} is frustrated with {t}. ARGHHH!` },
  bark:      { s: `{a} barks playfully. Ruff ruff`, t: `{a} barks playfully at {t}` },
  bearhug:   { s: `{a} is getting ready to bearhug.`, t: `{a} gives {t} a great, big, bone-crushing bearhug!` },
  beg:       { s: `{a} begs like a dog`, t: `{a} begs at {t}'s feet` },
  beer:      { s: `{a} yells "I AM THIRSTYYYYY!"`, t: `{a} looks at {t}, pointing to the door, suggesting that it is pub time` },
  blink:     { s: `{a} blinks eyes in disbelief!`, t: `{a} blinks at {t} in disbelief!` },
  blowk:     { s: `{a} blows a kiss`, t: `{a} blows a kiss to {t}` },
  blush:     { s: `{a} blushes a lovely shade of red`, t: `{a} turns away from {t} and blushes` },
  boo:       { t: `{a} runs up behind {t} and screams 'BOOO!'` },
  bored:     { s: `{a} is extremely bored`, t: `{a} is bored by {t}` },
  bow:       { s: `{a} bows gracefully`, t: `{a} bows down before {t}` },
  brb:       { s: `{a} will be right back`, t: `{a} tells {t} to wait a little while` },
  burp:      { s: `{a} burps rudely`, t: `Burpppppp! How rude {t}` },
  caff:      { s: `{a} bounces off the walls, buzzing on caffeine` },
  cheer:     { s: `{a} cheers`, t: `{a} enthusiastically cheers for {t}` },
  chicken:   { s: `{a} lets out a 'be-GAWK!' as though {a} were a chicken getting its tail feather plucked`, t: `{a} stares at {t}, then suddenly lets loose with a loud and piercing 'be-GAWK!'` },
  chuckle:   { s: `{a} chuckles politely`, t: `{a} chuckles at {t}` },
  cmon:      { t: `{a} tells {t} to get a move on. 'Cmon'` },
  comfort:   { t: `{a} comforts {t}` },
  confuse:   { s: `{a} is totally confused`, t: `{a} is confused with {t}. What are you on about?` },
  congrat:   { t: `{a} congratulates {t}` },
  cringe:    { s: `{a} cringes in terror`, t: `{a} cringes away from {t}, terrified` },
  cry:       { s: `{a} is crying`, t: `{a} cries on {t}'s shoulder` },
  doh:       { s: `{a} blinks, then slaps forehead and screams 'DOH'` },
  drool:     { s: `{a} starts drooling all over the place`, t: `{a} drools all over {t}. Yuckz` },
  drunk:     { s: `{a} calls out "I'm SOOOOOOOOO drunk!"` },
  duck:      { s: `{a} ducks out of the way`, t: `{a} ducks down to hide from {t}` },
  eek:       { s: `{a} leaps onto a table and screams 'Eeeek!'` },
  eh:        { s: `{a} is totally clueless. Eh?`, t: `{a} looks at {t} VERY confused` },
  embrace:   { s: `{a} gives everyone a warm and loving embrace`, t: `{a} gives {t} a warm and loving embrace` },
  faint:     { s: `{a} faints`, t: `{a} faints on {t}` },
  fart:      { s: `{a} lets off a real rip-roarer. Eeww`, t: `{a} lets off a stinking fart next to {t}. Eeww` },
  firebreath:{ s: `{a} performs a fire-breathing act!`, t: `{a} performs a fire-breathing act for {t}` },
  flirt:     { s: `{a} flirts with the room`, t: `{a} flirts with {t}` },
  french:    { t: `{a} gives {t} a deep and passionate kiss … it seems to take forever …` },
  frown:     { s: `{a} frowns in disgust`, t: `{a} frowns at {t}` },
  gasp:      { s: `{a} gasps in astonishment!`, t: `{a} gasps at {t}` },
  gee:       { s: `{a} can't believe it. GEEEEEEEE.`, t: `{a} can't believe what {t} just did. GEEEEEEE.` },
  giggle:    { s: `{a} giggles in a fit of uncontrollable mirth`, t: `{a} giggles maniacally at {t}'s manners` },
  glare:     { t: `{a} fixes {t} with an icy glare!` },
  gn:        { s: `{a} waves and takes off for dream land`, t: `{a} waves at {t}, "Good night!"` },
  greet:     { s: `{a} says "Hello all"`, t: `{a} bids {t} welcome` },
  grin:      { s: `{a} grins evilly`, t: `{a} grins at {t} with lust in eyes!` },
  groan:     { s: `{a} groans loudly`, t: `{a} groans loudly and looks at {t}` },
  happy:     { s: `{a} can't resist smiling happily` },
  hfive:     { s: `{a} gives everyone a high five. Yeah!`, t: `{a} gives {t} a powerful high five. Yeaahh!` },
  hiccup:    { s: `{a} hiccups` },
  hmm:       { s: `{a} hums and umms in deep thought` },
  hold:      { t: `{a} holds {t} lovingly` },
  honor:     { s: `{a} is extremely honored` },
  howl:      { s: `{a} lets loose a blood curdling howl at the moon. Hoooowwwll!` },
  hug:       { s: `{a} gives everyone a big hug`, t: `{a} gives {t} a big hug` },
  hum:       { s: `{a} begins to hum. Dum dee doo..` },
  joy:       { s: `Tears of joy form in {a}'s eyes. Oh, how happy!` },
  kiss:      { s: `{a} puckers up, but who are you kissing exactly?`, t: `{a} kisses {t}` },
  lag:       { s: `{a} is seriously lagging. Lagmonster strikes again!` },
  laugh:     { s: `{a} laughs out loud`, t: `{a} laughs at {t}` },
  listen:    { s: `{a} sits down and listens to the murmur around the room`, t: `{a} looks at {t}, listening intently` },
  loser:     { s: `{a} admits, 'I'm a loser!'`, t: `{a} points at {t} and yells 'Loser!'` },
  love:      { s: `{a} seems to shine of internal peace, love, and happiness`, t: `{a} whispers to {t} sweet words of love` },
  martian:   { s: `{a} pulls out a ray gun and yells "Take me to your leader!"`, t: `{a} pulls out a gun, points at {t}, and yells "Take me to your leader!"` },
  miss:      { s: `{a} missed you all sooooooo much!`, t: `{a} is very happy to see {t} again` },
  mmm:       { s: `{a} drools. Mmmmm….` },

  // Additional commands
  wave:    { s: `{a} waves`, t: `{a} waves at {t}` },
  mumble:  { s: `{a} mumbles something incoherent`, t: `{a} mumbles something to {t}` },
  scream:  { s: `{a} screams at the top of their lungs!`, t: `{a} screams at {t}!` },
  smile:   { s: `{a} smiles`, t: `{a} smiles at {t}` },
  nod:     { s: `{a} nods`, t: `{a} nods at {t}` },
  pinch:   { t: `{a} pinches {t}` },
  poke:    { t: `{a} pokes {t}` },
  ponder:  { s: `{a} ponders deeply` },
  purr:    { s: `{a} purrs`, t: `{a} purrs at {t}` },
  rose:    { t: `{a} hands {t} a beautiful rose 🌹` },
  ruffle:  { t: `{a} ruffles {t}'s hair` },
  salute:  { s: `{a} salutes`, t: `{a} salutes {t}` },
  seduce:  { s: `{a} tries to seduce the room`, t: `{a} seduces {t}` },
  shiver:  { s: `{a} shivers` },
  shmoo:   { s: `{a} shmoos around` },
  shrug:   { s: `{a} shrugs`, t: `{a} shrugs at {t}` },
  shy:     { s: `{a} feels shy` },
  sigh:    { s: `{a} sighs`, t: `{a} sighs at {t}` },
  slap:    { t: `{a} slaps {t} around a bit` },
  smirk:   { s: `{a} smirks`, t: `{a} smirks at {t}` },
  sneeze:  { s: `{a} sneezes. Achoo!` },
  snore:   { s: `{a} snores loudly. Zzzzz` },
  snuggle: { t: `{a} snuggles up to {t}` },
  spit:    { s: `{a} spits`, t: `{a} spits at {t}` },
  spock:   { s: `{a} raises an eyebrow, Spock-style. Live long and prosper` },
  squirt:  { s: `{a} squirts water everywhere`, t: `{a} squirts water at {t}` },
  stare:   { s: `{a} stares blankly`, t: `{a} stares at {t}` },
  strut:   { s: `{a} struts around` },
  tag:     { t: `{a} tags {t}. You're it!` },
  tantrum: { s: `{a} throws a tantrum` },
  thank:   { s: `{a} says thank you`, t: `{a} thanks {t}` },
  whistle: { s: `{a} whistles`, t: `{a} whistles at {t}` },
  whop:    { s: `{a} whops`, t: `{a} whops {t}` },
  wink:    { s: `{a} winks`, t: `{a} winks at {t}` },
  worship: { s: `{a} worships`, t: `{a} worships {t}` },
  moo:     { s: `{a} mooooos like a cow` },
  power:   { s: `{a} feels the power!` },
  relax:   { s: `{a} relaxes` },
  sick:    { s: `{a} feels sick` },
  sorry:   { s: `{a} is sorry`, t: `{a} apologizes to {t}` },
  warcry:  { s: `{a} lets out a fearsome war cry!` },
  phew:    { s: `{a} wipes their brow. Phew!` },
  wohoo:   { s: `{a} yells WOHOOO!` },
  tpyo:    { s: `{a} maeks a tpyo` },
  mxit:    { s: `{a} is on mxit` },

  // Olympic Games 2008
  beibei:    { s: `{a} cuddles Beibei the Fish mascot` },
  challenge: { s: `{a} challenges everyone!`, t: `{a} challenges {t}!` },
  champion:  { s: `{a} is the champion!` },
  cheers:    { s: `{a} raises a glass. Cheers!`, t: `{a} toasts {t}. Cheers!` },
  frenzy:    { s: `{a} goes into a frenzy!` },
  go:        { s: `{a} shouts GO GO GO!`, t: `{a} cheers {t} on. GO GO GO!` },
  gold:      { s: `{a} wins the gold medal! 🥇` },
  huanhuan:  { s: `{a} hugs Huanhuan the Olympic Flame mascot` },
  jingjing:  { s: `{a} plays with Jingjing the Panda mascot` },
  lose:      { s: `{a} loses…`, t: `{a} beats {t}!` },
  luck:      { s: `{a} wishes everyone good luck`, t: `{a} wishes {t} good luck` },
  medal:     { s: `{a} proudly wears a medal 🏅` },
  nini:      { s: `{a} flies with Nini the Swallow mascot` },
  proud:     { s: `{a} feels proud`, t: `{a} is proud of {t}` },
  record:    { s: `{a} breaks a world record!` },
  taunt:     { s: `{a} taunts everyone`, t: `{a} taunts {t}` },
  torch:     { s: `{a} carries the Olympic torch 🔥` },
  welcome:   { s: `{a} welcomes everyone`, t: `{a} welcomes {t}` },
  win:       { s: `{a} wins!`, t: `{a} beats {t}!` },
  winner:    { s: `{a} is the winner! 🏆` },
  yingying:  { s: `{a} bounces with Yingying the Tibetan Antelope mascot` },

  // Football
  freekick: { s: `{a} takes a free kick` },
  goal:     { s: `{a} scores a GOAL! ⚽` },
  handball: { s: `{a} is caught for a handball!` },
  kick:     { s: `{a} kicks the ball`, t: `{a} kicks the ball to {t}` },
  offside:  { s: `{a} is caught offside!` },
  penalty:  { s: `{a} steps up for a penalty kick` },
  red:      { s: `{a} is shown a red card! 🟥`, t: `{a} shows {t} a red card! 🟥` },
  yellow:   { s: `{a} is shown a yellow card! 🟨`, t: `{a} shows {t} a yellow card! 🟨` },
};

const FORTUNES = [
  'Good things come to those who wait.',
  'A pleasant surprise is waiting for you.',
  'Your hard work is about to pay off.',
  'Adventure awaits around the corner.',
  'A friend will reach out to you soon.',
  'Fortune favors the bold today.',
];
const EIGHTBALL = [
  'It is certain', 'Without a doubt', 'Yes, definitely', 'Most likely', 'Outlook good',
  'Signs point to yes', 'Reply hazy, try again', 'Ask again later', 'Cannot predict now',
  "Don't count on it", 'My reply is no', 'Very doubtful', 'Outlook not so good',
];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Resolve a typed token to a real user's display name if possible.
function resolveName(raw) {
  const clean = String(raw || '').replace(/^@/, '').trim();
  if (!clean) return clean;
  const u = db.prepare('SELECT display_name, username FROM users WHERE username = ? OR display_name = ?').get(clean, clean);
  return u ? (u.username) : clean;
}

// Insert an action message attributed to the actor, broadcast it.
function post(roomId, user, content) {
  const info = db
    .prepare('INSERT INTO messages (room_id, user_id, content, is_action) VALUES (?, ?, ?, 1)')
    .run(roomId, user.id, content.slice(0, 500));
  io?.to(`room:${roomId}`).emit('message:new', hydrateMessage(info.lastInsertRowid));
  return true;
}

// Returns true if the text was handled as an emote/special command.
export function handleEmote({ roomId, user, text }) {
  const parts = String(text).trim().split(/\s+/);
  const cmd = parts[0].slice(1).toLowerCase(); // drop leading '/'
  const rest = parts.slice(1);
  const actor = user.username;

  // --- Functional specials ---
  if (cmd === 'me') return rest.length ? post(roomId, user, `${actor} ${rest.join(' ')}`) : false;
  if (cmd === 'roll') {
    let max = 6;
    if (rest[0] && /^\d+$/.test(rest[0])) max = Math.min(1000, Math.max(2, Number(rest[0])));
    return post(roomId, user, `${actor} rolls a ${max}-sided die and gets ${Math.floor(Math.random() * max) + 1}! 🎲`);
  }
  if (cmd === '8ball') {
    const q = rest.join(' ');
    return post(roomId, user, `${actor} asks the magic 8-ball${q ? ` "${q}"` : ''} … 🎱 ${pick(EIGHTBALL)}`);
  }
  if (cmd === 'fortune') return post(roomId, user, `${actor} cracks open a fortune cookie: "${pick(FORTUNES)}"`);
  if (cmd === 'findmymatch') {
    const ids = roomParticipants(roomId).filter((id) => id !== user.id);
    let match;
    if (ids.length) {
      const m = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(pick(ids));
      match = m ? (m.username) : 'a mysterious stranger';
    } else {
      match = pick(['a mysterious stranger', 'nobody… forever alone 😢', 'their own reflection']);
    }
    return post(roomId, user, `${actor}'s perfect match is… ${match} 💘`);
  }
  if (cmd === 'getmyluck') return post(roomId, user, `${actor}'s luck today: ${Math.floor(Math.random() * 100) + 1}% 🍀`);
  if (cmd === 'whackit') return post(roomId, user, `${actor} whacks the mole! 🔨 ${pick(['Whack!', 'Missed!', 'BONK!', 'Got it!'])}`);
  if (cmd === 'gift') {
    if (!rest.length) return post(roomId, user, `${actor} hands out gifts to everyone 🎁`);
    if (rest.length === 1) return post(roomId, user, `${actor} gives a ${rest[0]} 🎁`);
    const target = resolveName(rest[rest.length - 1]);
    const giftName = rest.slice(0, -1).join(' ');
    return post(roomId, user, `${actor} gives a ${giftName} to ${target} 🎁`);
  }
  if (cmd === 'flames') {
    const raw = rest.join(' ').trim();
    if (!raw) return post(roomId, user, `${actor}, usage: /flames <username>`);
    const r = pick(['Friends', 'Lovers', 'Affection', 'Marriage', 'Enemies', 'Siblings']);
    return post(roomId, user, `${actor} 💘 ${resolveName(raw)} = ${r}! (FLAMES)`);
  }

  // --- Registry emotes ---
  const e = EMOTES[cmd];
  if (!e) return false;
  const targetRaw = rest.join(' ').trim();
  let out;
  if (targetRaw && e.t) out = e.t.replaceAll('{a}', actor).replaceAll('{t}', resolveName(targetRaw));
  else if (e.s) out = e.s.replaceAll('{a}', actor);
  else if (e.t) out = e.t.replaceAll('{a}', actor).replaceAll('{t}', 'everyone');
  else return false;
  return post(roomId, user, out);
}

// Exposed so the UI can show a /commands help list.
export const EMOTE_NAMES = [
  ...Object.keys(EMOTES),
  'me', 'roll', '8ball', 'fortune', 'gift', 'flames', 'findmymatch', 'getmyluck', 'whackit',
];

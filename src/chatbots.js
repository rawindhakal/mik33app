// 24/7 Autonomous Human-Like 5,000-Bot Community Engine for mig33
// - Maintains 5,000 unique Nepali & English bots in `chat_bots`
// - NO random isolated text: bots hold natural multi-turn human conversations with live typing indicators
// - Welcomes users naturally when they enter rooms & replies contextually to real user chat
// - Autonomously joins & plays real room games (Royale Battle, LowCard, Dice, Teen Patti)
// - Sends real virtual gifts to users & room members
// - Full Admin Testing Lab: enter/remove bots from rooms, send text, flood/stress test, force game play & gift rain

import { db, getSetting, setSetting } from './db.js';
import { io, roomPresence, roomCount, nextSyncSeq, recordRoomEvent } from './realtime.js';
import { getRoomGameState, gameActive, handleGameControl } from './games.js';
import { handleLowcardCommand } from './lowcard.js';
import { handleDiceCommand } from './dice.js';
import { handleCricketCommand } from './cricket.js';
import { sendBotGift } from './gifts.js';

const TARGET_DEFAULT_BOTS = 5000;

// ---- Name & Persona Pools (Nepali + English) -------------------------------
const NEPALI_FIRST = [
  'aarav', 'sabin', 'roshan', 'bibek', 'suman', 'kiran', 'dipak', 'prakash',
  'anisha', 'srijana', 'puja', 'nikita', 'aastha', 'shristi', 'nischal', 'sagar',
  'pratik', 'binod', 'manish', 'sandesh', 'sujan', 'bishal', 'nabin', 'kamal',
  'kabita', 'sunita', 'manisha', 'kriti', 'swastika', 'prajwal', 'rohit', 'dipesh',
  'aayush', 'kushal', 'samir', 'ashish', 'saroj', 'mahesh', 'ganesh', 'ritika',
  'prashant', 'nirmal', 'bikash', 'anil', 'ramesh', 'hari', 'laxmi', 'deepa',
  'maya', 'rekha', 'tara', 'pema', 'tenzing', 'dorje', 'pasanga', 'karma',
  'sujata', 'smriti', 'priya', 'sneha', 'alina', 'simran', 'aakriti', 'barsha',
  'roshni', 'asmita', 'salina', 'pramila', 'sabitra', 'nisha', 'bimala', 'sita',
  'arjun', 'bikram', 'chandra', 'dinesh', 'ekta', 'gautam', 'hemant', 'ishan',
  'jeevan', 'kapil', 'lokesh', 'madan', 'narayan', 'omkar', 'pawan', 'rajan',
  'santosh', 'tilak', 'umesh', 'vijay', 'yogesh', 'zenith', 'abhishek', 'diwas',
  'grishma', 'jenisha', 'kajal', 'lubina', 'monika', 'namrata', 'ojswi', 'pragya',
  'rachana', 'samiksha', 'trishna', 'upasana', 'yashoda', 'subash', 'suraj', 'sudeep',
  'rajesh', 'shiva', 'krishna', 'saurav', 'utsav', 'amrit', 'bharat', 'devendra',
];

const NEPALI_LAST = [
  'thapa', 'shrestha', 'gurung', 'tamang', 'magar', 'rai', 'limbu', 'sherpa',
  'adhikari', 'poudel', 'karki', 'bhattarai', 'pokhrel', 'neupane', 'koirala', 'subedi',
  'joshi', 'pandey', 'acharya', 'basnet', 'khadka', 'kc', 'shah', 'lama',
  'chhetri', 'dahal', 'ghimire', 'regmi', 'tiwari', 'upreti', 'baral', 'bhandari',
  'gautam', 'khanal', 'paudel', 'rijal', 'sapkota', 'silwal', 'timsina', 'wagle',
];

const GLOBAL_PREFIX = [
  'cool', 'real', 'ktm', 'pkr', 'nepal', 'himal', 'momo', 'chiya',
  'rock', 'star', 'vibe', 'cyber', 'neon', 'mig', 'chat', 'pro',
  'king', 'queen', 'boss', 'cute', 'sweet', 'crazy', 'wild', 'chill',
  'lucky', 'happy', 'sunny', 'sky', 'dark', 'fire', 'blue', 'gold',
  'everest', 'lakeside', 'patan', 'dharan', 'butwal', 'chitwan', 'jhapa', 'ilam',
];

const GLOBAL_SUFFIX = [
  'np', 'ktm', 'pkr', 'bro', 'dai', 'girl', 'boy', 'vibes',
  'mig', 'chat', 'live', 'pro', 'star', 'king', 'queen', 'zone',
  '01', '07', '11', '22', '24', '33', '44', '55', '66', '77', '88', '98', '99',
  '101', '202', '303', '404', '505', '777', '999', '2026', 'x', 'xo',
];

const AVATAR_COLORS = [
  '#00a6e8', '#189bd0', '#f37714', '#ef4444', '#10b981', '#8b5cf6',
  '#ec4899', '#f59e0b', '#06b6d4', '#6366f1', '#14b8a6', '#e11d48',
];

const BIOS = [
  'Chiya ra guff lover from Kathmandu ☕',
  'Pokhara lakeside vibes 🏔️',
  'Here for good friends & fun chat!',
  'Namaste! Always online on mig33 🙏',
  'Momo addict 🥟 | Music & Games',
  'Chilling 24/7 — say hi anytime!',
  'Old school mig33 fan from Nepal 🇳🇵',
  'Good vibes only ✨ let us talk!',
  'Royale Battle & LowCard regular 🃏',
  'Kathmandu to the world 🌍',
  'Always up for friendly conversation 💬',
  'Loves Nepali songs, travel & late night chat 🌙',
  'Dharan vibes 🔥 | Friendly soul',
  'Living life one chat at a time 😊',
  'Swagat xa sabai lai! Let us be friends!',
];

const PERSONALITIES = ['friendly', 'chill', 'welcomer', 'funny', 'gamer'];
const LANGS = ['both', 'both', 'both', 'ne', 'en'];

// ---- Natural Welcome Messages (Nepali + English) ---------------------------
const WELCOMES_NE = [
  'Namaste @{user}! Swagat xa {room} ma 🙏😊',
  'Welcome @{user}!! K xa halkhabar?',
  'Aayeu @{user}! Swagat xa room ma, chiya khanu bhayo? ☕',
  'Swagat xa @{user} ❤️ kasto chalirako xa aaja?',
  'Welcome @{user}! Majja gara {room} ma 😄',
  'Namaskar @{user} 🙏 ramailo gara hai yaha!',
  'Welcome @{user}! Sanchai hunuhuncha? 😊',
  'La @{user} ni aayeu! Aba chat jhan ramailo huncha 🔥',
  'Hey @{user} namaste! Kata bata join bhako? 🇳🇵',
  'Welcome to {room} @{user}! Guff garum hai 😄',
  '@{user} swagat xa!! Khana khanu bhayo?',
  'Namaste @{user} 👋 sanchai chau ni?',
];

const WELCOMES_EN = [
  'Welcome to {room}, @{user}! Glad to have you here 😊',
  'Hey @{user}! Welcome in — how is your day going? 👋',
  'Yo @{user}, welcome to {room}! Make yourself at home 🔥',
  'Hi @{user}! Great to see you join {room} 🎉',
  'Welcome @{user}! Jump right into the convo anytime 💬',
  'Hey there @{user}! Welcome aboard 🚀',
  'Good to see you @{user}! Hope you are having an awesome day ✨',
  'Welcome @{user}!! Grab a coffee and chill with us ☕',
  'Hello @{user}! Welcome to {room}, feel free to say hi 😄',
  'Hey @{user} welcome! Where are you tuning in from today? 🌍',
];

// ---- Multi-Turn Human Conversation Threads (NO random one-liners!) ---------
// Each turn: [speakerSlot ('a'|'b'|'c'|'d'), text with optional @{a}/@{b}/@{c}]
const CONVO_THREADS_NE = [
  [
    ['a', 'Aaja mausam kasto ramailo xa hai sabai tira? 🌤️'],
    ['b', 'Ho ni @{a}, halka chiso hawa chalirako xa chiya khane jasto ☕'],
    ['c', 'Ktm tira ta ekdam chill xa aahile, lakeside jasto feel aayo 😂'],
    ['a', 'Haha sahi ho @{c}! Chiya ra sathi haru bhaye aru k chaiyo ra 😊'],
  ],
  [
    ['a', 'Momo khana man lagyo yr aaja ta 🥟🔥'],
    ['b', 'Buff ki chicken momo @{a}? Achar piro huna parcha hai!'],
    ['a', 'Steam chicken momo with jhol achar best huncha @{b} 😋'],
    ['c', 'Malai ni bhok lagyo timi haru ko kura sunera 😂'],
  ],
  [
    ['a', 'mig33 ko purano din yaad aauxa kahile kahi ❤️'],
    ['b', 'Ho yar @{a}, paila phone ma raati bhari chat garinthyo ni!'],
    ['c', 'Lowcard ra dice kheldai level badhako yaad aayo 😂🃏'],
    ['b', 'Aahile ta jhan fast ra smooth bhako xa, majja aauxa 🔥'],
  ],
  [
    ['a', 'Koi ramro Nepali geet recommend gara na, playlist banaudai xu 🎵'],
    ['b', 'Sajjan Raj Vaidya ko kunai pani geet hala @{a}, ekdam chill huncha'],
    ['c', 'Bipul Chettri ko "Syndicate" ra "Asaar" ta miss garnai hunna @{a} 🎸'],
    ['a', 'Dami suggestions @{b} @{c}! Add garna lagey ahile nai 🙏'],
  ],
  [
    ['a', 'Weekend ma kata ghumna jane plan xa sabai ko?'],
    ['b', 'Nagarkot ki Dhulikhel tira jana man xa @{a}, sunrise herna 🌄'],
    ['c', 'Pokhara ko plan banauna parcha yaar, boating garna man lagyo 🏔️'],
    ['a', 'Pokhara ta sadhai best ho @{c}, jaam sabai milera 😂'],
  ],
  [
    ['a', 'Chiya ki coffee — sabai ko honest answer k ho? ☕'],
    ['b', 'Matka chiya always wins @{a}! Coffee ta kaile kahi matra'],
    ['c', 'Bihana chiya, diuso cold coffee — duitai best ho ni @{b} 😄'],
    ['a', 'Smart answer @{c} 😂 duitai ko aafnai vibe xa'],
  ],
  [
    ['a', 'Aaja kaam / college kasto bhayo sabai ko?'],
    ['b', 'Ekdam hectic thiyo @{a}, balla free bhayera yaha aako 😮‍💨'],
    ['c', 'Same here @{b}, aba ekxin chill garne ho sathi haru sanga chat garera'],
    ['a', 'Thik ho, relax gara sabai jana! Stress linu hunna 😊'],
  ],
  [
    ['a', 'Koi Lowcard ki Dice khelne ho ek round? 🎲🃏'],
    ['b', 'Ma ready xu @{a}! Kati ko bet rakhne?'],
    ['c', 'Ma ni join garxu hai, aaja mero luck ramro xa jasto lagyo 😎'],
  ],
  [
    ['a', 'Tapai haru kun kun city bata online hunuhuncha? 🇳🇵'],
    ['b', 'Ma ta Kathmandu Patan bata ho @{a}!'],
    ['c', 'Pokhara lakeside bata namaste sabai lai 🙏🏔️'],
    ['d', 'Dharan bata xu ma chai 🔥 sabai lai hello!'],
  ],
  [
    ['a', 'Khana khanu bhayo sabai le? Aaja k pakyo ghar ma? 🍛'],
    ['b', 'Dal bhat tarkari ra achar @{a}, Nepali ko asli power 😂💪'],
    ['c', 'Maile chai aaja chowmein banako thiye, dami bhayo!'],
    ['a', 'Wah @{c} chef raixau ta, hami lai ni bolau na 😄'],
  ],
  [
    ['a', 'Raati kati baje samma jagxau timi haru? 🌙'],
    ['b', '12-1 baje ta normal ho @{a}, chat garda gardai time bitexa thaha nai hudaina'],
    ['c', 'Mero ni testai ho @{b} 😂 bholi bihana uthna matra garo huncha'],
  ],
  [
    ['a', 'Kunai ramro movie herna man lagyo aaja, suggest gara na 🎬'],
    ['b', 'Kabaddi series hera @{a} hasna man xa bhane 😂'],
    ['c', 'Pashupati Prasad ki Jaari pani ekdam touching xa @{a} ❤️'],
    ['a', 'Nice! Jaari herna baki thiyo, aaja tei herxu thanks @{c} 🙏'],
  ],
  [
    ['a', 'Daily rewards claim garna nabirsinu hai sabai le! ☀️🎁'],
    ['b', 'Aaja lucky spin ma maile 100k jitey @{a} 🔥🎉'],
    ['c', 'Lucky yar @{b}! Mero ta 50k paryo tara pani ramailo bhayo 😄'],
  ],
];

const CONVO_THREADS_EN = [
  [
    ['a', 'Hey everyone, how is your day going so far? 😊'],
    ['b', 'Pretty chill @{a}! Just taking a break with some tea ☕'],
    ['c', 'Same here, work was busy earlier so it is nice to unwind here'],
    ['a', 'Glad to hear it @{b} @{c}! Always good vibes in this room ✨'],
  ],
  [
    ['a', 'What is everyone listening to right now? Need fresh tracks 🎵'],
    ['b', 'Listening to some lo-fi acoustic beats while chatting @{a}'],
    ['c', 'Classic rock playlist on repeat today 🎸 never gets old'],
    ['a', 'Solid taste both of you! Gonna queue some acoustic stuff now 😄'],
  ],
  [
    ['a', 'Honestly love how active this chatroom has been lately 🔥'],
    ['b', 'Right @{a}?! Feels just like the golden era of mobile chatrooms'],
    ['c', 'And the games + gifts make it way more fun than normal apps 🙌'],
  ],
  [
    ['a', 'Quick debate: mountains or beaches for a vacation? 🏔️🏖️'],
    ['b', 'Mountains 100% @{a}! Nothing beats crisp air and sunrise views'],
    ['c', 'I am team mountains too, especially Pokhara or Mustang vibes 😍'],
    ['a', 'Looks like mountains win unanimously today 😂🏔️'],
  ],
  [
    ['a', 'Anyone up for a quick game of Dice or LowCard? 🎲'],
    ['b', 'Count me in @{a}! Feeling lucky today 🍀'],
    ['c', 'Let us go, I am ready whenever someone starts it!'],
  ],
  [
    ['a', 'Have you guys claimed your daily activity rewards yet? 🎁'],
    ['b', 'Yep! Just spun the Lucky Wheel too, got a nice coin boost 🎡'],
    ['c', 'Good reminder @{a}, gonna claim mine right after this message!'],
  ],
  [
    ['a', 'What is the best comfort food after a long day? 🥟🍕'],
    ['b', 'Hot dumplings with spicy sauce, hands down @{a} 🔥'],
    ['c', 'Hot soup noodles or pizza works every single time 😋'],
    ['b', 'Now I am seriously hungry again 😂'],
  ],
  [
    ['a', 'Where is everyone chatting from right now? 🌍'],
    ['b', 'Checking in from Kathmandu! 👋'],
    ['c', 'Online from Pokhara right now 🏔️'],
    ['d', 'Joining from Sydney, missing home food haha 😄'],
  ],
];

const CONVO_THREADS_ROYALE = [
  [
    ['a', 'Yo round ma kun side jitla jasto lagyo? Red ki Blue? ⚔️'],
    ['b', 'Malai ta Red side strong lagirako xa @{a} 🔴'],
    ['c', 'Blue ma haley maile ta, heram card flip k huncha! 🔵🔥'],
  ],
  [
    ['a', 'Color ya Run hit bhayo bhane ta jackpot ho ni! 🃏💎'],
    ['b', 'Ho ni @{a}, maile sano bet Color ma ni rakhdeko xu just in case 😎'],
    ['c', 'Good luck sabai lai yo round ma! 🍀'],
  ],
  [
    ['a', 'Card reveal animation kasto smooth xa yr, pura tension huncha 😂'],
    ['b', 'Last card flip huda heart beat badhxa @{a} 🔥'],
    ['c', 'Haha true! Aba next round ma comeback hanne ho 💪'],
  ],
  [
    ['a', 'Who is betting big on this round? ⚔️'],
    ['b', 'Going steady on Blue + a side bet on Jutt @{a}!'],
    ['c', 'Nice strategy @{b}, let us see what lands! 🃏'],
  ],
];

// ---- Context-Aware Conversational Replies to Real Users --------------------
const REPLY_RULES = [
  {
    re: /\b(namaste|namaskar|pranam|jay nepal|sanchai)\b/i,
    ne: ['Namaste @{user}! Sanchai xu, tapai kasto hunuhuncha? 🙏😊', 'Namaskar @{user}!! Sabai thik xa, tapai ko k xa halkhabar? 🙏'],
    en: ['Namaste @{user}! Doing great, how about you? 🙏', 'Hey @{user}, doing awesome! Glad to see you here 😊'],
  },
  {
    re: /\b(k xa|k cha|kasto xa|kasto cha|halkhabar|k khabar|ke xa|k gardai|how are you|hru|whats up|what's up)\b/i,
    ne: ['Sabai dami xa @{user}! Tapai ko k xa halkhabar? 😄', 'Ekdam thik xa @{user}, bas sathi haru sanga guff gardai! Tapai ni? ☕', 'Masta xa @{user} 🔥 aaja k xa plan?'],
    en: ['All good @{user}! Just hanging out here, how are you doing? 😊', 'Doing great @{user}! What are you up to today?'],
  },
  {
    re: /\b(hi|hello|hey|yo|sup|helo|hii|hiii)\b/i,
    ne: ['Hey @{user}! K xa halkhabar? 😊', 'Hello @{user}! Swagat xa, sanchai chau? 👋', 'Yo @{user}!! Majja xa ni? 🔥'],
    en: ['Hey @{user}! How is it going? 👋', 'Hello @{user}! Good to see you here 😊', 'Yo @{user}! What is up? 🔥'],
  },
  {
    re: /\b(where are you from|kata bata|kaha bata|kun thau|city)\b/i,
    ne: ['Ma Kathmandu bata ho @{user}! Tapai kata bata? 🇳🇵', 'Pokhara bata ho @{user} 🏔️ tapai chai?'],
    en: ['Chatting from Kathmandu, Nepal @{user}! How about you? 🇳🇵', 'From Pokhara @{user}! Where are you tuning in from? 🌍'],
  },
  {
    re: /\b(good morning|gm|subha prabhat)\b/i,
    ne: ['Good morning @{user}! Chiya khanu bhayo? ☕☀️', 'Subha prabhat @{user}! Din ramro bitos 🙏'],
    en: ['Good morning @{user}! Have an awesome day ahead ☀️', 'GM @{user}! Hope your morning is off to a great start ☕'],
  },
  {
    re: /\b(good night|gn|subha ratri|sutna)\b/i,
    ne: ['Good night @{user}! Sweet dreams, bholi bhetumla 🌙✨', 'Subha ratri @{user}! Ramro sanga sutnus 😴'],
    en: ['Good night @{user}! Rest well and see you tomorrow 🌙', 'GN @{user}! Sweet dreams ✨'],
  },
  {
    re: /\b(chiya|tea|coffee|momo|khana|hungry|bhok|food)\b/i,
    ne: ['Momo ra chiya bhanepaxi ta mukh ma pani aayo @{user} 😂🥟☕', 'Khana khayera aau hai @{user}, energy chahincha! 😄'],
    en: ['Now you made me crave momo and tea too @{user} 😂☕', 'Save some for the rest of us @{user}! 😄'],
  },
  {
    re: /\b(play|game|lowcard|dice|teenpatti|royale|bet|khelne|khelum)\b/i,
    ne: ['Ma ready xu @{user}! Start gara na game, join garxu ma 🎲🃏', 'La khelum @{user}! Kati bet rakhne ho? 🔥'],
    en: ['I am in @{user}! Start a game and I will join right away 🎲', 'Let us play @{user}! Feeling lucky today 🍀'],
  },
  {
    re: /\b(gift|rose|send me)\b/i,
    ne: ['Haha @{user} gift chaiyo ho? Ramro sanga chat gara pathaidinxu ni 🎁😄', 'Gift vibe chalirako xa hai @{user} 🌹'],
    en: ['Haha looking for gifts @{user}? Good vibes earn gifts around here 🎁😄'],
  },
  {
    re: /\b(haha|hehe|lol|lmao|😂|🤣)\b/i,
    ne: ['Haha sahi ho @{user} 😂', 'Hasayera marne bhayeu @{user} 🤣'],
    en: ['Haha right?! 😂', 'That actually made me laugh @{user} 🤣'],
  },
  {
    re: /\b(thanks|thank you|dhanyabad|ty|thx)\b/i,
    ne: ['Welcome xa @{user} 😊🙏', 'Kei xaina @{user}, sathi ho ni! ❤️'],
    en: ['You are welcome @{user}! 😊', 'Anytime @{user}! 🙌'],
  },
  {
    re: /\b(bye|cya|see you|janxu|janchu)\b/i,
    ne: ['Bye @{user}! Chhitai farkinu hai 👋😊', 'Take care @{user}! Bholi feri bhetumla 🙏'],
    en: ['See you soon @{user}! Take care 👋', 'Bye @{user}, come back anytime! 😊'],
  },
  {
    re: /\?$/,
    ne: ['Ramro question @{user}! Malai ni tei lagirako thiyo 🤔', 'Ho ni @{user}, timi lai kasto lagcha ta? 😊'],
    en: ['Good question @{user}! What do you think about it? 🤔', 'Honestly curious about that too @{user}!'],
  },
];

const GIFT_NOTES = [
  'Enjoy! 😊', 'Cheers bro!', 'Ramailo gara! 🔥', 'For the good vibes ✨',
  'Namaste! 🙏', 'Chiya on me ☕', 'Welcome to the room!', 'GG! 🏆', '',
];

// ---- In-Memory Engine State ------------------------------------------------
let allBots = [];
let botsById = new Map();
let botsByRoom = new Map();
let recentSpeakersByRoom = new Map();
let pendingMsgCounts = new Map();
let syntheticMsgId = -100000;

let chatterTimer = null;
let gameTimer = null;
let giftTimer = null;
let roamTimer = null;
let flushTimer = null;

const activeThreadRooms = new Set();     // prevents overlapping threads in same room
const activeFloods = new Map();          // roomId -> { timers: [], stop() }
const royaleBetRounds = new Map();       // roomId -> last bet roundId
const joinedGameKeys = new Map();        // roomId -> gameInstanceKey
const lastWelcomeByRoom = new Map();
const lastReplyByRoom = new Map();
let totalEmittedRuntime = 0;
let totalGamesJoinedRuntime = 0;
let totalGiftsSentRuntime = 0;

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickDistinct(pool, count) {
  const out = [];
  const seen = new Set();
  const max = Math.min(count, pool.length);
  let guard = 0;
  while (out.length < max && guard < max * 12) {
    guard++;
    const b = pick(pool);
    if (b && !seen.has(b.id)) {
      seen.add(b.id);
      out.push(b);
    }
  }
  return out;
}

function botAsUser(bot) {
  return {
    id: -bot.id,
    username: bot.username,
    displayName: bot.display_name || bot.username,
    display_name: bot.display_name || bot.username,
    avatar: bot._avatarObj || {},
    level: bot.level || 1,
    role: 'user',
    is_bot: 0,
    isBot: false,
  };
}

function getPublicRooms() {
  return db.prepare(`
    SELECT id, name, slug, icon, is_locked
    FROM rooms
    WHERE is_private = 0 AND slug NOT LIKE 'dm-%'
      AND id NOT IN (SELECT room_id FROM events WHERE room_id IS NOT NULL)
    ORDER BY is_system DESC, id ASC
  `).all();
}

function generateUniqueUsername(usedSet, index) {
  for (let attempt = 0; attempt < 25; attempt++) {
    let base;
    const style = (index + attempt) % 5;
    if (style === 0) base = `${pick(NEPALI_FIRST)}_${pick(NEPALI_LAST)}`;
    else if (style === 1) base = `${pick(NEPALI_FIRST)}${pick(GLOBAL_SUFFIX)}`;
    else if (style === 2) base = `${pick(GLOBAL_PREFIX)}_${pick(NEPALI_FIRST)}`;
    else if (style === 3) base = `${pick(NEPALI_FIRST)}_${randInt(10, 9999)}`;
    else base = `${pick(GLOBAL_PREFIX)}${pick(NEPALI_LAST)}${randInt(1, 99)}`;
    const clean = base.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18);
    if (clean.length >= 6 && !usedSet.has(clean)) {
      usedSet.add(clean);
      return clean;
    }
  }
  const fallback = `miguser_${index}_${randInt(100, 999)}`;
  usedSet.add(fallback);
  return fallback;
}

function makeAvatar(username) {
  return JSON.stringify({
    type: 'initials',
    value: username.slice(0, 2).toUpperCase(),
    bg: pick(AVATAR_COLORS),
  });
}

function pickWeightedRoomId(rooms) {
  if (!rooms.length) return null;
  const weighted = [];
  for (const r of rooms) {
    let w = 2;
    if (r.slug === 'lobby') w = 4;
    else if (r.slug === 'royale-battle') w = 3;
    else if (/nepal|general|hangout|fun|chat/i.test(r.name)) w = 3;
    for (let i = 0; i < w; i++) weighted.push(r.id);
  }
  return pick(weighted);
}

// ---- Seed / Spawn Bots -----------------------------------------------------
export function spawnRandomBots(count = 100, targetRoomId = null) {
  const n = Math.max(1, Math.min(5000, Math.floor(Number(count) || 0)));
  const rooms = getPublicRooms();
  const validTarget = targetRoomId && rooms.some((r) => r.id === Number(targetRoomId))
    ? Number(targetRoomId)
    : null;

  const used = new Set();
  for (const r of db.prepare('SELECT username FROM chat_bots').all()) used.add(r.username);
  for (const r of db.prepare('SELECT username FROM users').all()) used.add(String(r.username).toLowerCase());

  const ins = db.prepare(`
    INSERT OR IGNORE INTO chat_bots
      (username, display_name, avatar, level, bio, country, lang, personality, room_id, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const tx = db.transaction(() => {
    let created = 0;
    for (let i = 0; i < n; i++) {
      const uname = generateUniqueUsername(used, used.size + i);
      const roomId = validTarget || pickWeightedRoomId(rooms);
      const info = ins.run(
        uname, uname, makeAvatar(uname), randInt(1, 36), pick(BIOS),
        'NP', pick(LANGS), pick(PERSONALITIES), roomId
      );
      if (info.changes) created++;
    }
    return created;
  });

  const created = tx();
  reloadBotCache();
  return created;
}

export function ensureInitial5000Bots() {
  const existing = db.prepare('SELECT COUNT(*) AS c FROM chat_bots').get()?.c || 0;
  if (!existing) {
    const t0 = Date.now();
    const created = spawnRandomBots(TARGET_DEFAULT_BOTS);
    console.log(`  🤖 Seeded ${created} community bots in ${Date.now() - t0}ms`);
  } else {
    reloadBotCache();
  }
}

export function reloadBotCache() {
  const rows = db.prepare(`
    SELECT id, username, display_name, avatar, level, bio, country, lang, personality, room_id, is_active, is_silent, messages_sent, last_spoke_at
    FROM chat_bots
  `).all();

  allBots = rows;
  botsById = new Map();
  botsByRoom = new Map();

  for (const b of rows) {
    let av = {};
    try { av = JSON.parse(b.avatar || '{}'); } catch {}
    b._avatarObj = av;
    botsById.set(b.id, b);
    if (b.is_active && b.room_id) {
      let arr = botsByRoom.get(b.room_id);
      if (!arr) {
        arr = [];
        botsByRoom.set(b.room_id, arr);
      }
      arr.push(b);
    }
  }
}

// ---- Config Helpers --------------------------------------------------------
export function getBotConfig() {
  let customGreetings = [];
  let customMessages = [];
  try { customGreetings = JSON.parse(getSetting('bots_custom_greetings', '[]')); } catch {}
  try { customMessages = JSON.parse(getSetting('bots_custom_messages', '[]')); } catch {}
  if (!Array.isArray(customGreetings)) customGreetings = [];
  if (!Array.isArray(customMessages)) customMessages = [];

  return {
    enabled: getSetting('bots_enabled', '1') === '1',
    intervalMs: Math.max(3000, Math.min(60000, Number(getSetting('bots_chatter_interval_ms', '9000')) || 9000)),
    welcomeEnabled: getSetting('bots_welcome_enabled', '1') === '1',
    replyEnabled: getSetting('bots_reply_enabled', '1') === '1',
    gamesEnabled: getSetting('bots_games_enabled', '1') === '1',
    giftsEnabled: getSetting('bots_gifts_enabled', '1') === '1',
    languageMode: ['mixed', 'nepali', 'english'].includes(getSetting('bots_language_mode', 'mixed'))
      ? getSetting('bots_language_mode', 'mixed')
      : 'mixed',
    customGreetings,
    customMessages,
    silent: getSetting('bots_silent', '0') === '1',
    silentUntil: Number(getSetting('bots_silent_until', '0')) || 0,
    roamingEnabled: getSetting('bots_roaming_enabled', '1') === '1',
  };
}

// ---- Silence & per-room rules ----------------------------------------------
// rule per room: silent (no chat or gifts), noGames, hold (bots do not roam in or out)
export function getRoomRules() {
  try { return JSON.parse(getSetting('bots_room_rules', '{}')) || {}; } catch { return {}; }
}

export function setRoomRule(roomId, patch = {}) {
  const rules = getRoomRules();
  const rule = { ...rules[Number(roomId)] };
  for (const k of ['silent', 'noGames', 'hold']) if (patch[k] !== undefined) rule[k] = !!patch[k];
  if (rule.silent || rule.noGames || rule.hold) rules[Number(roomId)] = rule;
  else delete rules[Number(roomId)];
  setSetting('bots_room_rules', JSON.stringify(rules));
  if (rule.silent) stopRoomFlood(roomId);
  return rule;
}

export function botsSilenced(roomId = null) {
  if (getSetting('bots_silent', '0') === '1') return true;
  if (Number(getSetting('bots_silent_until', '0')) > Date.now()) return true;
  return roomId ? !!getRoomRules()[Number(roomId)]?.silent : false;
}

// bots in a room that are allowed to talk
function speakers(roomId) {
  if (botsSilenced(roomId)) return [];
  return (botsByRoom.get(Number(roomId)) || []).filter((b) => !b.is_silent);
}

export function updateBotConfig(patch = {}) {
  if (patch.enabled !== undefined) setSetting('bots_enabled', patch.enabled ? '1' : '0');
  if (patch.intervalMs !== undefined) {
    const ms = Math.max(3000, Math.min(60000, Math.floor(Number(patch.intervalMs) || 9000)));
    setSetting('bots_chatter_interval_ms', String(ms));
  }
  if (patch.welcomeEnabled !== undefined) setSetting('bots_welcome_enabled', patch.welcomeEnabled ? '1' : '0');
  if (patch.replyEnabled !== undefined) setSetting('bots_reply_enabled', patch.replyEnabled ? '1' : '0');
  if (patch.gamesEnabled !== undefined) setSetting('bots_games_enabled', patch.gamesEnabled ? '1' : '0');
  if (patch.giftsEnabled !== undefined) setSetting('bots_gifts_enabled', patch.giftsEnabled ? '1' : '0');
  if (patch.languageMode !== undefined && ['mixed', 'nepali', 'english'].includes(patch.languageMode)) {
    setSetting('bots_language_mode', patch.languageMode);
  }
  if (Array.isArray(patch.customGreetings)) {
    const clean = patch.customGreetings.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 60);
    setSetting('bots_custom_greetings', JSON.stringify(clean));
  }
  if (Array.isArray(patch.customMessages)) {
    const clean = patch.customMessages.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 120);
    setSetting('bots_custom_messages', JSON.stringify(clean));
  }
  if (patch.roamingEnabled !== undefined) setSetting('bots_roaming_enabled', patch.roamingEnabled ? '1' : '0');
  if (patch.silent !== undefined) {
    setSetting('bots_silent', patch.silent ? '1' : '0');
    if (!patch.silent) setSetting('bots_silent_until', '0');
  }
  if (patch.silentForMinutes !== undefined) {
    const min = Math.max(1, Math.min(1440, Math.floor(Number(patch.silentForMinutes) || 0)));
    setSetting('bots_silent', '0');
    setSetting('bots_silent_until', String(Date.now() + min * 60000));
  }
  if (botsSilenced()) stopRoomFlood();
  restartChatterLoop();
  return getBotConfig();
}

// ---- Presence & Profile Helpers --------------------------------------------
export function roomBotCount(roomId) {
  if (!getBotConfig().enabled) return 0;
  return botsByRoom.get(Number(roomId))?.length || 0;
}

export function totalActiveBotsCount() {
  if (!getBotConfig().enabled) return 0;
  let total = 0;
  for (const arr of botsByRoom.values()) total += arr.length;
  return total;
}

export function totalBotsCount() {
  return allBots.length;
}

export function getBotStatsSummary() {
  const active = allBots.reduce((acc, b) => acc + (b.is_active && b.room_id ? 1 : 0), 0);
  const unassigned = allBots.reduce((acc, b) => acc + (!b.room_id ? 1 : 0), 0);
  const paused = allBots.reduce((acc, b) => acc + (!b.is_active ? 1 : 0), 0);
  const totalSentDb = allBots.reduce((acc, b) => acc + (b.messages_sent || 0), 0);
  const pendingDelta = [...pendingMsgCounts.values()].reduce((a, b) => a + b, 0);
  const perRoom = {};
  for (const [rid, arr] of botsByRoom.entries()) perRoom[rid] = arr.length;
  return {
    total: allBots.length,
    active,
    paused,
    unassigned,
    liveOnline: getBotConfig().enabled ? active : 0,
    totalMessagesSent: totalSentDb + pendingDelta,
    runtimeMessages: totalEmittedRuntime,
    runtimeGamesPlayed: totalGamesJoinedRuntime,
    runtimeGiftsSent: totalGiftsSentRuntime,
    activeFloodRooms: [...activeFloods.keys()],
    perRoom,
    config: getBotConfig(),
  };
}

export function sampleRoomBotParticipants(roomId, limit = 35) {
  if (!getBotConfig().enabled) return [];
  const pool = botsByRoom.get(Number(roomId));
  if (!pool || !pool.length) return [];

  const chosen = [];
  const seen = new Set();

  const recent = recentSpeakersByRoom.get(Number(roomId)) || [];
  for (const bid of recent) {
    const b = botsById.get(bid);
    if (b && b.is_active && b.room_id === Number(roomId) && !seen.has(b.id)) {
      seen.add(b.id);
      chosen.push(b);
      if (chosen.length >= limit) break;
    }
  }

  if (chosen.length < limit) {
    const start = Math.floor(Date.now() / 60000) % pool.length;
    for (let i = 0; i < pool.length && chosen.length < limit; i++) {
      const b = pool[(start + i) % pool.length];
      if (!seen.has(b.id)) {
        seen.add(b.id);
        chosen.push(b);
      }
    }
  }

  return chosen.map((b) => ({
    id: -b.id,
    username: b.username,
    displayName: b.display_name || b.username,
    avatar: b._avatarObj || {},
    activeFrame: '',
    level: b.level || 1,
    role: 'user',
    status: 'online',
    isMerchant: false,
    isBot: false,
    roomRole: 'member',
  }));
}

export function getBotPublicProfile(negativeOrPositiveId) {
  const bid = Math.abs(Number(negativeOrPositiveId) || 0);
  if (!bid) return null;
  const b = botsById.get(bid) || db.prepare('SELECT * FROM chat_bots WHERE id = ?').get(bid);
  if (!b) return null;
  let avatar = b._avatarObj;
  if (!avatar) {
    try { avatar = JSON.parse(b.avatar || '{}'); } catch { avatar = {}; }
  }
  return {
    id: -b.id,
    username: b.username,
    displayName: b.display_name || b.username,
    bio: b.bio || 'Hanging out on mig33!',
    avatar,
    role: 'user',
    level: b.level || 1,
    xp: (b.level || 1) * 140,
    coins: 0,
    mikCredit: 0,
    isMerchant: false,
    isBanned: false,
    isBot: false,
    isChatBot: true,
    loginStreak: Math.max(1, (b.level || 1) % 14),
    status: b.is_active && b.room_id ? 'online' : 'offline',
    statusMessage: b.bio || '',
    online: !!b.is_active && !!b.room_id && getBotConfig().enabled,
    country: b.country || 'NP',
    gender: '',
    age: null,
    activeFrame: '',
    footprints: 12 + (b.id % 180),
    giftsReceived: (b.id % 45),
    giftsWorth: (b.id % 45) * 25,
    createdAt: b.created_at,
  };
}

// Broadcast updated live participant roster & count for a room
function emitRoomRosterUpdate(roomId) {
  if (!io || !roomId) return;
  const rid = Number(roomId);
  const humanIds = [...(roomPresence.get(rid) || [])];
  const room = db.prepare('SELECT owner_id, is_private, slug FROM rooms WHERE id = ?').get(rid);
  if (!room || room.is_private || room.slug?.startsWith('dm-')) return;

  const humans = humanIds.length
    ? db.prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar, u.active_frame, u.level, u.role, u.status, rm.role AS room_role
         FROM users u LEFT JOIN room_members rm ON rm.room_id = ? AND rm.user_id = u.id
         WHERE u.id IN (${humanIds.map(() => '?').join(',')})`
      ).all(rid, ...humanIds).map((u) => {
        let av = {};
        try { av = JSON.parse(u.avatar || '{}'); } catch {}
        return {
          id: u.id, username: u.username, displayName: u.display_name || u.username,
          avatar: av, activeFrame: u.active_frame || '', level: u.level, role: u.role, status: u.status || 'online',
          isMerchant: false, roomRole: u.room_role || (room.owner_id === u.id ? 'admin' : 'member'),
        };
      })
    : [];
  const bots = sampleRoomBotParticipants(rid, 35);
  const totalCount = roomCount(rid) + roomBotCount(rid);
  io.to(`room:${rid}`).emit('room:participants', { roomId: rid, participants: [...humans, ...bots], count: totalCount });
  io.emit('room:count', { roomId: rid, live: totalCount });
}

// ---- Message Emission with Authentic Human Typing Indicator ----------------
export function emitBotMessage(bot, roomId, text) {
  if (!io || !bot || !roomId || !text) return false;
  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const msg = {
    id: --syntheticMsgId,
    roomId: Number(roomId),
    userId: -bot.id,
    username: bot.username,
    displayName: bot.display_name || bot.username,
    avatar: bot._avatarObj || {},
    level: bot.level || 1,
    authorRole: 'user',
    roomRole: 'member',
    isBot: false,
    isAction: false,
    content: String(text).slice(0, 500),
    isDeleted: false,
    isEdited: false,
    createdAt: nowIso,
    reactions: [],
    syncSeq: nextSyncSeq(),
  };
  recordRoomEvent(Number(roomId), { kind: 'message', message: msg, syncSeq: msg.syncSeq });
  io.to(`room:${roomId}`).emit('message:new', msg);

  let recent = recentSpeakersByRoom.get(Number(roomId));
  if (!recent) {
    recent = [];
    recentSpeakersByRoom.set(Number(roomId), recent);
  }
  recent.unshift(bot.id);
  if (recent.length > 25) recent.length = 25;

  bot.messages_sent = (bot.messages_sent || 0) + 1;
  bot.last_spoke_at = nowIso;
  pendingMsgCounts.set(bot.id, (pendingMsgCounts.get(bot.id) || 0) + 1);
  totalEmittedRuntime++;
  return true;
}

// force: a line the admin asked for, sent even while bots are silenced
export function emitBotMessageWithTyping(bot, roomId, text, onDone = null, force = false) {
  if (!io || !bot || !roomId || !text) return;
  const rid = Number(roomId);
  // Typing indicator is DM-only; chatrooms emit cleanly after a short natural delay
  const typeMs = Math.min(1400, Math.max(300, text.length * 16 + randInt(100, 300)));
  const t = setTimeout(() => {
    if (force || (!bot.is_silent && !botsSilenced(rid))) emitBotMessage(bot, rid, text);
    onDone?.();
  }, typeMs);
  t.unref?.();
}

function chooseLang(bot, mode) {
  if (mode === 'nepali') return 'ne';
  if (mode === 'english') return 'en';
  if (bot?.lang === 'ne') return 'ne';
  if (bot?.lang === 'en') return 'en';
  return Math.random() < 0.62 ? 'ne' : 'en';
}

function pickWelcomeLine(bot, username, roomName, cfg) {
  let tpl;
  if (cfg.customGreetings.length && Math.random() < 0.35) {
    tpl = pick(cfg.customGreetings);
  } else {
    const lang = chooseLang(bot, cfg.languageMode);
    tpl = lang === 'ne' ? pick(WELCOMES_NE) : pick(WELCOMES_EN);
  }
  return tpl.replace(/\{user\}/gi, username).replace(/\{room\}/gi, roomName || 'the room');
}

// ---- Multi-Turn Human Conversation Runner ----------------------------------
export function startConversationInRoom(roomId, langOverride = null, force = false) {
  const rid = Number(roomId);
  const cfg = getBotConfig();
  if (!io || (!force && activeThreadRooms.has(rid))) return false;

  const pool = force ? botsByRoom.get(rid) : speakers(rid);
  if (!pool || pool.length < 2) return false;

  const room = db.prepare('SELECT id, name, slug, is_locked FROM rooms WHERE id = ?').get(rid);
  if (!room || room.is_locked) return false;

  let thread;
  if (room.slug === 'royale-battle' && Math.random() < 0.72) {
    thread = pick(CONVO_THREADS_ROYALE);
  } else if (cfg.customMessages.length >= 2 && Math.random() < 0.18) {
    // Turn custom admin lines into a 2-bot exchange
    const l1 = pick(cfg.customMessages);
    const l2 = pick(cfg.customMessages);
    thread = [['a', l1], ['b', `@{a} ${l2 === l1 ? 'Ho ni, ekdam sahi! 😊' : l2}`]];
  } else {
    const mode = langOverride || cfg.languageMode;
    const useNe = mode === 'nepali' ? true : mode === 'english' ? false : Math.random() < 0.62;
    thread = pick(useNe ? CONVO_THREADS_NE : CONVO_THREADS_EN);
  }

  const slotsNeeded = [...new Set(thread.map(([s]) => s))];
  const actors = pickDistinct(pool, slotsNeeded.length);
  if (actors.length < 2) return false;

  const cast = {};
  slotsNeeded.forEach((slot, i) => { cast[slot] = actors[i % actors.length]; });

  activeThreadRooms.add(rid);
  let delay = 0;

  thread.forEach(([slot, rawText], idx) => {
    const bot = cast[slot];
    const line = rawText
      .replace(/\{a\}/g, cast.a?.username || 'friend')
      .replace(/\{b\}/g, cast.b?.username || 'friend')
      .replace(/\{c\}/g, cast.c?.username || 'friend')
      .replace(/\{d\}/g, cast.d?.username || 'friend');

    const t = setTimeout(() => {
      if (!getBotConfig().enabled) {
        activeThreadRooms.delete(rid);
        return;
      }
      const isLast = idx === thread.length - 1;
      emitBotMessageWithTyping(bot, rid, line, isLast ? () => {
        const cool = setTimeout(() => activeThreadRooms.delete(rid), 4500);
        cool.unref?.();
      } : null, force);
    }, delay);
    t.unref?.();
    delay += randInt(3200, 6200);
  });

  // Safety release in case timer cancels
  const guard = setTimeout(() => activeThreadRooms.delete(rid), delay + 12000);
  guard.unref?.();
  return true;
}

// ---- Trigger 1: Natural Welcome When a Real User Enters --------------------
export function onUserEnteredRoom({ roomId, roomName, isDm, username }) {
  if (isDm || !roomId || !username) return;
  const cfg = getBotConfig();
  if (!cfg.enabled || !cfg.welcomeEnabled) return;

  const pool = speakers(roomId);
  if (!pool.length) return;

  const now = Date.now();
  if (now - (lastWelcomeByRoom.get(roomId) || 0) < 4000) return;
  lastWelcomeByRoom.set(roomId, now);

  const greetCount = Math.min(pool.length, Math.random() < 0.65 ? 2 : 1);
  const picked = pickDistinct(pool, greetCount);

  picked.forEach((bot, idx) => {
    const delay = idx === 0 ? randInt(900, 2000) : randInt(2800, 5000);
    const t = setTimeout(() => {
      if (!getBotConfig().enabled) return;
      emitBotMessageWithTyping(bot, roomId, pickWelcomeLine(bot, username, roomName, getBotConfig()));
    }, delay);
    t.unref?.();
  });
}

// ---- Trigger 2: Contextual Human Replies to Real User Chat -----------------
export function onRealUserMessage({ roomId, isDm, username, content }) {
  if (isDm || !roomId || !content || /^[/!]/.test(content)) return;
  const cfg = getBotConfig();
  if (!cfg.enabled || !cfg.replyEnabled) return;

  const pool = speakers(roomId);
  if (!pool.length) return;

  const now = Date.now();
  if (now - (lastReplyByRoom.get(roomId) || 0) < 4500) return;

  // Check if user directly mentioned a specific bot in this room (@botusername)
  const mentionMatch = content.match(/@([a-z0-9_]{4,20})/i);
  let targetBot = null;
  if (mentionMatch) {
    const handle = mentionMatch[1].toLowerCase();
    targetBot = pool.find((b) => b.username === handle) || null;
  }

  for (const rule of REPLY_RULES) {
    if (rule.re.test(content)) {
      lastReplyByRoom.set(roomId, now);
      const bot = targetBot || pick(pool);
      const lang = chooseLang(bot, cfg.languageMode);
      const reply = pick(lang === 'ne' ? rule.ne : rule.en).replace(/\{user\}/gi, username);
      const t = setTimeout(() => {
        if (!getBotConfig().enabled) return;
        emitBotMessageWithTyping(bot, roomId, reply);
      }, randInt(900, 2200));
      t.unref?.();
      return;
    }
  }

  // If user directly @mentioned a bot with any message, always reply conversationally!
  if (targetBot) {
    lastReplyByRoom.set(roomId, now);
    const lang = chooseLang(targetBot, cfg.languageMode);
    const lines = lang === 'ne'
      ? [`Hajur @{user}! K bhannu bhako? 😊`, `Ho ni @{user}, ekdam sahi kura garyau! 😄`, `Haha @{user} thik xa ni, aru sunau!`]
      : [`Hey @{user}! Totally hear you on that 😊`, `Haha fair point @{user}! What else is going on?`, `For sure @{user}! 😄`];
    const t = setTimeout(() => {
      if (!getBotConfig().enabled) return;
      emitBotMessageWithTyping(targetBot, roomId, pick(lines).replace(/\{user\}/gi, username));
    }, randInt(1000, 2400));
    t.unref?.();
  }
}

// ---- Trigger 3: Real Autonomous Room Games Participation -------------------
function runBotGamesTick() {
  const cfg = getBotConfig();
  if (!cfg.enabled || !cfg.gamesEnabled || !io) return;

  const rules = getRoomRules();
  const rooms = getPublicRooms().filter((r) => !r.is_locked && !rules[r.id]?.noGames);
  for (const room of rooms) {
    const rid = room.id;
    const pool = botsByRoom.get(rid);
    if (!pool || pool.length < 2) continue;

    const activeType = gameActive(rid);
    if (!activeType) continue;
    const state = getRoomGameState(rid);
    if (!state) continue;

    // 1. Royale Battle: place natural bets every round during 'betting' phase!
    if (activeType === 'royalebattle' && state.state === 'betting') {
      const roundKey = `${state.round || 0}:${state.endsAt || 0}`;
      if (royaleBetRounds.get(rid) === roundKey) continue;
      royaleBetRounds.set(rid, roundKey);

      const bettors = pickDistinct(pool, randInt(3, 6));
      const sideChoices = ['red', 'blue', 'red', 'blue', 'jutt', 'color', 'run'];
      const betAmts = [1000, 2000, 5000, 10000, 20000, 50000];
      bettors.forEach((bot, idx) => {
        const t = setTimeout(() => {
          const cur = getRoomGameState(rid);
          if (!cur || cur.state !== 'betting' || !getBotConfig().gamesEnabled) return;
          const side = pick(sideChoices);
          const amt = pick(betAmts);
          handleGameControl({ roomId: rid, user: botAsUser(bot), text: `!bet ${side} ${amt}` });
          totalGamesJoinedRuntime++;
        }, randInt(1500, 14000) + idx * 1100);
        t.unref?.();
      });
      continue;
    }

    // 2. LowCard / Dice / Teen Patti: auto-join when any game is in 'joining' state!
    if ((activeType === 'lowcard' || activeType === 'dice' || activeType === 'teenpatti') && state.state === 'joining') {
      const gameKey = `${activeType}:${state.endsAt || 0}`;
      if (joinedGameKeys.get(rid) === gameKey) continue;
      joinedGameKeys.set(rid, gameKey);

      const joiners = pickDistinct(pool, randInt(2, 4));
      joiners.forEach((bot, idx) => {
        const t = setTimeout(() => {
          const cur = getRoomGameState(rid);
          if (!cur || cur.state !== 'joining' || !getBotConfig().gamesEnabled) return;
          handleGameControl({ roomId: rid, user: botAsUser(bot), text: '!j' });
          totalGamesJoinedRuntime++;
        }, randInt(1600, 5500) + idx * 1400);
        t.unref?.();
      });
      continue;
    }

    // 3. LowCard: bots draw their cards naturally during 'drawing' phase!
    if (activeType === 'lowcard' && state.state === 'drawing') {
      const pendingBotPlayers = (state.players || []).filter((p) => p.id < 0 && p.alive && !p.drawn);
      pendingBotPlayers.forEach((p, idx) => {
        const bot = botsById.get(Math.abs(p.id));
        if (!bot) return;
        const t = setTimeout(() => {
          const cur = getRoomGameState(rid);
          if (!cur || cur.state !== 'drawing') return;
          handleGameControl({ roomId: rid, user: botAsUser(bot), text: '!d' });
        }, randInt(1000, 4500) + idx * 900);
        t.unref?.();
      });
      continue;
    }

    // 4. Teen Patti: bot takes its active turn (see / bet / show / pack)!
    if (activeType === 'teenpatti' && state.state === 'playing' && Number(state.turnUserId) < 0) {
      const bot = botsById.get(Math.abs(Number(state.turnUserId)));
      if (bot) {
        const t = setTimeout(() => {
          const cur = getRoomGameState(rid);
          if (!cur || cur.state !== 'playing' || cur.turnUserId !== -bot.id) return;
          const r = Math.random();
          const cmd = r < 0.55 ? '!bet' : r < 0.78 ? '!see' : r < 0.90 ? '!show' : '!pack';
          handleGameControl({ roomId: rid, user: botAsUser(bot), text: cmd });
        }, randInt(1200, 2800));
        t.unref?.();
      }
    }
  }
}

// ---- Trigger 4: Autonomous Friendly Virtual Gifts --------------------------
function runBotGiftsTick() {
  const cfg = getBotConfig();
  if (!cfg.enabled || !cfg.giftsEnabled || !io) return;

  // Favor rooms where real humans are currently hanging out
  const humanRooms = [];
  for (const [rid, set] of roomPresence.entries()) {
    if (set && set.size > 0) humanRooms.push(Number(rid));
  }
  const rooms = getPublicRooms().filter((r) => !r.is_locked);
  const candidateRoomId = humanRooms.length ? pick(humanRooms) : (rooms.length ? pick(rooms).id : null);
  if (!candidateRoomId) return;

  const pool = speakers(candidateRoomId);
  if (pool.length < 2) return;

  const senderBot = pick(pool);
  const realIds = [...(roomPresence.get(candidateRoomId) || [])];
  let recipient = null;

  // 70% chance gift a real human in the room (if present), else gift another bot in the room
  if (realIds.length && Math.random() < 0.7) {
    const uid = pick(realIds);
    const u = db.prepare('SELECT id, username, is_bot FROM users WHERE id = ? AND is_bot = 0').get(uid);
    if (u) recipient = u;
  }
  if (!recipient) {
    const other = pool.find((b) => b.id !== senderBot.id);
    if (!other) return;
    recipient = botAsUser(other);
  }

  const res = sendBotGift({
    roomId: candidateRoomId,
    botUser: botAsUser(senderBot),
    recipient,
    message: pick(GIFT_NOTES),
  });
  if (res?.ok) totalGiftsSentRuntime++;
}

// ---- Continuous 24/7 Conversational Pulse ----------------------------------
function runChatterTick() {
  const cfg = getBotConfig();
  if (!cfg.enabled || !io) return;

  const rooms = getPublicRooms().filter((r) => !r.is_locked);
  if (!rooms.length) return;

  // Prioritize rooms with real humans watching
  const humanRoomIds = new Set();
  for (const [rid, set] of roomPresence.entries()) {
    if (set && set.size > 0) humanRoomIds.add(Number(rid));
  }

  for (const r of rooms) {
    if (humanRoomIds.has(r.id) && !activeThreadRooms.has(r.id)) {
      // Royale Battle gets slightly calmer threads so live bids stay prominent
      if (r.slug === 'royale-battle' && Math.random() > 0.35) continue;
      startConversationInRoom(r.id);
    }
  }

  // Keep 1 background room chatting organically 24/7 even with 0 humans inside
  const bgPool = rooms.filter((r) => !humanRoomIds.has(r.id) && !activeThreadRooms.has(r.id));
  if (bgPool.length) {
    startConversationInRoom(pick(bgPool).id);
  }
}

// ---- Admin Room & Testing Lab Control Functions ----------------------------

// 1. Bring N bots INTO a target room (with real join notifications & live count updates)
export function enterBotsToRoom(roomId, count = 10, announce = true) {
  const rid = Number(roomId);
  const n = Math.max(1, Math.min(2000, Math.floor(Number(count) || 10)));
  const room = db.prepare("SELECT id, name FROM rooms WHERE id = ? AND is_private = 0 AND slug NOT LIKE 'dm-%'").get(rid);
  if (!room) return { error: 'Public room not found' };

  const candidates = db.prepare(
    'SELECT id, username, level FROM chat_bots WHERE room_id IS NULL OR room_id != ? OR is_active = 0 ORDER BY (room_id IS NULL) DESC, RANDOM() LIMIT ?'
  ).all(rid, n);
  if (!candidates.length) return { ok: true, entered: 0, roomName: room.name };

  const upd = db.prepare('UPDATE chat_bots SET room_id = ?, is_active = 1 WHERE id = ?');
  const tx = db.transaction(() => {
    for (const c of candidates) upd.run(rid, c.id);
  });
  tx();
  reloadBotCache();
  emitRoomRosterUpdate(rid);

  if (announce && io) {
    // Emit staggered human join lines (cap visual announcements at 12 so browsers never lag)
    const show = candidates.slice(0, 12);
    show.forEach((c, idx) => {
      const t = setTimeout(() => {
        io?.to(`room:${rid}`).emit('room:system', { roomId: rid, text: `${room.name}: ${c.username} [${c.level || 1}] has entered.`, kind: 'join' });
      }, idx * 280);
      t.unref?.();
    });
  }
  return { ok: true, entered: candidates.length, roomName: room.name };
}

// 2. Remove / Kick N bots (or ALL bots) OUT of a target room
export function removeBotsFromRoom(roomId, count = 10, removeAll = false, announce = true) {
  const rid = Number(roomId);
  const room = db.prepare('SELECT id, name FROM rooms WHERE id = ?').get(rid);
  if (!room) return { error: 'Room not found' };

  const targets = removeAll
    ? db.prepare('SELECT id, username, level FROM chat_bots WHERE room_id = ?').all(rid)
    : db.prepare('SELECT id, username, level FROM chat_bots WHERE room_id = ? ORDER BY RANDOM() LIMIT ?').all(rid, Math.max(1, Math.min(5000, Math.floor(Number(count) || 10))));

  if (!targets.length) return { ok: true, removed: 0, roomName: room.name };

  const upd = db.prepare('UPDATE chat_bots SET room_id = NULL WHERE id = ?');
  const tx = db.transaction(() => {
    for (const c of targets) upd.run(c.id);
  });
  tx();
  reloadBotCache();
  emitRoomRosterUpdate(rid);

  if (announce && io) {
    const show = targets.slice(0, 12);
    show.forEach((c, idx) => {
      const t = setTimeout(() => {
        io?.to(`room:${rid}`).emit('room:system', { roomId: rid, text: `${room.name}: ${c.username} [${c.level || 1}] has left.`, kind: 'leave' });
      }, idx * 240);
      t.unref?.();
    });
  }
  return { ok: true, removed: targets.length, roomName: room.name };
}

// 3. Flood / Stress Test Tool (send N rapid messages from bots into a room, cancellable anytime!)
export function floodRoomText({ roomId, count = 20, text = '', intervalMs = 200, botId = null }) {
  const rid = Number(roomId);
  const n = Math.max(1, Math.min(200, Math.floor(Number(count) || 20)));
  const gap = Math.max(40, Math.min(5000, Math.floor(Number(intervalMs) || 200)));
  const pool = botsByRoom.get(rid) || allBots.filter((b) => b.is_active);
  if (!pool.length) return { error: 'No active bots available in this room' };

  stopRoomFlood(rid);

  const specificBot = botId ? botsById.get(Number(botId)) : null;
  const custom = String(text || '').trim();
  const sampleLines = [
    'Testing live chat throughput! 🔥', 'Namaste sabai lai! 🙏', 'Chat speed test running ⚡',
    'K xa halkhabar sabai ko? 😊', 'Hello from mig33 live room! 💬', 'Testing real-time sync across devices 🚀',
  ];

  const timers = [];
  const state = {
    timers,
    stop() {
      for (const t of timers) clearTimeout(t);
      timers.length = 0;
      activeFloods.delete(rid);
    },
  };
  activeFloods.set(rid, state);

  for (let i = 0; i < n; i++) {
    const t = setTimeout(() => {
      const bot = specificBot || pick(pool);
      const line = custom
        ? custom.replace(/\{n\}/gi, String(i + 1)).replace(/\{user\}/gi, bot.username)
        : `${pick(sampleLines)} (#${i + 1})`;
      emitBotMessage(bot, rid, line);
      if (i === n - 1) activeFloods.delete(rid);
    }, i * gap);
    t.unref?.();
    timers.push(t);
  }
  return { ok: true, scheduled: n, intervalMs: gap, roomId: rid };
}

export function stopRoomFlood(roomId = null) {
  if (roomId) {
    const f = activeFloods.get(Number(roomId));
    if (f) { f.stop(); return 1; }
    return 0;
  }
  const n = activeFloods.size;
  for (const f of activeFloods.values()) f.stop();
  return n;
}

// 4. Admin On-Demand Bot Game Testing (Start or Join LowCard, Dice, Teen Patti, Royale Battle)
export function makeBotsPlayGame({ roomId, game = 'lowcard', count = 4, bet = 50 }) {
  const rid = Number(roomId);
  const n = Math.max(1, Math.min(12, Math.floor(Number(count) || 4)));
  const wager = Math.max(10, Math.min(500000, Math.floor(Number(bet) || 50)));
  const pool = botsByRoom.get(rid);
  if (!pool || !pool.length) return { error: 'No active bots in this room — add bots to the room first' };

  const players = pickDistinct(pool, n);
  const gType = String(game || 'lowcard').toLowerCase();

  if (gType === 'royalebattle') {
    const stake = Math.max(500, wager); // Game Arena's minimum bet
    const cur = getRoomGameState(rid);
    if (!cur || cur.type !== 'royalebattle') {
      return { error: 'Royale Battle only runs in the official Royale Battle room' };
    }
    const sides = ['red', 'blue', 'jutt', 'color', 'run'];
    players.forEach((b, idx) => {
      const t = setTimeout(() => {
        handleGameControl({ roomId: rid, user: botAsUser(b), text: `!bet ${pick(sides)} ${stake}` });
        totalGamesJoinedRuntime++;
      }, idx * 450);
      t.unref?.();
    });
    return { ok: true, action: 'royale_bets', players: players.length };
  }

  // If no game is currently active in this room, bot #1 starts it!
  const running = gameActive(rid);
  let startIdx = 0;
  if (!running) {
    const starter = botAsUser(players[0]);
    if (gType === 'lowcard') handleLowcardCommand({ roomId: rid, user: starter, text: `/lowcard ${wager}` });
    else if (gType === 'dice') handleDiceCommand({ roomId: rid, user: starter, text: `/dice ${wager}` });
    else if (gType === 'cricket') handleCricketCommand({ roomId: rid, user: starter, text: `/cricket ${wager}` });
    else if (gType === 'teenpatti') handleGameControl({ roomId: rid, user: starter, text: `/teenpatti ${wager}` });
    else return { error: 'Unsupported game type' };
    totalGamesJoinedRuntime++;
    startIdx = 1;
  }

  // Remaining bots join staggered over 1-4s
  players.slice(startIdx).forEach((b, idx) => {
    const t = setTimeout(() => {
      handleGameControl({ roomId: rid, user: botAsUser(b), text: '!j' });
      totalGamesJoinedRuntime++;
    }, 900 + idx * 800);
    t.unref?.();
  });

  return { ok: true, game: running || gType, players: players.length };
}

// 5. Admin On-Demand Bot Gift Sending / Gift Rain Testing
export function makeBotsSendGifts({ roomId, count = 3, giftCode = '', targetUsername = '', message = '' }) {
  const rid = Number(roomId);
  const n = Math.max(1, Math.min(25, Math.floor(Number(count) || 3)));
  const pool = botsByRoom.get(rid);
  if (!pool || !pool.length) return { error: 'No active bots in this room' };

  let fixedTarget = null;
  if (targetUsername && String(targetUsername).trim()) {
    const clean = String(targetUsername).trim().replace(/^@/, '').toLowerCase();
    fixedTarget = db.prepare('SELECT id, username, is_bot FROM users WHERE username = ? COLLATE NOCASE AND is_bot = 0').get(clean);
    if (!fixedTarget) {
      const botTarget = db.prepare('SELECT * FROM chat_bots WHERE username = ? COLLATE NOCASE').get(clean);
      if (botTarget) fixedTarget = botAsUser(botTarget);
    }
    if (!fixedTarget) return { error: `Recipient @${clean} not found` };
  }

  const senders = pickDistinct(pool, n);
  const realIds = [...(roomPresence.get(rid) || [])];
  senders.forEach((bot, idx) => {
    const t = setTimeout(() => {
      let recipient = fixedTarget;
      if (!recipient && realIds.length) {
        const u = db.prepare('SELECT id, username, is_bot FROM users WHERE id = ? AND is_bot = 0').get(pick(realIds));
        if (u) recipient = u;
      }
      if (!recipient) {
        const other = pool.find((b) => b.id !== bot.id);
        if (other) recipient = botAsUser(other);
      }
      if (!recipient) return;
      const res = sendBotGift({
        roomId: rid,
        botUser: botAsUser(bot),
        recipient,
        code: giftCode || null,
        message: message || pick(GIFT_NOTES),
      });
      if (res?.ok) totalGiftsSentRuntime++;
    }, idx * 750);
    t.unref?.();
  });

  return { ok: true, scheduled: senders.length, roomId: rid };
}

// Trigger natural conversation wave across a room or all rooms
export function triggerBotWave(roomId = null) {
  const rooms = roomId
    ? getPublicRooms().filter((r) => r.id === Number(roomId))
    : getPublicRooms().filter((r) => !r.is_locked);
  let started = 0;
  for (const r of rooms) {
    activeThreadRooms.delete(r.id);
    if (startConversationInRoom(r.id)) started++;
  }
  return started;
}

// ---- Online headcount -------------------------------------------------------
const isOnline = (b) => !!(b.is_active && b.room_id);
const shuffled = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// Exactly `count` bots online across all rooms.
export function setOnlineBots(count) {
  const n = Math.max(0, Math.min(allBots.length, Math.floor(Number(count) || 0)));
  const rules = getRoomRules();
  const all = getPublicRooms();
  const open = all.filter((r) => !rules[r.id]?.hold);
  const rooms = open.length ? open : all;
  const online = allBots.filter(isOnline);
  const on = db.prepare('UPDATE chat_bots SET is_active = 1, room_id = ? WHERE id = ?');
  const off = db.prepare('UPDATE chat_bots SET is_active = 0 WHERE id = ?');
  db.transaction(() => {
    if (online.length > n) {
      // held rooms keep their bots for as long as possible
      const held = (b) => (rules[b.room_id]?.hold ? 1 : 0);
      for (const b of shuffled(online).sort((x, y) => held(x) - held(y)).slice(0, online.length - n)) off.run(b.id);
    } else if (rooms.length) {
      for (const b of shuffled(allBots.filter((x) => !isOnline(x))).slice(0, n - online.length)) {
        const keep = b.room_id && !rules[b.room_id]?.hold && all.some((r) => r.id === b.room_id);
        on.run(keep ? b.room_id : pickWeightedRoomId(rooms), b.id);
      }
    }
  })();
  if (n > 0 && !getBotConfig().enabled) setSetting('bots_enabled', '1');
  reloadBotCache();
  broadcastAllRoomCounts();
  return allBots.filter(isOnline).length;
}

// Exactly `count` bots in one room; the room is then held so roaming does not change it.
export function setRoomBotCount(roomId, count) {
  const rid = Number(roomId);
  const n = Math.max(0, Math.min(2000, Math.floor(Number(count) || 0)));
  const rules = getRoomRules();
  const here = allBots.filter((b) => isOnline(b) && b.room_id === rid);
  const on = db.prepare('UPDATE chat_bots SET is_active = 1, room_id = ? WHERE id = ?');
  const off = db.prepare('UPDATE chat_bots SET is_active = 0, room_id = NULL WHERE id = ?');
  db.transaction(() => {
    if (here.length > n) {
      for (const b of shuffled(here).slice(0, here.length - n)) off.run(b.id);
      return;
    }
    // offline bots first, then borrow from rooms that are not held
    const spare = shuffled(allBots.filter((b) => !isOnline(b)));
    const borrow = shuffled(allBots.filter((b) => isOnline(b) && b.room_id !== rid && !rules[b.room_id]?.hold));
    for (const b of [...spare, ...borrow].slice(0, n - here.length)) on.run(rid, b.id);
  })();
  setRoomRule(rid, { hold: true });
  reloadBotCache();
  broadcastAllRoomCounts();
  return botsByRoom.get(rid)?.length || 0;
}

// Organic 24/7 room roaming
function runRoamTick() {
  const cfg = getBotConfig();
  if (!cfg.enabled || !cfg.roamingEnabled) return;
  const rules = getRoomRules();
  const rooms = getPublicRooms().filter((r) => !rules[r.id]?.hold);
  if (rooms.length < 2 || !allBots.length) return;

  const active = allBots.filter((b) => b.is_active && b.room_id && !rules[b.room_id]?.hold);
  if (!active.length) return;

  const upd = db.prepare('UPDATE chat_bots SET room_id = ? WHERE id = ?');
  const movedRooms = new Set();
  const tx = db.transaction(() => {
    const movers = Math.min(10, active.length);
    for (let i = 0; i < movers; i++) {
      const b = pick(active);
      const newRid = pickWeightedRoomId(rooms);
      if (newRid && newRid !== b.room_id) {
        movedRooms.add(b.room_id);
        movedRooms.add(newRid);
        upd.run(newRid, b.id);
      }
    }
  });
  tx();
  reloadBotCache();
  for (const rid of movedRooms) emitRoomRosterUpdate(rid);
}

function flushMessageCounts() {
  if (!pendingMsgCounts.size) return;
  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const upd = db.prepare('UPDATE chat_bots SET messages_sent = messages_sent + ?, last_spoke_at = ? WHERE id = ?');
  const snapshot = [...pendingMsgCounts.entries()];
  pendingMsgCounts.clear();
  const tx = db.transaction(() => {
    for (const [bid, delta] of snapshot) upd.run(delta, nowIso, bid);
  });
  tx();
}

export function rebalanceBotsAcrossRooms() {
  const rules = getRoomRules();
  const rooms = getPublicRooms().filter((r) => !rules[r.id]?.hold);
  if (!rooms.length) return 0;
  const movers = allBots.filter((b) => b.is_active && !rules[b.room_id]?.hold);
  const upd = db.prepare('UPDATE chat_bots SET room_id = ? WHERE id = ?');
  const tx = db.transaction(() => {
    for (const b of movers) upd.run(pickWeightedRoomId(rooms), b.id);
  });
  tx();
  reloadBotCache();
  broadcastAllRoomCounts();
  return movers.length;
}

export function broadcastAllRoomCounts() {
  if (!io) return;
  for (const r of getPublicRooms()) emitRoomRosterUpdate(r.id);
}

function restartChatterLoop() {
  if (chatterTimer) clearInterval(chatterTimer);
  const cfg = getBotConfig();
  chatterTimer = setInterval(runChatterTick, cfg.intervalMs);
  chatterTimer.unref?.();
}

export function bootChatBots() {
  ensureInitial5000Bots();
  restartChatterLoop();
  if (gameTimer) clearInterval(gameTimer);
  gameTimer = setInterval(runBotGamesTick, 3500);
  gameTimer.unref?.();
  if (giftTimer) clearInterval(giftTimer);
  giftTimer = setInterval(runBotGiftsTick, 95 * 1000);
  giftTimer.unref?.();
  if (roamTimer) clearInterval(roamTimer);
  roamTimer = setInterval(runRoamTick, 2 * 60 * 1000);
  roamTimer.unref?.();
  if (flushTimer) clearInterval(flushTimer);
  flushTimer = setInterval(flushMessageCounts, 30 * 1000);
  flushTimer.unref?.();
  console.log(`  🤖 24/7 Human-Like Bot Engine ready: ${totalActiveBotsCount()}/${totalBotsCount()} active bots (threads + games + gifts)`);
}

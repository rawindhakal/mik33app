// Parts of the app the admin has switched off. Their entry points are hidden here; the server
// refuses the action itself, so a screen missed here still cannot do anything.

const HIDE = {
  posts: ['#hm-new'],
  comments: ['[data-cmt]'],
  reposts: ['[data-repost]', '[data-share]'],
  post_tips: ['[data-tip]'],
  stories: ['.nx-story.add', '.nx-story[data-story]'],
  live: ['.nx-story.live'],
  buzzbeam: ['.nx-story.beam'],
  nearby: ['[data-hf="nearby"]', '[data-go="nearby"]'],
  search: ['#hm-search'],
  events: ['[data-go="events"]', '[data-tagevent]'],
  places: [],
  leaderboards: ['[data-go="leaderboard"]'],
  chatrooms: [],
  dms: ['[data-msg]'],
  chat_photos: ['[data-photo-btn]'],
  gifts: ['[data-gift-btn]'],
  transfer: ['[data-go="transfer"]', '[data-xfer]'],
  market: ['[data-go="market"]:not(.lg-game)'],
  rewards: ['[data-go="rewards"]'],
  find_contacts: ['#fr-contacts'],
  season_pass: ['.lg-page [data-go="pass"]'],
  lucky_draw: ['.lg-page [data-go="draw"]'],
  clans: ['.lg-page [data-go="clans"]'],
  confessions: ['.lg-page [data-go="confess"]'],
  collectibles: ['.lg-page .lg-game[data-go="market"]'],
  referrals: ['.lg-page [data-go="refer"]', '[data-go="invite"]'],
  games: ['[data-go="lounge"]', '[data-duel]', '[data-gcmd]'],
  duels: ['.lg-page [data-go="duels"]', '[data-duel]'],
  crash: ['.lg-page [data-go="crash"]'],
  candyrush: ['.lg-page [data-go="candyrush"]'],
  mines: ['.lg-page [data-go="mines"]'],
  blackjack: ['.lg-page [data-go="blackjack"]'],
  coinflip: ['.lg-page [data-go="coin"]'],
  plinko: ['.lg-page [data-go="plinko"]'],
  limbo: ['.lg-page [data-go="limbo"]'],
  keno: ['.lg-page [data-go="keno"]'],
  wordle: ['.lg-page [data-go="wordle"]'],
  trivia: ['.lg-page [data-go="trivia"]'],
  reaction: ['.lg-page [data-go="reaction"]'],
  lowcard: ['[data-gcmd^="/lowcard"]'],
  dice: ['[data-gcmd^="/dice"]'],
  teenpatti: ['[data-gcmd^="/teenpatti"]'],
  royalebattle: ['[data-gcmd^="/royalebattle"]'],
  cricket: ['[data-gcmd^="/cricket"]'],
  baccarat: ['[data-gcmd^="/baccarat"]'],
  flappy: ['[data-gcmd^="/flappy"]'],
};

// Whole screens that belong to one feature.
const SCREENS = { events: 'events', market: 'market', rewards: 'rewards', transfer: 'transfer', leaderboard: 'leaderboards', lounge: 'games', nearby: 'nearby' };

let state = {};
export const isOff = (key) => state[key] === false;
export const screenOff = (type) => !!SCREENS[type] && isOff(SCREENS[type]);

export function setFeatures(next) {
  state = next || {};
  let style = document.getElementById('features-off');
  if (!style) {
    style = document.createElement('style');
    style.id = 'features-off';
    document.head.appendChild(style);
  }
  const hidden = Object.keys(HIDE).filter(isOff).flatMap((key) => HIDE[key]);
  style.textContent = hidden.length ? `${hidden.join(',')}{display:none !important}` : '';
}

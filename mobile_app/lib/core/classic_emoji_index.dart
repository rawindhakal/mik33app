// Written by scripts/gen-classic-emojis.mjs. Art: Twemoji (CC-BY 4.0).
const classicPacks = <(String, String, List<String>)>[
  ('ex', 'Extras Pack', ['grin', 'lol', 'cheeky', 'cool', 'inlove', 'cry', 'angry', 'shock', 'sleepy', 'think', 'angel', 'crazy']),
  ('an', 'Animal Pack', ['dog', 'cat', 'pig', 'bear', 'tiger', 'lion', 'monkey', 'rabbit', 'panda', 'frog', 'cow', 'chick']),
  ('fn', 'Fun Pack', ['party', 'gift', 'balloon', 'cake', 'game', 'mic', 'kite', 'wheel', 'target', 'puzzle', 'mask', 'confetti']),
  ('sc', 'Scary Pack', ['skull', 'ghost', 'alien', 'ogre', 'devil', 'zombie', 'spider', 'bat', 'pumpkin', 'vampire', 'snake', 'poo']),
  ('ol', 'Olympics Pack', ['medal', 'gold', 'silver', 'bronze', 'trophy', 'swim', 'run', 'lift', 'cycle', 'gym', 'archery', 'torch']),
  ('lv', 'Love Pack', ['heart', 'broken', 'arrow', 'twohearts', 'kiss', 'rose', 'ring', 'letter', 'blowkiss', 'adore', 'couple', 'teddy']),
  ('fb', 'Football Pack', ['ball', 'goal', 'boot', 'stadium', 'cup', 'yellow', 'red', 'winner', 'fans', 'gloves', 'jersey', 'corner']),
  ('fd', 'Food Pack', ['burger', 'fries', 'pizza', 'beer', 'coffee', 'slice', 'icecream', 'donut', 'apple', 'noodles', 'chicken', 'momo']),
  ('mu', 'Music Pack', ['note', 'notes', 'mic', 'guitar', 'piano', 'drum', 'sax', 'trumpet', 'violin', 'phones', 'radio', 'cd']),
  ('fr', 'Free Pack', ['like', 'dislike', 'clap', 'pray', 'strong', 'peace', 'ok', 'deal', 'wave', 'yo', 'fist', 'hooray']),
  ('fg', 'Feel Good Pack', ['sun', 'rainbow', 'star', 'blossom', 'clover', 'butterfly', 'sparkle', 'cloud', 'dove', 'dizzy', 'smile', 'sunflower']),
  ('cn', 'Chinese New Year', ['envelope', 'lantern', 'dragon', 'dragonface', 'fireworks', 'cookie', 'cracker', 'confetti', 'rabbit', 'mahjong', 'money', 'mooncake']),
  ('vt', 'Valentine Pack', ['rose', 'giftheart', 'chocolate', 'bouquet', 'toast', 'hearts', 'heartcat', 'pink', 'candle', 'teddy', 'heartbox', 'wine']),
  ('ed', 'Earth Day Pack', ['globe', 'tree', 'seed', 'recycle', 'drop', 'herb', 'pine', 'turtle', 'sunface', 'earth', 'leaf', 'bee']),
  ('cr', 'Cricket Pack', ['bat', 'ball', 'trophy', 'cap', 'stadium', 'clap', 'target', 'gloves', 'winner', 'jersey', 'fire', 'run']),
  ('mb', 'migBot Pack', ['robot', 'invader', 'arm', 'leg', 'brain', 'bulb', 'gear', 'battery', 'dish', 'sat', 'knobs', 'laptop']),
];

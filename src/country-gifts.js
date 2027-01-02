// Country official rooms and their gifts, named in each country's own words (romanized, the way people chat).
// Art is drawn by scripts/gen-country-gifts.py into public/img/gifts/<code>.png and served under /uploads/gifts/.

export const COUNTRY_ROOM_CAPACITY = 80;

// Price (mivooCredit) per occasion — the same in every country.
export const GIFT_PRICES = {
  morningkiss: 50, goodnight: 50, missyou: 80, bestie: 120, mom: 250, dad: 250,
  iloveyou: 300, darling: 500, newyear: 1000, festival: 2500, pride: 5000,
};
const KEYS = Object.keys(GIFT_PRICES);

// names follow the order of GIFT_PRICES; `extra` are country-specific bonuses [key, name, price].
const make = (cc, name, flag, hello, names, extra = []) => ({
  cc, name, flag, hello,
  gifts: [...KEYS.map((k, i) => [k, names[i], GIFT_PRICES[k]]), ...extra],
});

export const COUNTRY_ROOMS = [
  make('NP', 'Nepal', '🇳🇵', 'Namaste! Nepali sathi haru ko official adda.', ['Subha Bihani Chumban', 'Subha Ratri', 'Timro Yaad Aayo', 'Mero Jigri', 'Ama Lai Maya', 'Buwa Lai Maya', 'Ma Timilai Maya Garchu', 'Meri Maya', 'Naya Barsha Ko Subhakamana', 'Subha Dashain', 'Jay Nepal']),
  make('IN', 'India', '🇮🇳', 'Namaste! Official adda for India.', ['Suprabhat Pappi', 'Shubh Ratri', 'Teri Yaad Aayi', 'Jigri Dost', 'Maa Ka Pyaar', 'Papa Ka Pyaar', 'Main Tumse Pyar Karta Hoon', 'Meri Jaan', 'Naya Saal Mubarak', 'Shubh Deepawali', 'Jai Hind']),
  make('ID', 'Indonesia', '🇮🇩', 'Halo! Tempat ngobrol resmi Indonesia.', ['Ciuman Pagi', 'Selamat Malam', 'Kangen Kamu', 'Sahabat Sejati', 'Cinta Ibu', 'Cinta Ayah', 'Aku Cinta Kamu', 'Kesayanganku', 'Selamat Tahun Baru', 'Selamat Lebaran', 'Indonesia Jaya'], [['sayang', 'Aku Sayang Kamu', 400]]),
  make('BD', 'Bangladesh', '🇧🇩', 'Assalamu Alaikum! Official adda for Bangladesh.', ['Shokaler Chumu', 'Shubho Ratri', 'Tomake Miss Kori', 'Praner Bondhu', 'Ma Ke Bhalobashi', 'Baba Ke Bhalobashi', 'Ami Tomake Bhalobashi', 'Amar Jaan', 'Shubho Noboborsho', 'Eid Mubarak', 'Joy Bangla']),
  make('PK', 'Pakistan', '🇵🇰', 'Assalamu Alaikum! Official adda for Pakistan.', ['Subah Bakhair', 'Shab Bakhair', 'Aap Ki Yaad Aayi', 'Jigri Yaar', 'Ammi Se Pyar', 'Abbu Se Pyar', 'Mujhe Tum Se Mohabbat Hai', 'Meri Jaan', 'Naya Saal Mubarak', 'Eid Mubarak', 'Pakistan Zindabad']),
  make('LK', 'Sri Lanka', '🇱🇰', 'Ayubowan! Official room for Sri Lanka.', ['Suba Udaasanak', 'Suba Rathriyak', 'Oyawa Mathak Wenawa', 'Hoda Yaluwa', 'Ammata Adarei', 'Thaththata Adarei', 'Mama Oyata Adarei', 'Mage Raththaran', 'Suba Aluth Avuruddak', 'Suba Vesak', 'Jaya Sri Lanka']),
  make('MY', 'Malaysia', '🇲🇾', 'Apa khabar! Bilik rasmi Malaysia.', ['Kucupan Pagi', 'Selamat Malam', 'Rindu Awak', 'Kawan Baik', 'Sayang Mak', 'Sayang Ayah', 'Saya Cintakan Awak', 'Buah Hatiku', 'Selamat Tahun Baru', 'Selamat Hari Raya', 'Malaysia Boleh']),
  make('PH', 'Philippines', '🇵🇭', 'Kumusta! Official tambayan ng Pilipinas.', ['Halik sa Umaga', 'Magandang Gabi', 'Miss Na Kita', 'Matalik na Kaibigan', 'Mahal Kita Nanay', 'Mahal Kita Tatay', 'Mahal Kita', 'Aking Sinta', 'Manigong Bagong Taon', 'Maligayang Pasko', 'Mabuhay Pilipinas']),
  make('MV', 'Maldives', '🇲🇻', 'Assalaamu Alaikum! Official room for Maldives.', ['Hendhunu Bos', 'Baajjaveri Reyeh', 'Handhaan Vey', 'Ragalhu Rahumaiytheriya', 'Mammaa Dhekey Loabi', 'Bappa Dhekey Loabi', 'Aharen Loabivey', 'Mage Loabi', 'Ufaaveri Aa Aharakah', 'Eid Mubarak', 'Dhivehi Raajje']),
  make('MZ', 'Mozambique', '🇲🇿', 'Olá! Sala oficial de Moçambique.', ['Beijo de Bom Dia', 'Boa Noite', 'Saudades Tuas', 'Melhor Amigo', 'Amo-te Mãe', 'Amo-te Pai', 'Eu Te Amo', 'Meu Amor', 'Feliz Ano Novo', 'Boas Festas', 'Viva Moçambique']),
];

export const roomSlug = (cc) => `country-${cc.toLowerCase()}`;
export const giftCode = (cc, key) => `${cc.toLowerCase()}_${key}`;

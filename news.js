// Haber toplayıcı: RSS kaynakları. Liste panelden değişir (settings.news.feeds), boşsa aşağıdaki varsayılanlar.
// Klinik ekranı için süzülür: siyaset, suç, ölüm, savaş vb. haberler elenir. Her haber tek cümle + kaynak.
'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_FEEDS = [
  { src: 'BBC Türkçe', url: 'https://feeds.bbci.co.uk/turkce/rss.xml', cat: 'auto', foreign: true },
  { src: 'DW Türkçe', url: 'https://rss.dw.com/xml/rss-tur-all', cat: 'auto', foreign: true },
  { src: 'Anadolu Ajansı', url: 'https://www.aa.com.tr/tr/rss/default?cat=guncel', cat: 'auto' },
  { src: 'NTV', url: 'https://www.ntv.com.tr/dunya.rss', cat: 'Dünya' },
  { src: 'TRT Haber', url: 'https://www.trthaber.com/bilim_teknoloji_articles.rss', cat: 'Bilim' },
];
// İngilizce ekran: yalnızca dünya haberleri
const RSS_EN = [
  { src: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', cat: 'World', lang: 'en' },
  { src: 'BBC News', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', cat: 'Science', lang: 'en' },
  { src: 'BBC News', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', cat: 'Technology', lang: 'en' },
  { src: 'BBC News', url: 'https://feeds.bbci.co.uk/news/health/rss.xml', cat: 'Health', lang: 'en' },
  { src: 'DW', url: 'https://rss.dw.com/rdf/rss-en-all', cat: 'World', lang: 'en' },
  { src: 'The Guardian', url: 'https://www.theguardian.com/world/rss', cat: 'World', lang: 'en' },
];
const MAX_AGE = 36 * 3600e3;

// Klinikte gösterilmeyecek konular (küçük harf, Türkçe). Metin: kelime başından eşleşir; RegExp: istisnası olan kök ya da tam kelime.
const WORD_END = '(?![\\p{L}\\p{N}])';
const BLOCK = new RegExp([
  'soruştur', 'gözaltı', 'tutukla', 'tutuklu', 'iddianame', 'mahkeme', 'dava', 'hapis', 'cezaevi', 'ifade ver', 'yargıtay', 'kayyum', 'butlan',
  'chp', 'ak parti', 'akp', 'mhp', 'dem parti', 'iyi parti', 'erdoğan', 'bahçeli', 'özgür özel', 'imamoğlu', 'kılıçdaroğlu', 'muhalefet', 'milletvekili', 'tbmm', 'meclis', 'seçim', 'sandık', 'cumhuriyetçi', 'demokrat', 'trump', 'putin', 'netanyahu', 'kongre', 'parti',
  'başbakan', 'bakan', 'bakanlığ', 'hükümet', /vali(?!d)/, 'belediye başkan', 'abd başkan', 'büyükelçi', 'kabine', /prens(?!ip)/,
  'öldü', 'ölü', 'ölüm', 'hayatını kaybet', 'hayatını kaybed', 'yaşamını yitir', 'can kayb', 'can ver', 'vefat', 'cinayet', 'katliam', 'öldür', 'ceset', 'cesed', 'cenaze', 'şehit', 'intihar', 'yaralı', 'yaralan', 'şiddet', /idam(?!e)/, 'boğul',
  new RegExp('kaza' + WORD_END), 'kazada', 'kazası', 'kazaya', 'kazalar', 'saldırı', 'savaş', 'bomba', 'patlama', 'enkaz', 'füze', 'terör', 'silah', 'bıçak', 'çatışma', 'operasyon', 'asker', 'ordu',
  'pkk', 'öcalan', 'imralı', 'deaş', 'işid', 'ışid', 'husi', 'hizbullah', 'zanlı', 'şüpheli', 'firari', 'suç', 'tehdit', 'tehdid', 'çelik kubbe', 'siha', 'roketsan', 'tusaş',
  'siyasi', 'cumhurbaşkan', 'iletişim başkan', 'sınır dışı', 'tahliye', 'ev hapsi', 'polis', 'senatör', 'eylem', 'kuşatma', 'denizaltı', 'savunma sanayi', 'aselsan', 'dışişleri', 'risk uyarısı', 'nato', 'sığınmacı', 'göçmen',
  'gazze', 'israil', 'hamas', 'ukrayna', 'rusya', 'iran', 'deprem', 'yangın', 'heyelan', new RegExp('(?:sel|sele|seli|selde|selden)' + WORD_END), 'seller', 'taciz', 'istismar', 'tecavüz', 'uyuşturucu', 'kaçak', 'rehin', 'darbe', 'protesto',
  new RegExp('gösteri' + WORD_END), 'gösteriler', 'gösterici', 'grev', 'iflas', 'kriz', 'çöküş',
].map(w => '(?<![\\p{L}\\p{N}])' + (w instanceof RegExp ? w.source : w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('|'), 'u');
// Ekrana çıkamayacak sözler ve içeriksiz tanıtım haberleri
const BANNED = /(?<![\p{L}\p{N}])(?:uzman|en iyi|garanti|free(?![\p{L}\p{N}]))/u;
const TEASER = /^bir bakışta|\d+ saniyelik özet|günün gelişmeleri\.?$|^abone ol/u;

// Kategori: önce Türkiye, sonra yabancı ipuçları. Diğer anlamı olan il adları yalnızca ek almış halde (Van'da) sayılır.
const CITIES = 'adana adıyaman afyon aksaray amasya ankara antalya ardahan artvin aydın balıkesir bartın bayburt bilecik bingöl bitlis bolu burdur bursa çanakkale çankırı çorum denizli diyarbakır düzce edirne elazığ erzincan erzurum eskişehir gaziantep giresun gümüşhane hakkari hatay ığdır ısparta istanbul izmir kahramanmaraş karabük karaman kars kastamonu kayseri kırıkkale kırklareli kırşehir kilis kocaeli konya kütahya malatya manisa mardin mersin muğla muş nevşehir niğde osmaniye rize sakarya samsun siirt sinop sivas şanlıurfa şırnak tekirdağ trabzon tunceli uşak yalova yozgat zonguldak'.split(' ');
const TR_HINT = new RegExp(`(?<![\\p{L}\\p{N}])(?:türkiye|türk(?!men)|tbmm|yök|tcmb|tüik|galatasaray|fenerbahçe|beşiktaş|trabzonspor|süper lig|(?:${CITIES.join('|')})${WORD_END}|(?:ağrı|batman|ordu|tokat|van)['’])`, 'u');
const WORLD_STEM = 'abd amerika almanya alman ingiltere ingiliz fransa fransız italya italyan ispanya ispanyol portekiz hollanda belçika isveç norveç danimarka finlandiya avusturya isviçre polonya yunan bulgaristan romanya macaristan sırbistan hırvatistan arnavutluk ukrayna rusya belarus gürcistan ermenistan azerbaycan kazakistan özbekistan türkmen kırgız afganistan pakistan hindistan bangladeş japon tayland vietnam endonezya malezya filipinler singapur avustralya kanada meksika brezilya arjantin kolombiya venezuela nijerya suudi katar kuveyt yemen irak lübnan ürdün filistin gazze israil suriye gazprom nasa washington londra berlin moskova tokyo pekin'.split(' ');
const WORLD_WORD = 'çin çinli rus ruslar fas mısır küba kore koreli iran iranlı şili tunus libya sudan kenya bae ab bm euro'.split(' ');
const WORLD_HINT = new RegExp(`(?<![\\p{L}\\p{N}])(?:${WORLD_STEM.join('|')}|(?:${WORLD_WORD.join('|')})${WORD_END}|güney kore|kuzey kore|güney afrika|yeni zelanda|new york|hollywood|birleşmiş milletler|avrupa birliği|küresel)`, 'u');

// İngilizce haberler için aynı süzgeç (kelime başından eşleşir)
const BLOCK_EN = new RegExp('(?<![a-z0-9])(?:' + [
  'investigat', 'arrest', 'detain', 'indict', 'court', 'trial', 'lawsuit', 'sue[sd]?\\b', 'jail', 'prison', 'sentenc', 'convict', 'verdict', 'judge', 'custody',
  'election', 'vote', 'voting', 'ballot', 'parliament', 'senate', 'senator', 'congress', 'minister', 'president', 'government', 'opposition', 'politic', 'party\\b', 'republican', 'democrat', 'trump', 'biden', 'putin', 'netanyahu', 'erdogan', 'zelensk', 'white house', 'kremlin', 'ambassador', 'diplomat', 'sanction', 'tariff', 'prince\\b', 'king\\b', 'royal',
  'dead', 'death', 'dies?\\b', 'died', 'dying', 'kill', 'murder', 'massacre', 'body\\b', 'bodies', 'funeral', 'suicide', 'injur', 'wound', 'violen', 'execut', 'drown', 'victim', 'fatal', 'stab', 'shot\\b', 'shoot', 'gun', 'corpse', 'grave',
  'crash', 'accident', 'attack', 'war\\b', 'wars\\b', 'warfare', 'bomb', 'blast', 'explosi', 'missile', 'terror', 'weapon', 'clash', 'troops', 'soldier', 'army', 'military', 'militant', 'rebel', 'strike', 'drone', 'nuclear', 'hostage', 'ceasefire', 'invasi', 'conflict', 'airstrike', 'nato',
  'suspect', 'fugitive', 'crime', 'criminal', 'threat', 'police', 'fraud', 'scandal', 'corrupt', 'abuse', 'assault', 'rape', 'harass', 'traffick', 'drug', 'smuggl', 'kidnap', 'coup', 'protest', 'riot', 'unrest', 'refugee', 'migrant', 'asylum', 'deport', 'immigra',
  'gaza', 'israel', 'hamas', 'hezbollah', 'houthi', 'ukrain', 'russia', 'iran', 'syria', 'taliban', 'isis', 'sudan',
  'earthquake', 'quake', 'wildfire', 'fire\\b', 'fires\\b', 'flood', 'landslide', 'hurricane', 'typhoon', 'cyclone', 'storm', 'tsunami', 'disaster', 'outbreak', 'epidemic', 'pandemic', 'cancer', 'tumou?r', 'famine', 'starv',
  'abusi', 'offensive', 'attorney', 'legal battle', 'job loss', 'exile', 'disgrac', 'apologi', 'authoritarian', 'shortage', 'fined', 'flu\\b', 'virus', 'infect', 'disease', 'religio', 'lesbian', 'gay\\b',
  'bankrupt', 'crisis', 'collapse', 'recession', 'layoff', 'racis', 'sex', 'porn', 'nazi', 'genocide', 'slave', 'torture', 'emergency', 'evacuat', 'rescue', 'missing', 'surviv',
].join('|') + ')');
const BANNED_EN = /(?<![a-z0-9])(?:expert|best|guarantee|free)(?![a-z0-9])/;
const TEASER_EN = /^(?:watch|listen|live|in pictures|quiz|video)\b|\bnewsletter\b|^sign up|what we know|\?$/;

const lower = (s, lang) => (lang === 'en' ? s.toLowerCase() : s.toLocaleLowerCase('tr'));
function category(title, text, foreign) {
  const s = lower(`${title} ${text}`);
  if (TR_HINT.test(s)) return 'Türkiye';
  if (WORLD_HINT.test(s)) return 'Dünya'; // "milli" yabancı takımlar için de geçer, bu yüzden sonra bakılır
  return foreign && !/(?<![\p{L}\p{N}])milli/u.test(s) ? 'Dünya' : 'Türkiye';
}

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', hellip: '…', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–' };
const decodeEnt = s => s.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, dec, hex, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? all;
  const n = dec ? +dec : parseInt(hex, 16);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
});
const stripTags = s => s.replace(/<\/?[a-z!][^>]*>/gi, ' ');
// Atom içerikleri kaçışlı HTML olabilir (&lt;p&gt;), o yüzden etiketler çözümden sonra da temizlenir
const decode = s => decodeEnt(stripTags(decodeEnt(stripTags(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))))).replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`).exec(x); return m ? decode(m[1]) : ''; };

// Tek, okunur cümle: açıklamanın ilk cümlesi kısa ve tamsa o, değilse başlık.
// Sıra sayısı (77. Uluslararası), unvan (Prof. Dr.) ve baş harf (A. Yılmaz) cümle sonu sayılmaz.
const ABBR = 'Prof|Dr|Doç|Av|Op|Uzm|vb|vs|St|No|Sn';
const SENTENCE_END = new RegExp(`(?<=[.!?])(?<!\\p{N}\\.)(?<!(?<![\\p{L}\\p{N}])(?:${ABBR})\\.)(?<!(?<![\\p{L}\\p{N}])\\p{Lu}\\.)\\s+(?=[\\p{Lu}\\p{N}"“‘'])`, 'u');
const CUT_OFF = new RegExp(`(?:^|\\s)(?:\\d+|${ABBR})\\.$`, 'u');
function sentence(title, desc) {
  const first = (desc || '').split(SENTENCE_END)[0].trim();
  // "Şirketin…", "Bu…", "Açıklamada…" gibi başlıksız anlaşılmayan cümleler yerine başlık
  const vague = /^(şirketin|şirket|bu |bunun|söz konusu|açıklamada|konuya|kendisi|ayrıca|öte yandan|bununla|it |its |this |these |that |he |she |they |his |her |their |but |and |meanwhile|however)/i.test(first.toLocaleLowerCase('tr'));
  if (!vague && first.length >= 40 && first.length <= 160 && /[.!?]$/.test(first) && !CUT_OFF.test(first)) return first;
  const t = title.trim();
  return t.length <= 130 ? t : '';
}

// Haberin küçük görseli: media:thumbnail, media:content, enclosure, <image>, son çare içerikteki ilk gerçek <img>
const attr = (s, n) => { const m = new RegExp(`(?<![\\w:-])${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(s); return m ? m[1] ?? m[2] : ''; };
const PIXEL = /feedburner|pixel|tracking|\/~r\/|\.gif(?:\?|$)/i;
const TINY = /(?<![\w-])(?:width|height)\s*=\s*["']?[01](?:px)?["']?(?=[\s/>])/i;
function thumb(it) {
  const tags = (s, re) => [...s.matchAll(re)].map(m => m[0]);
  const isImage = t => /^image\//i.test(attr(t, 'type')) || /^image$/i.test(attr(t, 'medium'));
  const isVideo = t => /^(?:video|audio)/i.test(attr(t, 'type') || attr(t, 'medium'));
  const found = [
    ...tags(it, /<media:thumbnail\b[^>]*>/gi).map(t => attr(t, 'url')),
    ...tags(it, /<media:content\b[^>]*>/gi).filter(t => isImage(t) || (!isVideo(t) && /\.(?:jpe?g|png|webp)/i.test(attr(t, 'url')))).map(t => attr(t, 'url')),
    ...tags(it, /<enclosure\b[^>]*>/gi).filter(isImage).map(t => attr(t, 'url')),
    /<image>\s*(?:<!\[CDATA\[)?\s*(https?:\/\/[^<\s\]]+)/i.exec(it)?.[1],
    ...tags(decodeEnt(it), /<img\b[^>]*>/gi).filter(t => !TINY.test(t)).map(t => attr(t, 'src')).filter(u => !PIXEL.test(u)),
  ];
  for (const raw of found) {
    const u = decodeEnt(raw || '').trim();
    if (/^https?:\/\//i.test(u)) return u;
  }
  return '';
}

// Kaynak anlık yanıt vermezse (ağ kesintisi, 5xx) iki kez daha denenir; tek seferlik hata panele yansımaz
async function fetchText(url, tries = 3) {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TVSignage/1.0)', Accept: 'application/rss+xml, application/xml, text/xml, */*' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${r.status}`);
      return await r.text();
    } catch (e) {
      if (k >= tries) throw e;
      await new Promise(ok => setTimeout(ok, 1500 * k));
    }
  }
}

// RSS (<item>) ve Atom (<entry>). Tarihi okunamayan haber at=null olur ve pick() tarafından elenir.
function parseFeed(xml, s) {
  const items = xml.split(/<(?:item|entry)[\s>]/).slice(1).map(raw => {
    const it = raw.split(/<\/(?:item|entry)>/)[0];
    const title = tag(it, 'title'), desc = tag(it, 'description') || tag(it, 'summary') || tag(it, 'content');
    const at = Date.parse(tag(it, 'pubDate') || tag(it, 'dc:date') || tag(it, 'published') || tag(it, 'updated')) || null;
    const t = sentence(title, desc);
    return { t, src: s.src, cat: s.cat === 'auto' ? category(title, t, s.foreign) : s.cat, at, key: title, img: thumb(it) };
  });
  if (!items.length) throw new Error('0 haber'); // format değişirse sessizce susmasın
  return items;
}
const fromRss = async s => parseFeed(await fetchText(s.url), s);

// Net bilgi süzgeci: soru, merak uyandırma ve yarım başlık elenir; "kim ne yaptı, ne oldu" diyen tam cümle kalır.
// Dönüş: -1 = ekrana çıkmaz, 0+ = puan (rakam içeren ve tam cümle olan haber öne alınır).
const BAIT_TR = /(?<![\p{L}\p{N}])(?:kimse|herkes|işte|bakın|şok|flaş|bomba|olay oldu|gündem oldu|viral|sosyal medya|şaşırt|şaşkın|görenler|duyanlar|inanılmaz|inanamayacak|ortalık|tepki çek|dikkat çek|gözler|merak|sır(?:rı)?(?![\p{L}])|peki|nedir|nasıl|neden|niçin|kimdir|hangi|ne zaman|ne kadar|ne oldu|kaç(?![\p{L}])|mercek|masada|perde arkası|izle|video|canlı|son dakika|detaylar|ayrıntılar|o an|o isim|bu sözler|bu görüntü|dedi|diyor|iddia|söyledi|konuştu|yorumladı|değerlendirdi|sitem|çağrı|mesaj)/u;
const BAIT_EN = /(?<![a-z0-9])(?:here's|here is|what to know|what we know|everything you|you need|this is|the story|inside|meet the|why|how|who is|what is|what's|could|should|may be|might|opinion|analysis|explained|revealed|secret|shock|stunning|you won't|watch|listen|says|said|claims|warns|urges|calls for|tells|told|asks)(?![a-z0-9])/;
// Türkçe cümle yüklemle biter: çıktı, açıkladı, artıyor, olacak, başlamış, edildi...
const VERB_END_TR = /(?:[dt][ıiuü]|[dt][ıiuü]r|[dt][ıiuü]lar|[dt][ıiuü]ler|[ıiuü]yor|[ae]c[ae]k|m[ıiuü]ş|[dt][ıiuü]k)$/u;
function quality(n, lang) {
  const raw = (n.t || '').trim(), t = lower(raw, lang).replace(/[.!…"”’'\s]+$/u, '');
  if (!t || /[?…]|\.\.\./.test(raw) || /:\s/.test(raw)) return -1; // soru, üç nokta, "X: Y" alıntı başlığı
  if (/["“”«»][^"“”«»]*(?:\s+[^"“”«»\s]+){3,}["“”«»]/u.test(raw)) return -1; // tırnak içinde 4+ kelime: birinin sözü, haber cümlesi değil
  if (/^\p{Ll}/u.test(raw) || (raw.match(/"/g) || []).length % 2 || (raw.match(/“/g) || []).length !== (raw.match(/”/g) || []).length) return -1; // yarım cümle: küçük harfle başlar ya da tırnak kapanmaz
  const words = t.split(/\s+/);
  if (words.length < 6) return -1; // çok kısa başlık bilgi vermez
  if (lang === 'en') {
    if (BAIT_EN.test(t) || /^(?:is|are|was|were|can|will|do|does|did|has|have)\s/.test(t)) return -1;
  } else {
    if (BAIT_TR.test(t) || /\sm[ıiuü]$/u.test(t) || !VERB_END_TR.test(words.at(-1))) return -1;
  }
  return (/\p{N}/u.test(raw) ? 2 : 0) + (/[.]$/.test(raw) ? 1 : 0);
}

const fresh = n => Date.now() - n.at <= MAX_AGE;
const unfit = (n, lang) => {
  const t = lower(n.t, lang), key = lower(n.key || '', lang), all = `${t} ${key}`;
  if (lang === 'en') return BLOCK_EN.test(all) || BANNED_EN.test(all) || TEASER_EN.test(t) || TEASER_EN.test(key);
  return BLOCK.test(all) || BANNED.test(all) || TEASER.test(t) || TEASER.test(key);
};
const noDash = t => t.replace(/(\d)\s*[—–]\s*(?=\d)/g, '$1-').replace(/\s*[—–]\s*/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '');

function pick(all, lang) {
  const seen = new Set();
  const ok = all.map(n => ({ ...n, t: noDash(n.t || '') })).filter(n => {
    if (!n.t || !n.at || !fresh(n) || unfit(n, lang)) return false;
    n.q = quality(n, lang);
    if (n.q < 0) return false;
    const k = lower(n.t, lang).replace(/[^a-zçğıöşü0-9]/g, '').slice(0, 40);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).sort((a, b) => (b.at + b.q * 3 * 3600e3) - (a.at + a.q * 3 * 3600e3));
  // kategorileri sırayla karıştır: Türkiye, Dünya, Ekonomi, Bilim…
  const by = {};
  for (const n of ok) (by[n.cat] ||= []).push(n);
  const out = [], cats = Object.keys(by);
  while (out.length < 30 && cats.some(c => by[c].length)) for (const c of cats) if (by[c].length && out.length < 30) out.push(by[c].shift());
  return out.map(({ t, src, cat, at, img }) => (img ? { t, src, cat, at, img } : { t, src, cat, at }));
}

// Panelden gelen liste: sadece http(s), en çok 20 kaynak
const cleanFeeds = list => (Array.isArray(list) ? list : [])
  .filter(f => f && /^https?:\/\//i.test(f.url || '')).slice(0, 20)
  .map(f => ({ src: String(f.src || new URL(f.url).hostname).slice(0, 40), url: f.url, cat: f.cat || 'auto', foreign: !!f.foreign }));

// extra: kuruluma özel ek haber kaynağı, [{ t, src, cat, at, key, img }] döndürür (bkz. yerel.js)
function start(dataDir, onUpdate, getFeeds, extra) {
  const file = path.join(dataDir, 'news.json');
  let cache = { updated: 0, items: [], errors: [], en: { updated: 0, items: [] } };
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache = { ...cache, ...c, errors: c.errors || [], items: (c.items || []).filter(n => fresh(n) && !unfit(n) && quality(n, 'tr') >= 0),
      en: { updated: c.en?.updated || 0, items: (c.en?.items || []).filter(n => fresh(n) && !unfit(n, 'en') && quality(n, 'en') >= 0) } };
  } catch {}
  async function run() {
    const errors = [], all = [];
    const feeds = cleanFeeds(getFeeds && getFeeds());
    const RSS = feeds.length ? feeds : DEFAULT_FEEDS;
    const res = await Promise.allSettled(RSS.map(fromRss));
    res.forEach((r, k) => r.status === 'fulfilled' ? all.push(...r.value) : errors.push(`${RSS[k].src}: ${r.reason?.name === 'TimeoutError' ? 'zaman aşımı' : r.reason?.message}`));
    if (extra) try { all.push(...await extra()); } catch (e) { errors.push('Ek kaynak: ' + e.message); }
    const enAll = [];
    const resEn = await Promise.allSettled(RSS_EN.map(fromRss));
    resEn.forEach((r, k) => r.status === 'fulfilled' ? enAll.push(...r.value) : errors.push(`${RSS_EN[k].src} (EN): ${r.reason?.name === 'TimeoutError' ? 'zaman aşımı' : r.reason?.message}`));
    const enItems = pick(enAll, 'en');
    const en = enItems.length ? { updated: Date.now(), items: enItems } : cache.en;
    const items = pick(all);
    if (items.length || enItems.length) {
      cache = items.length ? { updated: Date.now(), items, errors, en } : { ...cache, errors, en };
      fs.writeFileSync(file, JSON.stringify(cache));
      onUpdate && onUpdate();
    } else cache.errors = errors;
    if (errors.length) console.warn('Haber kaynak hatası:', errors.join(' | '));
  }
  run().catch(e => console.warn('Haber:', e.message));
  setInterval(() => run().catch(e => console.warn('Haber:', e.message)), 20 * 60e3);
  // Kaynaklar susarsa eski haber sonsuza dek ekranda kalmasın
  const get = lang => (lang === 'en' ? { updated: cache.en.updated, errors: cache.errors, items: cache.en.items.filter(fresh) } : { ...cache, items: cache.items.filter(fresh) });
  get.refresh = () => run().catch(e => console.warn('Haber:', e.message));
  return get;
}

module.exports = { start, cleanFeeds, DEFAULT_FEEDS, pick, quality, RSS_EN, fromRss, unfit, parseFeed, sentence, thumb, category, decode, BLOCK, BANNED, TEASER };

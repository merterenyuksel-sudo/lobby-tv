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

const lower = s => s.toLocaleLowerCase('tr');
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
  const vague = /^(şirketin|şirket|bu |bunun|söz konusu|açıklamada|konuya|kendisi|ayrıca|öte yandan|bununla)/i.test(first.toLocaleLowerCase('tr'));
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

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 KlinikTV' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.text();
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

const fresh = n => Date.now() - n.at <= MAX_AGE;
const unfit = n => {
  const t = lower(n.t), key = lower(n.key || ''), all = `${t} ${key}`;
  return BLOCK.test(all) || BANNED.test(all) || TEASER.test(t) || TEASER.test(key);
};
const noDash = t => t.replace(/(\d)\s*[—–]\s*(?=\d)/g, '$1-').replace(/\s*[—–]\s*/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '');

function pick(all) {
  const seen = new Set();
  const ok = all.map(n => ({ ...n, t: noDash(n.t || '') })).filter(n => {
    if (!n.t || !n.at || !fresh(n) || unfit(n)) return false;
    const k = lower(n.t).replace(/[^a-zçğıöşü0-9]/g, '').slice(0, 40);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).sort((a, b) => b.at - a.at);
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

function start(dataDir, onUpdate, getFeeds) {
  const file = path.join(dataDir, 'news.json');
  let cache = { updated: 0, items: [], errors: [] };
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache = { ...cache, ...c, errors: c.errors || [], items: (c.items || []).filter(n => fresh(n) && !unfit(n)) };
  } catch {}
  async function run() {
    const errors = [], all = [];
    const feeds = cleanFeeds(getFeeds && getFeeds());
    const RSS = feeds.length ? feeds : DEFAULT_FEEDS;
    const res = await Promise.allSettled(RSS.map(fromRss));
    res.forEach((r, k) => r.status === 'fulfilled' ? all.push(...r.value) : errors.push(`${RSS[k].src}: ${r.reason?.name === 'TimeoutError' ? 'zaman aşımı' : r.reason?.message}`));
    const items = pick(all);
    if (items.length) {
      cache = { updated: Date.now(), items, errors };
      fs.writeFileSync(file, JSON.stringify(cache));
      onUpdate && onUpdate();
    } else cache.errors = errors;
    if (errors.length) console.warn('Haber kaynak hatası:', errors.join(' | '));
  }
  run().catch(e => console.warn('Haber:', e.message));
  setInterval(() => run().catch(e => console.warn('Haber:', e.message)), 20 * 60e3);
  // Kaynaklar susarsa eski haber sonsuza dek ekranda kalmasın
  const get = () => ({ ...cache, items: cache.items.filter(fresh) });
  get.refresh = () => run().catch(e => console.warn('Haber:', e.message));
  return get;
}

module.exports = { start, cleanFeeds, DEFAULT_FEEDS, pick, parseFeed, sentence, thumb, category, decode, BLOCK, BANNED, TEASER };

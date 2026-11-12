// Haber süzgeci regresyon testi: node --test news.test.js
// Liste sadece büyür: ekranda görülen ya da kaçan her başlık buraya eklenir.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { pick, parseFeed, sentence, thumb, category, decode, BLOCK } = require('./news');

const now = Date.now();
const item = (t, extra = {}) => ({ t, src: 'x', cat: 'Türkiye', at: now - 3600e3, key: t, ...extra });
const shown = t => pick([item(t)]).length === 1;
const lower = s => s.toLocaleLowerCase('tr');

const LEAKED = [
  'Almanya Başbakanı Friedrich Merz açıklama yaptı',
  'Ermenistan Başbakanı Nikol Paşinyan Antalya\'ya geliyor',
  'İçişleri Bakanı Mustafa Çiftçi, Suudi Arabistan İçişleri Bakanı Prens ile görüştü',
  'İsveç hükümeti, kamu düzeni ve iç güvenliğe yönelik ciddi tehdit nedeniyle sınır kontrolü başlattı',
  'Öcalan\'ın İmralı\'da yeni yere geçişi',
  'Özdemir Bayraktar, vefatının beşinci yılında anılıyor',
  'Bakan Kacır: SİPER2 Çelik Kubbe için önemli adım',
  'Kişilerin siber zorbalığa karşılık vermesi suça dönüşebilir',
  'Bakan Bolat\'tan Nusaybin açıklaması: Suriye ile ticaret',
  'Hollanda\'da Batı Nil virüsünden hayatını kaybedenlerin sayısı 12\'ye yükseldi', 'Selde can kaybı artıyor', 'Ünlü oyuncu yaşamını yitirdi', 'Dağcı can verdi', 'Sanatçının vefatı', 'Köyde katliam', 'Nehirde ceset bulundu', 'Bulunan cesedi inceleniyor',
  'Aile içi şiddet raporu', 'İdam kararı', 'Heyelan yolu kapattı', 'Havuzda boğuldu', 'Fabrikada patlama', 'Enkaz kaldırılıyor',
  'PKK açıklaması', 'DEAŞ operasyonu', 'IŞİD üyeleri', 'Husi hareketi', 'Hizbullah lideri', 'Zanlı yakalandı', 'Şüpheli serbest', 'Firari hükümlü',
  'Başbakan konuştu', 'Hükümet yeni paketi açıkladı', 'Vali ziyaret etti', 'Belediye Başkanı müjdeyi verdi', 'ABD Başkanı Biden', 'Büyükelçi atandı', 'Kabine toplanıyor',
  'SİHA üretimi', 'Roketsan yeni ürün', 'TUSAŞ teslimat',
  'Kaza: sürücü kurtuldu', 'Sel, köyleri vurdu', 'Selde 4 kişi kayboldu', 'Bölgeyi sel', 'Gösteri: meydan doldu', 'Meydanda gösteri', 'Yolda kaza',
  'Kredi kartı borcu olanlara kritik uyarı: Uzman isim açıkladı', 'Uzmanlar aralık ayına işaret ediyor', 'Avrupa\'nın en iyi Noel pazarı',
  'Uçuş gecikmesi tazminatı: Avrupa\'nın en iyi ve en kötü havayolları', 'Garantili yatırım fırsatı', 'Free kargo dönemi',
  'Bir bakışta ekonomide günün gelişmeleri.', 'Türkiye ve dünya gündeminin 60 saniyelik özeti.', 'Abone olmak için tıklayın',
];
const KEPT = [
  'Türk bilim insanları Toroslar\'da yeni bir bitki türü keşfetti', 'Kış turizminde rezervasyonlar geçen yıla göre yüzde 12 arttı', 'Selin yeni albümünü bu hafta dinleyicilerle buluşturdu',
  'İki şirket arasında prensip anlaşması dün imzalandı', 'Sıcaklıklar hafta sonundan itibaren mevsim normallerine dönüyor', 'Filmin yeni gösterim tarihi yapımcı tarafından açıklandı',
];
// net bilgi vermeyen başlıklar: soru, merak uyandırma, alıntı, yarım başlık
const VAGUE = [
  'Doğu Akdeniz\'de Türk-Yunan kablo düğümü çözüldü mü', 'Raporu 6 ay boyunca kimse fark etmedi. Herkes genç yatırımcıyı konuşuyor', 'Türkiye\'nin Ay\'a ilk teması için hedef 2027',
  'BM Genel Sekreteri Guterres: Kontrolsüz metan kirliliği çağına son verelim', 'Musk, Nvidia Üst Yöneticisi Huang\'ı işe almanın onur olacağını söyledi', 'Sergi ziyaretçilerini bekliyor',
  've son Enflasyon Raporunu açıklayan TCMB Başkanı "2026 yıl sonu enflasyon tahminimizi yüzde 29,5 olarak güncelledik.',
  'TCMB Başkanı "2026 yıl sonu enflasyon tahminimizi yüzde 29,5 olarak güncelledik" açıklamasını yaptı',
];

test('sızan başlıklar elenir', () => { for (const t of LEAKED) assert.equal(shown(t), false, t); });
test('zararsız başlıklar geçer', () => { for (const t of KEPT) assert.equal(shown(t), true, t); });
test('net bilgi vermeyen başlıklar elenir', () => { for (const t of VAGUE) assert.equal(shown(t), false, t); });
test('BLOCK kökleri küçük harfle eşleşir', () => assert.ok(BLOCK.test(lower('BAŞBAKAN'))));

test('cümle bölme sıra sayısı ve unvanda kesmez', () => {
  const title = 'Kısa başlık';
  assert.equal(sentence(title, 'Türkiye\'nin ev sahipliğinde Antalya’da gerçekleştirilen 77. Uluslararası Astronotik Kongresi bugün başladı. İkinci cümle burada.'), 'Türkiye\'nin ev sahipliğinde Antalya’da gerçekleştirilen 77. Uluslararası Astronotik Kongresi bugün başladı.');
  assert.equal(sentence(title, 'Prof. Dr. Ayşe Yılmaz yeni araştırmanın sonuçlarını kongrede anlattı. Devamı var.'), 'Prof. Dr. Ayşe Yılmaz yeni araştırmanın sonuçlarını kongrede anlattı.');
  assert.equal(sentence(title, 'Sözleşmesi\'nin 31.'), title);
  assert.equal(sentence(title, 'Şirketin ihracatı geçen yıla göre yüzde on arttı ve rekor kırdı. 2027 hedefi açıklandı.'), title);
  assert.equal(sentence(title, 'Tarım ihracatı geçen yıla göre yüzde on arttı ve rekor kırdı. 2027 hedefi açıklandı.'), 'Tarım ihracatı geçen yıla göre yüzde on arttı ve rekor kırdı.');
});

test('kategori', () => {
  for (const [t, c, f] of [
    ['İsveç sınır kontrolünü uzattı', 'Dünya'], ['Portekiz futbolunun efsane ismi Cristiano Ronaldo, milli takım kariyerini noktaladı', 'Dünya'], ['UEFA maçında Freiburg, Almanya temsilcisi olarak Trabzonspor\'u yendi', 'Türkiye'], ['Laura Sides anlatıyor', 'Dünya', true],
    ['Yemen açıklarında gemi', 'Dünya'], ['Lübnan Cumhurbaşkanı konuştu', 'Dünya'], ['Fransa\'da grev', 'Dünya'],
    ['5. Göbeklitepe Uluslararası Film Festivali başladı', 'Türkiye'], ['Milli boksör Nurselen Yalgettekin Avrupa Şampiyonası finalinde', 'Türkiye'],
    ['Türkiye\'nin Avrupa Birliği\'nden vize beklentisi', 'Türkiye'], ['Interpol Mersin\'deki Çukurova Uluslararası Havalimanı', 'Türkiye'],
    ['Dünyaya gelen ikizler sevinç yarattı', 'Türkiye'], ['Van\'da kar yağışı', 'Türkiye'], ['Türkmenistan doğal gaz', 'Dünya'],
  ]) assert.equal(category(t, '', f), c, t);
});

test('Atom beslemesi ve boş besleme', () => {
  const d = new Date(now - 3600e3).toISOString();
  const xml = `<feed><title>x</title><entry><title>Tayland'da dev sıçan türü keşfedildi</title><summary type="html">&lt;p&gt;Araştırmacılar&amp;nbsp;Tayland ormanlarında yeni bir dev sıçan türü keşfetti.&lt;/p&gt;</summary><published>${d}</published></entry><entry><title>Tarihsiz</title></entry></feed>`;
  const items = parseFeed(xml, { src: 'NTV', cat: 'Dünya' });
  assert.equal(items.length, 2);
  assert.equal(items[0].t, 'Araştırmacılar Tayland ormanlarında yeni bir dev sıçan türü keşfetti.');
  assert.equal(items[1].at, null);
  assert.equal(pick(items).length, 1);
  assert.throws(() => parseFeed('<rss><channel></channel></rss>', { src: 'x', cat: 'Dünya' }), /0 haber/);
});

test('uzun çizgi ekrana çıkmaz', () => {
  assert.equal(pick([item('Tiyatroda yeni sezon — bilet satışları bugün başladı')])[0].t, 'Tiyatroda yeni sezon, bilet satışları bugün başladı');
  assert.equal(pick([item('Kitap fuarının 2026–2027 takvimi dün açıklandı')])[0].t, 'Kitap fuarının 2026-2027 takvimi dün açıklandı');
});

test('görsel', () => {
  assert.equal(thumb('<image>https://cdnuploads.aa.com.tr/a.jpg</image>'), 'https://cdnuploads.aa.com.tr/a.jpg');
  assert.equal(thumb(`<media:content url='https://x.co/resize?id=5&amp;w=1' type='image/jpeg'/>`), 'https://x.co/resize?id=5&w=1');
  assert.equal(thumb('<media:content url="https://x.co/resize?id=5" medium="image"/>'), 'https://x.co/resize?id=5');
  assert.equal(thumb('<media:content url="https://x.co/v.mp4" type="video/mp4"/>'), '');
  assert.equal(thumb('<description>&lt;img src="https://feeds.feedburner.com/~r/x/~4/pixel" width="1"&gt;&lt;img src="http://x.co/a.jpg"&gt;</description>'), 'http://x.co/a.jpg');
  assert.equal(thumb('<img src="https://x.co/p.gif"><img width="1" src="https://x.co/b.jpg"><img src="https://x.co/c.jpg?a=1&#38;b=2">'), 'https://x.co/c.jpg?a=1&b=2');
});

test('metin çözme', () => assert.equal(decode('<![CDATA[a&nbsp;b &#8217;c&#x2019; &lt;b&gt;d&lt;/b&gt;]]>'), 'a b ’c’ d'));

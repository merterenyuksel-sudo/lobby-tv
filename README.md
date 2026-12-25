# Lobby TV

Klinik, kuaför, kafe, mağaza: bekleme salonu olan her işletme için açık kaynak TV ekranı. Android TV'ye uygulama kurulur, ekran sunucundaki içeriği gösterir. Yazı, fotoğraf, müzik, logo ve tema tarayıcıdaki panelden değişir.

![Üç tema: Renk alanları, Tam kare, Açık galeri](docs/kapak.png)

## Üç tema

Temalar yalnızca renk değiştirmez, her birinin kendi yerleşimi, yazı tipi ve geçişi vardır. Aynı içerik üçünde de çalışır.

**Renk alanları:** büyük düz renk blokları, dev yazı. Fotoğraf az ya da zayıfsa en iyi seçim.

![Renk alanları](docs/tema-renk.png)

**Tam kare:** fotoğraf ekranı kaplar, yazı üstünde sakin durur. İyi mekân fotoğrafı ister.

![Tam kare](docs/tema-kare.png)

**Açık galeri:** beyaz zemin, siyah büyük yazı, dergi düzeni. Aydınlık salonda en rahat okunan.

![Açık galeri](docs/tema-galeri.png)

Her temada 4 hazır renk takımı var. Kendi marka rengini de seçebilirsin, yazı rengi zemine göre okunacak şekilde kendiliğinden ayarlanır.

### Temayı değiştirme

- **Panelden:** Görünüm sayfasında temayı seç, "Ekrana gönder" de. Bütün ekranlar geçer.
- **Kumandadan:** yukarı ya da aşağı tuşu tema ve dil menüsünü açar, sol ve sağ tuşu seçer. Bu seçim yalnızca o ekranda kalır. Panelden yeni tema gönderilince o geçerli olur.

![Panel, Görünüm sayfası](docs/panel.png)

## Neler var

- **Canlı önizleme:** değişikliği TV'ye göndermeden panelde görürsün. Taslak, geri alma ve son 100 sürüm saklanır.
- **Slayt türleri:** açılış, hizmet tanıtımı, duyuru, önce/sonra, yan yana vakalar, süreç, galeri, ekip, fotoğraf, video, haber, hava durumu.
- **Kırpılmayan önce/sonra:** fotoğraf kendi oranında gösterilir, etiket fotoğrafın dışında durur.
- **İki dil:** her yazının İngilizcesi girilebilir. İngilizce modda dünya haberleri gelir.
- **Net haberler:** RSS kaynaklarından gelir. Siyaset, suç, soru ve merak başlıkları süzülür.
- **Hava durumu:** Open-Meteo'dan gelir, anahtar gerekmez. Ekran güneşe, yağmura ve kara göre değişir.
- **Müzik:** yüklenen ses dosyası, radyo ya da YouTube adresi.
- **Ekran takibi:** hangi TV açık, hangi slaytta, hangi temada, panelden görülür.
- **Zayıf TV kutuları:** hareketler yalnızca konum ve saydamlıkla yapılır, bulanıklık filtresi yoktur.
- **Bağımlılık yok:** Node.js dışında paket ve veritabanı gerekmez.

![Panel, Ekran akışı](docs/panel-akis.png)

## Nasıl çalışır

```
Panel (tarayıcı) ──> Sunucu (Docker) ──> TV uygulaması (APK)
```

Sunucuyu her işletme kendisi çalıştırır. Bir sunucu birden çok TV'yi besler. Hiçbir veri bize gelmez.

## Kurulum

### 1. Sunucu

Docker kurulu bir bilgisayar veya sunucuda:

```bash
git clone https://github.com/merterenyuksel-sudo/lobby-tv.git
cd lobby-tv
docker compose up -d --build
docker compose logs lobby-tv
```

Logda panel şifresi yazar. Kendi şifreni vermek için `.env.example` dosyasını `.env` diye kopyalayıp `ADMIN_PASS` satırını doldur.

Panel: `http://SUNUCU-ADRESİ:8080/admin/` · Kullanıcı: `admin`

Docker olmadan: Node.js 22 ile `node server.js`.

### 2. TV

1. [Releases](https://github.com/merterenyuksel-sudo/lobby-tv/releases) sayfasından `LobbyTV.apk` indir.
2. TV'ye USB bellek veya "Send Files to TV" ile at, kur. Bilinmeyen kaynaklara izin gerekebilir.
3. Uygulama ilk açılışta sunucu adresini sorar: `SUNUCU-ADRESİ:8080` yaz.

Kurulu bir 1.x sürümü varsa yeni APK üstüne kurulur, adres ayarı kalır.

Ayar ekranına dönmek için kumandada Menü tuşuna veya 3 saniye içinde 5 kez geri tuşuna bas. TV açılınca kendiliğinden başlaması için kurulum ekranındaki "Açılış izni" düğmesinden izin ver (Android 10 ve üzeri).

| Tuş | Ne yapar |
|---|---|
| Yukarı, aşağı | Tema ve dil menüsünü açar, satır değiştirir |
| Sol, sağ | Menü açıkken seçer, kapalıyken slayt değiştirir |
| OK, oynat | Menüyü kapatır, müziği başlatır |
| Geri (5 kez), Menü | Kurulum ekranı |

### 3. Uzaktan erişim

İşletme dışından yönetmek için sunucu internetten erişilebilir olmalı:

| Yol | Zorluk | Not |
|---|---|---|
| Ucuz VPS + alan adı + Caddy/Traefik | Orta | En sağlam yol, HTTPS otomatik |
| İşletmedeki bilgisayar + Cloudflare Tunnel | Kolay | Bilgisayar açık kalmalı |
| İşletmedeki bilgisayar + Tailscale | Kolay | Sadece kendi cihazların erişir |

**Panel şifresi Basic Auth ile gider. İnternete açarken mutlaka HTTPS kullan.**

## İçerik yönetimi

- **Fotoğraf ekle/çıkar:** Panel > Fotoğraflar. Sürükle bırak, her konu için ayrı havuz.
- **Tema ve renk:** Panel > Görünüm.
- **Logo:** Panel > Marka. Şeffaf zeminli PNG kullan. Tek renkli logo zemine göre siyah ya da beyaz olur.
- **Hava durumu:** Marka sayfasında şehir ara, seç.
- **Haber kaynağı:** Panel > Alt yazı ve haber > Haber kaynakları. RSS adresi olan her site eklenebilir. Sağlık haberi için kendi alanındaki bir sitenin RSS adresini ekle. Süzgeç Türkçe kelime listesidir (`news.js`).

### Dışarıdan alt yazı gönderme

Randevu sistemi veya otomasyon alt şeride yazı gönderebilir. Anahtar sunucuda `data/.live-token` dosyasındadır.

```bash
curl -X POST https://ADRES/api/live \
  -H "Authorization: Bearer ANAHTAR" -H "Content-Type: application/json" \
  -d '{"label":"Duyuru","text":"Bugün 18.00 kapalıyız","ttl":120}'
```

## Hasta fotoğrafları ve yasal sorumluluk

- Yüklenen dosyalar ve içerik **şifresiz adresten** sunulur, çünkü TV bu adresten okur. Adresi bilen görebilir. Hastanın adını veya kimliğini gösteren dosya yükleme.
- Hasta görseli için açık, yazılı onay al. KVKK ve sağlık tanıtım mevzuatı senin sorumluluğundadır. Önce/sonra paylaşımı bazı ülkelerde kısıtlıdır, hukukçuna danış.
- Örnek önce/sonra ve ekip görselleri çizimdir. Örnek fotoğrafların kaynağı [player/demo/CREDITS.md](player/demo/CREDITS.md) dosyasındadır. Hepsini kendi görsellerinle değiştir.
- YouTube ve haber içeriklerinin kullanım koşulları ilgili kaynağa aittir.

## APK derleme

JDK 17 ve Android SDK (build-tools 34.0.0, platform 34) gerekir. Gradle gerekmez.

```bash
cd android && ./build.sh
```

İlk derlemede imza anahtarı `android/keystore/` içinde üretilir. Sakla: güncellemeler aynı anahtarla imzalanmalı.

## Geliştirme

```bash
PORT=8080 node server.js
node --test
```

İlk açılışta `content.default.json` kopyalanır. İçerik `data/`, yüklenenler `player/media/` altındadır, ikisi de git dışıdır.

### Yeni tema ekleme

Her tema `player/themes/<ad>/` içinde iki dosyadır: `theme.js` (yerleşim, renk takımları, geçiş) ve `theme.css`. Akış, veri, dil ve kumanda `player/engine.js` içindedir, tema bunlarla uğraşmaz. Yeni temayı `player/index.html` dosyasına ve panelde `admin/app.js` içindeki `LOOKS` listesine ekle. `node --test` iki listenin uyuştuğunu ve renklerin okunduğunu denetler.

### Kuruluma özel ekler

`server.js` yanında `yerel.js` adlı bir dosya varsa sunucu onu yükler. Ortak kodu değiştirmeden ek fotoğraf klasörü (`folders`), ek haber kaynağı (`news`) ve adres (`start`) eklenir. `/api/cams` adresini veren bir ek, "Canlı kamera" slaytını açar. Docker kullanıyorsan dosyayı `Dockerfile` içindeki ilk `COPY` satırına da ekle.

Paneldeki arayüz şu an Türkçedir. Çeviri katkılarına açığız.

## Lisans

Kod: [MIT](LICENSE). Yazı tipleri (Familjen Grotesk, Instrument Sans, Schibsted Grotesk) SIL Open Font License ile dağıtılır, metinleri `player/fonts/` içindedir. Örnek fotoğraflar MIT kapsamında değildir, bkz. [CREDITS.md](player/demo/CREDITS.md).

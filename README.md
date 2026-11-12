# Lobby TV

Klinik, kuaför, kafe, mağaza: her işletme için açık kaynak TV ekranı sistemi. Android TV'ye APK kurulur, ekran internetten gelen içeriği gösterir. Fotoğraf, yazı, müzik, logo ve renkler uzaktan, tarayıcıdaki panelden değişir.

![Ekran](docs/kapak.png)

## Neler var

- **Uzaktan yönetim:** panelden fotoğraf ekle/çıkar, slayt sırala, "Ekrana gönder" de. TV saniyeler içinde güncellenir.
- **İki dil:** her yazının İngilizcesi girilebilir, kumandada yukarı / aşağı tuşu ekranı İngilizceye çevirir. İngilizce modda dünya haberleri gelir.
- **Net haberler:** soru, merak başlığı ve yarım başlıklar elenir, tam cümle haberler kalır.
- **Açık ve koyu panel:** sol alttaki düğmeyle değişir.
- **Kendi markan:** klinik adı, logo, ikinci logo, varsayılan arka plan.
- **Tema:** 6 hazır renk teması ve serbest renk seçici.
- **Slayt türleri:** açılış, tedavi tanıtımı, önce/sonra, iyileşme süreci, doktor kartı, galeri, foto, video, haber, hava durumu.
- **Canlı veri:** RSS haberleri (siyaset, suç vb. otomatik süzülür), hava durumu (Open-Meteo, anahtar gerekmez).
- **Müzik:** yüklenen ses dosyası veya YouTube adresi.
- **Ekran takibi:** hangi TV açık, hangi slaytta, panelden görülür.
- **Geçmiş:** son 100 kayıt, tek tıkla geri alma.
- **Sıfır bağımlılık:** Node.js dışında paket yok, veritabanı yok.

![Panel](docs/panel.png)
![Bordo tema](docs/tema-bordo.png)

## Nasıl çalışır

```
Panel (tarayıcı) ──> Sunucu (Docker) ──> TV uygulaması (APK)
```

Sunucuyu her klinik kendisi çalıştırır. Bir sunucu birden çok TV'yi besler. Hiçbir veri bize gelmez.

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
3. Uygulama ilk açılışta adres sorar: `http://SUNUCU-ADRESİ:8080/` yaz.

Ayar ekranına dönmek için kumandada Menü tuşuna veya 3 saniye içinde 5 kez geri tuşuna bas. TV açılınca otomatik başlaması için Android 10 ve üzerinde "diğer uygulamaların üzerinde göster" izni gerekir.

### 3. Uzaktan erişim

Klinik dışından yönetmek için sunucu internetten erişilebilir olmalı:

| Yol | Zorluk | Not |
|---|---|---|
| Ucuz VPS + alan adı + Caddy/Traefik | Orta | En sağlam yol, HTTPS otomatik |
| Klinik bilgisayarı + Cloudflare Tunnel | Kolay | Bilgisayar açık kalmalı |
| Klinik bilgisayarı + Tailscale | Kolay | Sadece kendi cihazların erişir |

**Panel şifresi Basic Auth ile gider. İnternete açarken mutlaka HTTPS kullan.**

## İçerik yönetimi

- **Foto ekle/çıkar:** Panel > Fotoğraflar. Sürükle bırak, her prosedür için ayrı havuz.
- **Logo ve renk:** Panel > Marka ve tema. Şeffaf zeminli beyaz PNG logo en iyi sonucu verir.
- **Hava durumu:** Aynı sayfada şehir ara, seç.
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
- Örnek görseller (`player/demo`) gerçek değildir, kendi görsellerinle değiştir.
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
node --test news.test.js
```

İlk açılışta `content.default.json` kopyalanır. İçerik `data/`, yüklenenler `player/media/` altındadır, ikisi de git dışıdır.

Arayüz şu an Türkçedir. Çeviri katkılarına açığız.

## Lisans

[MIT](LICENSE)

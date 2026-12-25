// Lobby TV · sunucu (bağımlılık yok, Node 18+)
//   /            TV ekranı (player/)
//   /admin/      yönetim paneli (şifreli)
//   /api/content içerik (GET herkese, PUT şifreli)
//   /api/upload  foto/video yükleme (şifreli)
//   /api/events  TV'lere canlı "güncellendi" sinyali
//   /api/news    süzülmüş kısa haberler (RSS)
//   /api/live    dış sistemlerin gönderdiği alt şerit yazıları (GET herkese; POST/PUT/DELETE: Bearer token)
//   /api/session /api/history /api/media /api/screens /api/news/health  panel için (şifreli)
//   /api/beat    TV'lerin durum bildirimi (şifresiz, sadece bellekte)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream');
const news = require('./news');

const ROOT = __dirname;
const PLAYER = path.join(ROOT, 'player');
const ADMIN = path.join(ROOT, 'admin');
const DATA = path.join(ROOT, 'data');
const CONTENT = path.join(DATA, 'content.json');
const HISTORY = path.join(DATA, 'history');
const SCREENS = path.join(DATA, 'screens.json');
const MEDIA = path.join(PLAYER, 'media');
const PORT = +process.env.PORT || 8080;
const MAX_UPLOAD = 60 * 1024 * 1024;
const MAX_VIDEO = 2 * 1024 * 1024 * 1024; // 2 GB
const UPLOAD_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mp3', '.m4a', '.aac', '.ogg', '.wav']);
const BODY_IDLE = 60e3, UPLOAD_IDLE = 120e3; // gövde gönderimi bu kadar süre durursa bağlantı kesilir
// Kuruluma özel ekler: aynı klasörde yerel.js varsa yüklenir (ek fotoğraf klasörleri, haber kaynağı, kamera...)
const yerel = fs.existsSync(path.join(__dirname, 'yerel.js')) ? require('./yerel') : {};
const REALM = `Basic realm="${yerel.realm || 'Lobby TV'}", charset="UTF-8"`;
const EMPTY_CONTENT = { version: 0, settings: {}, pools: {}, slides: [] };
const MEDIA_ROOTS = [...new Set(['media', ...(yerel.folders || [['demo', 'Örnekler', ['demo']]]).flatMap(f => f[2]), 'img'])];
const KIND = {};
for (const e of ['.jpg', '.jpeg', '.png', '.webp']) KIND[e] = 'image';
for (const e of ['.mp4', '.webm', '.m4v']) KIND[e] = 'video';
for (const e of ['.mp3', '.m4a', '.aac', '.ogg', '.wav']) KIND[e] = 'audio';
const HISTORY_ID = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;

for (const d of [DATA, HISTORY, MEDIA]) fs.mkdirSync(d, { recursive: true });

// İlk açılış: örnek içerikle başla
const SEED = path.join(ROOT, 'content.default.json');
if (!fs.existsSync(CONTENT) && fs.existsSync(SEED)) fs.copyFileSync(SEED, CONTENT);
// 1.x sürümünün örnek görselleri 2.0'da yok: onları hâlâ kullanan içerik yeni örneklere geçer
const DEMO_NEW = { 'arka-plan': 'oturma', foto1: 'yaglar', foto2: 'salon', foto3: 'bitki', foto4: 'gerbera' };
try {
  const raw = fs.readFileSync(CONTENT, 'utf8');
  const next = raw.replace(/"demo\/(arka-plan|foto[1-4])\.jpg"/g, (_, k) => `"demo/${DEMO_NEW[k]}.jpg"`);
  if (next !== raw) fs.writeFileSync(CONTENT, next);
} catch (e) { /* içerik yoksa sunucu boş açılır */ }

// Admin şifresi: ADMIN_PASS ortam değişkeni, yoksa data/.admin-pass (ilk açılışta üretilir)
const USER = process.env.ADMIN_USER || 'admin';
let PASS = process.env.ADMIN_PASS;
if (!PASS) {
  const f = path.join(DATA, '.admin-pass');
  const first = !fs.existsSync(f);
  if (first) fs.writeFileSync(f, crypto.randomBytes(9).toString('base64url') + '\n', { mode: 0o600 });
  PASS = fs.readFileSync(f, 'utf8').trim();
  // Sadece ilk açılışta bir kez yazılır; sonra dosyadan okunur
  console.log(first ? `Panel kullanıcısı: ${USER}  ilk şifre: ${PASS}  (${f})` : `Panel şifresi: ${f} dosyasında`);
}

// Dış sistemler için anahtar (alt şerit): LIVE_TOKEN ya da data/.live-token
let LIVE_TOKEN = process.env.LIVE_TOKEN;
if (!LIVE_TOKEN) {
  const f = path.join(DATA, '.live-token');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(18).toString('base64url') + '\n', { mode: 0o600 });
  LIVE_TOKEN = fs.readFileSync(f, 'utf8').trim();
}
const LIVE = path.join(DATA, 'live.json');
const liveItems = () => { try { return JSON.parse(fs.readFileSync(LIVE, 'utf8')).filter(x => !x.until || x.until > Date.now()); } catch { return []; } };
function liveAuthed(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) { const a = Buffer.from(h.slice(7).trim()), b = Buffer.from(LIVE_TOKEN); return a.length === b.length && crypto.timingSafeEqual(a, b); }
  return authed(req);
}
function cleanLive(x) {
  const text = String(x?.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!text) return null;
  const ttl = Math.max(1, Math.min(60 * 24 * 30, +x.ttl || 60 * 24)); // dakika, varsayılan 1 gün
  return { id: String(x.id || crypto.randomBytes(4).toString('hex')).slice(0, 40), label: String(x.label || '').slice(0, 24), text, src: String(x.src || '').slice(0, 40), until: Date.now() + ttl * 60e3 };
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.m4v': 'video/mp4', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};

function authed(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const [u, ...p] = Buffer.from(h.slice(6), 'base64').toString().split(':');
  const a = Buffer.from(`${u}:${p.join(':')}`), b = Buffer.from(`${USER}:${PASS}`);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function deny(res) {
  res.writeHead(401, { 'WWW-Authenticate': REALM });
  res.end('Giriş gerekli');
}
function json(res, code, obj, extra = {}) {
  res.writeHead(code, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(obj));
}
const aborted = () => Object.assign(new Error('aborted'), { code: 'ABORTED' });
function readBody(req, limit) {
  return new Promise((ok, fail) => {
    if (+req.headers['content-length'] > limit) return fail(new Error('too large'));
    req.setTimeout(BODY_IDLE); // boşta kalan gövde soketi kapatır, 'close' ile buraya düşer
    let chunks = [], n = 0;
    req.on('data', c => {
      if (!chunks) return; // sınır aşıldı: gelen veri yanıt gidene kadar yutulur
      n += c.length;
      if (n > limit) { chunks = null; fail(new Error('too large')); } else chunks.push(c);
    });
    req.on('end', () => chunks && ok(Buffer.concat(chunks)));
    req.on('error', fail);
    req.on('close', () => { if (!req.complete) fail(aborted()); });
  });
}
function parseJson(buf, empty) {
  const s = buf.toString('utf8');
  if (empty !== undefined && !s.trim()) return { v: empty };
  try { return { v: JSON.parse(s) }; } catch { return null; }
}
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Tarayıcıdan gelen isteğin kaynağı: 'same', 'cross' ya da 'unknown' (tarayıcı dışı istemci)
function siteOf(req) {
  const sf = req.headers['sec-fetch-site'];
  if (sf) return sf === 'same-origin' ? 'same' : sf === 'none' ? 'unknown' : 'cross';
  const o = req.headers.origin;
  if (!o) return 'unknown';
  try { return new URL(o).host === req.headers.host ? 'same' : 'cross'; } catch { return 'cross'; }
}
// CSRF: tarayıcı Basic şifreyi kendiliğinden gönderir, başka siteden gelen yazma istekleri reddedilir
function forbidCross(req, res) {
  if (siteOf(req) !== 'cross') return false;
  json(res, 403, { error: 'Başka siteden gelen istek reddedildi' });
  return true;
}
function needJson(req, res) {
  if (siteOf(req) === 'same' || /^application\/json\b/i.test(req.headers['content-type'] || '')) return false;
  json(res, 415, { error: 'Content-Type: application/json gerekli' });
  return true;
}
function denied(req, res) {
  if (!authed(req)) { deny(res); return true; }
  return forbidCross(req, res);
}

// Dosyayı akıtır. Başlıklar dosya açıldıktan sonra yazılır, açılamayan dosya sunucuyu düşürmez.
function sendFile(res, file, range, code, head, onFail) {
  const rs = fs.createReadStream(file, range);
  rs.once('open', () => {
    if (res.destroyed) return rs.destroy(); // istemci dosya açılırken koptuysa pipeline hata fırlatır ve sunucu düşer
    res.writeHead(code, head);
    pipeline(rs, res, () => {});
  });
  rs.once('error', e => {
    if (res.headersSent) return res.destroy();
    if (onFail) return onFail(e);
    res.writeHead(e.code === 'ENOENT' ? 404 : 500);
    res.end();
  });
}

function serveStatic(res, base, rel, extraHeaders = {}) {
  let p;
  try { p = decodeURIComponent(rel); } catch { res.writeHead(400); return res.end(); }
  if (p.includes('\0')) { res.writeHead(400); return res.end(); }
  const file = path.normalize(path.join(base, p));
  if (!file.startsWith(base + path.sep) && file !== base) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) return serveStatic(res, base, path.join(p, 'index.html'), extraHeaders);
    if (err) { res.writeHead(404); return res.end('Yok'); }
    const ext = path.extname(file).toLowerCase();
    const cache = ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=86400';
    const head = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': cache, 'Accept-Ranges': 'bytes', ...extraHeaders };
    // Range: ses/video ileri sarma ve parça parça indirme için
    const m = /^bytes=(\d*)-(\d*)$/.exec(res.req.headers.range || '');
    if (m && (m[1] || m[2])) {
      let a = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (a > b || a >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      return sendFile(res, file, { start: a, end: b }, 206, { ...head, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
    }
    sendFile(res, file, undefined, 200, { ...head, 'Content-Length': st.size });
  });
}

// --- canlı güncelleme (Server-Sent Events) ---
const clients = new Set();
function broadcast(ev, data) {
  for (const r of clients) r.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
}
const newsFeeds = () => { try { return JSON.parse(fs.readFileSync(CONTENT, 'utf8')).settings?.news?.feeds; } catch { return null; } };
const getNews = news.start(DATA, () => broadcast('news', {}), newsFeeds, yerel.news);
const ek = yerel.start?.({ DATA, broadcast, json, authed, deny, serveStatic });
setInterval(() => { for (const r of clients) r.write(': ping\n\n'); }, 25000);

// Geçerliyse null, değilse sorunlu alanın yolu
function contentError(c) {
  if (!isObj(c)) return '$';
  if (!Array.isArray(c.slides)) return 'slides';
  if (!isObj(c.pools)) return 'pools';
  if (!isObj(c.settings)) return 'settings';
  for (let k = 0; k < c.slides.length; k++) {
    const s = c.slides[k];
    if (!isObj(s) || typeof s.type !== 'string') return `slides[${k}]`;
  }
  for (const [k, v] of Object.entries(c.pools)) if (!isObj(v) || !Array.isArray(v.items)) return `pools.${k}`;
  return null;
}
const readVersion = () => { try { return JSON.parse(fs.readFileSync(CONTENT, 'utf8')).version ?? 0; } catch { return 0; } };
let curVersion = readVersion();
const ifMatch = req => {
  const v = (req.headers['if-match'] || '').trim().replace(/^W\//, '').replace(/"/g, '').trim();
  return v === '' || v === '*' ? null : v;
};

// --- geçmiş ---
const historyMeta = new Map(); // id -> dosyadan bir kez çıkarılan özet
function historyItem(id) {
  let it = historyMeta.get(id);
  if (it) return it;
  let raw;
  try { raw = fs.readFileSync(path.join(HISTORY, `${id}.json`)); } catch { return null; }
  let d = null;
  try { d = JSON.parse(raw.toString('utf8')); } catch {}
  const slides = Array.isArray(d?.slides) ? d.slides : [], tracks = d?.settings?.music?.tracks;
  it = {
    id, at: Date.parse(id.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/, 'T$1:$2:$3.$4Z')), version: d?.version ?? null, bytes: raw.length,
    slides: slides.length, on: slides.filter(s => s?.on !== false).length,
    pools: isObj(d?.pools) ? Object.keys(d.pools).length : 0, tracks: Array.isArray(tracks) ? tracks.length : 0,
  };
  historyMeta.set(id, it);
  return it;
}
function historyList() {
  const ids = fs.readdirSync(HISTORY).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(id => HISTORY_ID.test(id)).sort().reverse();
  const live = new Set(ids);
  for (const id of historyMeta.keys()) if (!live.has(id)) historyMeta.delete(id);
  return ids.map(historyItem).filter(Boolean);
}

// --- medya kütüphanesi ---
async function mediaList() {
  const items = [];
  async function walk(root, dir) {
    let list;
    try { list = await fs.promises.readdir(path.join(PLAYER, dir), { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) { await walk(root, rel); continue; }
      const kind = KIND[path.extname(e.name).toLowerCase()];
      if (!e.isFile() || !kind) continue;
      try {
        const st = await fs.promises.lstat(path.join(PLAYER, rel));
        items.push({ path: rel, folder: root, kind, size: st.size, mtime: Math.round(st.mtimeMs) });
      } catch {}
    }
  }
  for (const r of MEDIA_ROOTS) await walk(r, r);
  return items.sort((a, b) => b.mtime - a.mtime);
}

// --- ekranlar: TV'lerin durumu sadece bellekte tutulur, ekran adları data/screens.json'da ---
const beats = new Map();
const BEAT_MS = 5e3, BEAT_MAX = 30, BEAT_TTL = 24 * 3600e3, ONLINE_MS = 90e3;
const names = new Map();
try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(SCREENS, 'utf8')))) if (typeof v === 'string' && v) names.set(k, v); } catch {}
function saveNames() {
  const tmp = SCREENS + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(names), null, 1));
  fs.renameSync(tmp, SCREENS);
}
// Güncellemeden sonra eski sayfada kalan ekran (ör. uykudan uyanan TV) bir kez yenilenir
const PLAYER_VER = (() => { try { return /PLAYER_VER='(\d+)'/.exec(fs.readFileSync(path.join(PLAYER, 'engine.js'), 'utf8'))?.[1]; } catch { return null; } })();
const nudged = new Set();
function nudgeOld(b) {
  if (!PLAYER_VER || typeof b.ver !== 'string' || b.ver === PLAYER_VER || nudged.has(b.id) || nudged.size > 200) return;
  nudged.add(b.id);
  setTimeout(() => broadcast('reload', { id: b.id }), 1500);
}
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : undefined);
const num = v => (Number.isFinite(v) ? v : undefined);
const bool = v => (typeof v === 'boolean' ? v : undefined);
function cleanBeat(b) {
  const m = isObj(b.music) ? b.music : null;
  return {
    id: b.id, ver: str(b.ver, 12), version: num(b.version), at: num(b.at), of: num(b.of), type: str(b.type, 16), title: str(b.title, 60),
    w: num(b.w), h: num(b.h), ua: str(b.ua, 120), wx: bool(b.wx), look: str(b.look, 12),
    music: m ? { on: bool(m.on), track: str(m.track, 80), kind: str(m.kind, 8), playing: bool(m.playing), blocked: bool(m.blocked), err: str(m.err, 40) } : undefined,
    seen: Date.now(),
  };
}
function pruneBeats(now) { for (const [id, b] of beats) if (now - b.seen > BEAT_TTL) beats.delete(id); }
function storeBeat(b) {
  const now = Date.now();
  if (now - (beats.get(b.id)?.seen ?? 0) < BEAT_MS) return;
  pruneBeats(now);
  beats.set(b.id, cleanBeat(b));
  while (beats.size > BEAT_MAX) {
    let old = null;
    for (const x of beats.values()) if (!old || x.seen < old.seen) old = x;
    beats.delete(old.id);
  }
}

// Yüklemeyi diske akıtır. Her hatada yazma akışı kapatılır, yarım dosya silinir, sonuç bir kez döner.
function receive(req, dest, limit) {
  return new Promise((ok, fail) => {
    const out = fs.createWriteStream(dest);
    let n = 0, done = false;
    const stop = e => {
      if (done) return;
      done = true;
      if (!e) return ok(n);
      req.unpipe(out);
      req.resume(); // yanıt gidene kadar gelen veri yutulur
      const clean = () => fs.rm(dest, { force: true }, () => fail(e));
      if (out.closed) return clean();
      out.once('close', clean);
      out.destroy();
    };
    req.pipe(out);
    req.on('data', c => { n += c.length; if (n > limit) stop(new Error('too large')); });
    req.on('error', stop);
    req.on('close', () => { if (!req.complete) stop(aborted()); });
    out.on('error', stop);
    out.on('finish', () => stop());
  });
}

const server = http.createServer(async (req, res) => {
  try {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    const p = url.pathname;
    if (p === '/api/content' && req.method === 'GET') {
      const head = { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' };
      return sendFile(res, CONTENT, undefined, 200, head, e => (e.code === 'ENOENT' ? json(res, 200, EMPTY_CONTENT) : json(res, 500, { error: 'Sunucu hatası' })));
    }
    if (p === '/api/content' && req.method === 'PUT') {
      if (denied(req, res) || needJson(req, res)) return;
      const b = parseJson(await readBody(req, 2 * 1024 * 1024));
      if (!b) return json(res, 400, { error: 'Geçersiz JSON' });
      const c = b.v, bad = contentError(c);
      if (bad) return json(res, 400, { error: 'Geçersiz içerik', path: bad });
      const cur = readVersion(), want = ifMatch(req);
      if (want !== null && want !== String(cur)) return json(res, 409, { error: 'Çakışma', version: cur });
      c.version = Math.max(Date.now(), (+cur || 0) + 1);
      // önceki sürümü sakla (son 100)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      if (fs.existsSync(CONTENT)) fs.copyFileSync(CONTENT, path.join(HISTORY, `${stamp}.json`));
      const old = fs.readdirSync(HISTORY).sort();
      for (const f of old.slice(0, Math.max(0, old.length - 100))) fs.unlinkSync(path.join(HISTORY, f));
      const feedsBefore = JSON.stringify(newsFeeds() ?? null);
      const tmp = CONTENT + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(c, null, 1));
      fs.renameSync(tmp, CONTENT);
      curVersion = c.version;
      broadcast('update', { version: c.version });
      if (JSON.stringify(c.settings?.news?.feeds ?? null) !== feedsBefore) getNews.refresh();
      return json(res, 200, { ok: true, version: c.version, screens: clients.size });
    }
    if (p === '/api/upload' && req.method === 'POST') {
      if (denied(req, res)) return;
      const orig = (url.searchParams.get('name') || 'dosya.jpg').normalize('NFKD').replace(/[^\w.-]+/g, '-').toLowerCase();
      const ext = path.extname(orig);
      if (!UPLOAD_EXT.has(ext)) return json(res, 400, { error: 'Sadece jpg, png, webp, mp4, mp3, m4a, aac, ogg, wav' });
      const limit = ext === '.mp4' ? MAX_VIDEO : MAX_UPLOAD;
      const tooBig = () => {
        res.on('finish', () => req.destroy());
        json(res, 413, { error: 'Dosya çok büyük', limit }, { Connection: 'close' });
      };
      if (+req.headers['content-length'] > limit) return tooBig();
      // diske akıtarak yaz (kongre videoları büyük olabilir)
      const name = `u-${Date.now().toString(36)}-${path.basename(orig, ext).slice(0, 40)}${ext}`;
      const dest = path.join(MEDIA, name);
      req.setTimeout(UPLOAD_IDLE); // süre sınırı yok, ama veri akışı durursa bağlantı kesilir
      let size;
      try { size = await receive(req, dest, limit); } catch (e) {
        if (e.message === 'too large') return tooBig();
        throw e;
      }
      if (!size) { fs.rmSync(dest, { force: true }); return json(res, 400, { error: 'Boş dosya' }); }
      return json(res, 200, { path: `media/${name}`, size });
    }
    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 5000\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (p === '/api/status') return json(res, 200, { screens: clients.size, version: curVersion });
    if (p === '/api/session' && req.method === 'GET') {
      if (!authed(req)) return deny(res);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/history' && req.method === 'GET') {
      if (!authed(req)) return deny(res);
      return json(res, 200, { items: historyList() });
    }
    if (p.startsWith('/api/history/') && req.method === 'GET') {
      if (!authed(req)) return deny(res);
      const id = p.slice('/api/history/'.length), missing = () => json(res, 404, { error: 'Bulunamadı' });
      if (!HISTORY_ID.test(id)) return missing();
      return sendFile(res, path.join(HISTORY, `${id}.json`), undefined, 200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' }, missing);
    }
    if (p === '/api/media' && req.method === 'GET') {
      if (!authed(req)) return deny(res);
      return json(res, 200, { items: await mediaList(), folders: yerel.folders, cam: !!yerel.cam });
    }
    if (p === '/api/beat' && req.method === 'POST') {
      const b = parseJson(await readBody(req, 2048));
      if (!b) return json(res, 400, { error: 'Geçersiz JSON' });
      if (!isObj(b.v) || typeof b.v.id !== 'string' || !b.v.id || b.v.id.length > 40) return json(res, 400, { error: 'id gerekli' });
      storeBeat(b.v);
      nudgeOld(b.v);
      res.writeHead(204);
      return res.end();
    }
    if (p === '/api/screens' && req.method === 'GET') {
      if (!authed(req)) return deny(res);
      const now = Date.now();
      pruneBeats(now);
      const items = [...beats.values()].sort((a, b) => b.seen - a.seen).map(b => ({ ...b, name: names.get(b.id) || '', online: now - b.seen < ONLINE_MS }));
      return json(res, 200, { sse: clients.size, version: curVersion, items });
    }
    if (p === '/api/screens/reload' && req.method === 'POST') {
      if (denied(req, res)) return;
      const b = parseJson(await readBody(req, 1024), {});
      if (!b) return json(res, 400, { error: 'Geçersiz JSON' });
      const id = b.v?.id;
      if (id !== undefined && (typeof id !== 'string' || id.length > 40)) return json(res, 400, { error: 'Geçersiz ekran' });
      broadcast('reload', id ? { id } : {});
      return json(res, 200, { ok: true, screens: clients.size });
    }
    if (p.startsWith('/api/screens/') && req.method === 'PUT') {
      if (denied(req, res)) return;
      let id;
      try { id = decodeURIComponent(p.slice('/api/screens/'.length)); } catch { id = ''; }
      if (!id || id.length > 40 || id.includes('/')) return json(res, 400, { error: 'Geçersiz ekran' });
      const b = parseJson(await readBody(req, 2048));
      if (!b) return json(res, 400, { error: 'Geçersiz JSON' });
      if (typeof b.v?.name !== 'string') return json(res, 400, { error: 'name gerekli' });
      const name = b.v.name.replace(/\s+/g, ' ').trim().slice(0, 40).trim();
      if (name) names.set(id, name); else names.delete(id);
      saveNames();
      return json(res, 200, { ok: true });
    }
    if (p === '/api/news/health' && req.method === 'GET') {
      if (!authed(req)) return deny(res);
      const n = getNews();
      return json(res, 200, { updated: n.updated, count: n.items.length, errors: n.errors || [] });
    }
    if (ek && ek(req, res, p)) return;
    if (p === '/api/news') { const n = getNews(url.searchParams.get('lang') === 'en' ? 'en' : 'tr'); return json(res, 200, { updated: n.updated, items: n.items }); }
    if (p === '/api/live') {
      if (req.method === 'GET') return json(res, 200, { items: liveItems() });
      if (!liveAuthed(req)) return json(res, 401, { error: 'Anahtar gerekli (Authorization: Bearer ...)' }, req.headers.authorization ? {} : { 'WWW-Authenticate': REALM });
      const bearer = (req.headers.authorization || '').startsWith('Bearer ');
      if (!bearer && forbidCross(req, res)) return;
      let items = liveItems();
      if (req.method === 'DELETE') { const id = url.searchParams.get('id'); items = id ? items.filter(x => x.id !== id) : []; }
      else if (req.method === 'POST' || req.method === 'PUT') {
        if (!bearer && needJson(req, res)) return;
        const parsed = parseJson(await readBody(req, 64 * 1024), {});
        if (!parsed) return json(res, 400, { error: 'Geçersiz JSON' });
        const b = parsed.v ?? {};
        const add = (Array.isArray(b) ? b : Array.isArray(b.items) ? b.items : [b]).map(cleanLive).filter(Boolean);
        if (!add.length) return json(res, 400, { error: 'text alanı gerekli' });
        if (req.method === 'PUT') items = [];
        const ids = new Set(add.map(x => x.id));
        items = items.filter(x => !ids.has(x.id)).concat(add).slice(-30);
      } else { res.writeHead(405); return res.end(); }
      fs.writeFileSync(LIVE, JSON.stringify(items));
      broadcast('live', {});
      return json(res, 200, { ok: true, items });
    }
    if (p === '/admin') { res.writeHead(301, { Location: '/admin/' }); return res.end(); }
    if (p.startsWith('/admin/')) {
      if (!authed(req)) return deny(res);
      return serveStatic(res, ADMIN, p.slice('/admin/'.length) || 'index.html');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(res, PLAYER, p.slice(1) || 'index.html');
  } catch (e) {
    if (e.code === 'ECONNRESET' || e.code === 'ABORTED') return res.destroy(); // istemci gitti
    if (e.message === 'too large') {
      res.on('finish', () => req.destroy());
      return json(res, 413, { error: 'Dosya çok büyük' }, { Connection: 'close' });
    }
    console.error(e);
    if (res.headersSent) return res.destroy();
    json(res, 500, { error: 'Sunucu hatası' }, req.complete ? {} : { Connection: 'close' });
  }
});
// Tüm istek süresi sınırı (varsayılan 5 dk) büyük yüklemeleri kesiyordu. headersTimeout kalır, gövdede boşta kalma sınırı var.
server.requestTimeout = 0;

server.listen(PORT, () => console.log(`Lobby TV: http://localhost:${PORT}  ·  panel: http://localhost:${PORT}/admin/`));

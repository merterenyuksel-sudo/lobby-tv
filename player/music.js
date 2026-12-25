/* Arka plan müzik çalar.
   settings.music = { on, volume (0-100), shuffle, tracks: [{ url, title }] }
   url: YouTube video / playlist linki, doğrudan ses linki (mp3, radyo yayını) ya da panelden yüklenen dosya (media/...). */
const MUSIC = (() => {
  let cfg = null, key = '', order = [], pos = -1, fails = 0, timer, audio, yt, ytWait, cur = null, wantPlay = false;
  const TV = /[a-z]TV\/\d/i.test(navigator.userAgent) /* TV uygulaması kendini "...TV/2.0" diye tanıtır */; let blocked = false, lastErr = '', ytErr = false, ytBad = 0;

  // &t=6330s, &t=1h45m30s, &start=90 gibi başlangıç saniyesi
  function startAt(x) {
    const v = x.searchParams.get('t') || x.searchParams.get('start') || '';
    if (/^\d+s?$/.test(v)) return parseInt(v, 10);
    const m = v.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }

  function parse(u) {
    u = (u || '').trim();
    if (!u) return { kind: 'bad' };
    if (/^media\//.test(u)) return { kind: 'audio', src: '/' + u };
    let x;
    try { x = new URL(u); } catch (e) { return { kind: 'bad' }; }
    const h = x.hostname.replace(/^(www|m|music)\./, '');
    if (h === 'youtu.be') return { kind: 'yt', id: x.pathname.slice(1).split('/')[0], list: x.searchParams.get('list'), start: startAt(x) };
    if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      const list = x.searchParams.get('list');
      const id = x.searchParams.get('v') || (x.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/) || [])[1];
      if (!id && !list) return { kind: 'bad' };
      return { kind: 'yt', id, list, start: startAt(x) };
    }
    if (/spotify\.com$|apple\.com$/.test(h)) return { kind: 'bad' };
    return { kind: 'audio', src: u };
  }
  const vol = () => Math.max(0, Math.min(100, cfg?.volume ?? 60));
  const shuffle = a => { for (let k = a.length - 1; k > 0; k--) { const j = Math.random() * (k + 1) | 0; [a[k], a[j]] = [a[j], a[k]]; } return a; };

  function stop() {
    clearTimeout(timer); cur = null; if (blocked) hint(false);
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    try { yt && yt.stopVideo && yt.stopVideo(); } catch (e) {}
  }
  function set(m) {
    const { volume, ...rest } = m || {}; // ses seviyesi değişince parça baştan başlamasın
    const k = JSON.stringify(rest);
    if (k === key) {
      if (cfg) { cfg.volume = volume; if (audio) audio.volume = vol() / 100; try { yt && yt.setVolume(vol()); } catch (e) {} }
      return;
    }
    key = k; stop(); cfg = null; lastErr = '';
    const tr = (m?.tracks || []).filter(t => parse(t.url).kind !== 'bad');
    if (!m || m.on === false || !tr.length) return;
    cfg = m; order = m.shuffle ? shuffle(tr.slice()) : tr; pos = -1; fails = 0;
    next();
  }
  function next() {
    clearTimeout(timer);
    if (!cfg) return;
    pos = (pos + 1) % order.length;
    if (pos === 0 && cfg.shuffle && order.length > 2) { const last = order[order.length - 1]; shuffle(order); if (order[0] === last) order.push(order.shift()); }
    play(order[pos]);
  }
  function fail(why) {
    console.warn('[müzik] çalınamadı, geçiliyor', why || '');
    lastErr = lastErr || String(why || '');
    // hepsi bozuksa 1 dakika bekle (internet gitmiş olabilir), değilse sıradakine geç
    if (++fails >= order.length) { fails = 0; timer = setTimeout(next, 60e3); }
    else timer = setTimeout(next, 2000);
  }
  function play(t) {
    const p = parse(t.url); cur = p; wantPlay = true; ytErr = false; ytBad = 0;
    console.info('[müzik] çalıyor:', t.title || t.url);
    if (p.kind === 'audio') {
      try { yt && yt.stopVideo && yt.stopVideo(); } catch (e) {}
      if (!audio) {
        audio = new Audio(); audio.preload = 'auto';
        audio.addEventListener('ended', () => { fails = 0; next(); });
        audio.addEventListener('playing', () => { fails = 0; lastErr = ''; clearTimeout(timer); hint(false); });
        audio.addEventListener('error', () => cur?.kind === 'audio' && fail('audio-' + (audio.error?.code || '')));
      }
      audio.src = p.src; audio.volume = vol() / 100;
      audio.play().catch(e => { if (e.name === 'NotAllowedError') hint(true); });
    } else {
      if (audio) { audio.pause(); audio.removeAttribute('src'); }
      ytReady().then(() => {
        if (cur !== p) return;
        yt.setVolume(vol()); yt.unMute();
        if (p.list) { yt.loadPlaylist({ list: p.list, listType: 'playlist', index: 0 }); setTimeout(() => cur === p && yt.setShuffle && yt.setShuffle(!!cfg?.shuffle), 1500); }
        else yt.loadVideoById({ videoId: p.id, startSeconds: p.start || 0 });
        // tarayıcı otomatik oynatmayı engellediyse tuş bekle; YouTube hatasında tuş işe yaramaz, ipucu çıkmaz
        setTimeout(() => { if (cur === p && !ytErr && ![1, 3].includes(yt.getPlayerState())) hint(true); }, 6000);
        // bozuk/özel liste hata vermeden -1 ya da 5'te kalır: kullanıcı etkileşimi varken (engel yokken) hâlâ başlamadıysa sıradakine geç
        const watch = () => {
          if (cur !== p || ytErr) return;
          const st = yt.getPlayerState();
          if (st !== -1 && st !== 5) return;
          if (navigator.userActivation?.hasBeenActive) fail('yt-baslamadi'); else setTimeout(watch, 15000);
        };
        setTimeout(watch, 15000);
      }).catch(() => fail('yt-api'));
    }
  }
  function ytReady() {
    if (ytWait) return ytWait;
    return ytWait = new Promise((ok, no) => {
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;right:0;bottom:0;width:200px;height:200px;opacity:0;pointer-events:none;z-index:-1';
      box.innerHTML = '<div id="yt-music"></div>'; document.body.appendChild(box);
      window.onYouTubeIframeAPIReady = () => {
        yt = new YT.Player('yt-music', {
          width: 200, height: 200, playerVars: { autoplay: 1, controls: 0, playsinline: 1, rel: 0 },
          events: {
            onReady: () => ok(),
            onStateChange: e => {
              if (cur?.kind !== 'yt') return;
              console.info('[müzik] YouTube durum', e.data);
              if (e.data === 1) { fails = 0; ytBad = 0; lastErr = ''; clearTimeout(timer); hint(false); }
              if (e.data === 0) {
                const pl = yt.getPlaylist && yt.getPlaylist();
                if (cur.list && pl && yt.getPlaylistIndex() < pl.length - 1) return; // liste sürüyor
                next();
              }
            },
            // 101/150: sahibi gömülü oynatmaya izin vermiyor, 100: video yok
            onError: e => {
              ytErr = true; lastErr = 'yt-' + e.data;
              console.warn('[müzik] YouTube hata', e.data);
              if (cur?.list) { // listede sıradaki videoyu dene; hepsi bozuksa (en çok 5 deneme) sıradaki parçaya geç
                try {
                  const n = yt.getPlaylist?.()?.length || 0;
                  if (++ytBad < Math.min(n, 5) && yt.getPlaylistIndex() < n - 1) { yt.nextVideo(); return; }
                } catch (e) {}
              }
              fail();
            },
          },
        });
      };
      const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { ytWait = null; box.remove(); no(); };
      document.head.appendChild(s);
    });
  }

  let held = false;
  /* Tarayıcıda (APK dışında) ses için bir kez tuşa basmak gerekebilir; APK'da ipucu yok, tuş/dokunma Android'den gelir */
  let pill;
  function hint(show) {
    blocked = !!show && !!cfg;
    if (TV) return;
    if (!pill) {
      pill = document.createElement('div');
      pill.textContent = '♪ Müzik için OK tuşuna basın';
      pill.style.cssText = 'position:fixed;top:16px;right:16px;z-index:99;padding:10px 18px;border-radius:99px;background:rgba(0,0,0,.6);color:#fff;font:600 16px system-ui;display:none';
      document.body.appendChild(pill);
    }
    pill.style.display = blocked ? 'block' : 'none';
  }
  function resume() {
    if (!cfg || !wantPlay || held) return;
    if (cur?.kind === 'audio' && audio?.paused) audio.play().catch(() => {});
    if (cur?.kind === 'yt' && yt?.playVideo && yt.getPlayerState() !== 1) yt.playVideo();
  }
  // dokunmada kullanıcı etkinliği pointerup/touchend'de oluşur (pointerdown'da değil), hepsini dinle
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(ev => addEventListener(ev, resume, { passive: true }));
  if (TV) setInterval(() => { if (blocked) resume(); }, 30000);

  function toggle() {
    if (!cfg) return;
    if (blocked) { wantPlay = true; resume(); return; } // kilitliyken duraklatma yok: aynı tuş resume'u da tetikler
    const playing = cur?.kind === 'audio' ? !audio.paused : yt?.getPlayerState?.() === 1;
    wantPlay = !playing;
    if (playing) { audio && audio.pause(); try { yt && yt.pauseVideo(); } catch (e) {} } else resume();
  }
  /* sesli video oynarken müziği beklet */
  function hold(on) {
    if (on === held || !cfg) return; held = on;
    if (on) { audio && audio.pause(); try { yt && yt.pauseVideo(); } catch (e) {} }
    else if (wantPlay) resume();
  }
  function state() {
    return { on: !!cfg, track: String(order[pos]?.title || order[pos]?.url || ''), kind: cur?.kind || '',
      playing: cur?.kind === 'audio' ? !!audio && !audio.paused : yt?.getPlayerState?.() === 1, blocked, err: lastErr };
  }
  return { set, next, toggle, parse, state, hold, kick: resume };
})();

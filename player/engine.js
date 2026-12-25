/* ===== Lobby TV motoru =====
   İçeriği alır (/api/content, /api/news, /api/live), sırayı yürütür, her slayt için bir "görünüm modeli" hazırlar.
   Çizim temalarda: player/themes/<ad>/theme.js. Tema, modeli alıp HTML döndürür; veri ve akışla ilgilenmez.
   İsteğe bağlı tema işlevleri: prep(v) çizimden önce dosya ekler, pool(liste) galeri fotoğraflarını seçer, place(v), run(s,v,canlı).
   Kurallar: önce/sonra fotoğrafı kırpılmaz, etiketi fotoğrafın dışında durur, sığmayan yazı küçülür, taşmaz.
   Android uygulamasının kullandığı adlar değişmez: go, i, flipLang, tvKey, MUSIC, .slide.on */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const Q=new URLSearchParams(location.search);
const PREVIEW=Q.has('preview'),THUMB=Q.has('thumb');
const STILL=PREVIEW||Q.has('still');if(STILL)document.documentElement.classList.add('still');
const PLAYER_VER='7';
let PLAY=false,PICK=null,WHY='',RENDER_AT=0;
const post=m=>{if(PREVIEW)parent.postMessage(m,location.origin)};
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){if(PREVIEW)return;try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};

/* sahne 1920x1080 tasarlanır, ekrana ölçeklenir */
const stage=$('#stage');
function fitStage(){const r=document.documentElement,s=Math.min(r.clientWidth/1920,r.clientHeight/1080);stage.style.transform=`translate(-50%,-50%) scale(${s})`}
addEventListener('resize',fitStage);fitStage();

/* ---------- dil ---------- */
let LANG=/^(tr|en)$/.test(Q.get('lang')||'')?Q.get('lang'):store.get('rp-tv-lang')==='en'?'en':'tr';
const STR={
  tr:{days:['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'],mon:['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'],
    before:'Önce',after:'Sonra',ba:'Önce / sonra',consent:'Hasta onayıyla paylaşılmıştır.',wx:'Hava durumu',date:(d,n,m)=>`${n} ${m} ${d}`,wind:'Rüzgâr',hum:'Nem',sunset:'Gün batımı',now:'Şimdi',today:'Bugün',
    feel:a=>`Hissedilen ${a}°`,kmh:' km/s',pct:n=>'%'+n,hello:'Hoş geldiniz',
    cond:['Açık','Parçalı bulutlu','Kapalı','Sisli','Çisenti','Yağmurlu','Karlı','Sağanak yağışlı','Kar sağanağı','Gök gürültülü'],
    ago:(m,h)=>m<60?Math.max(1,m)+' dk önce':h<24?h+' saat önce':'dün',camAt:'Görüntü saati',camSrc:'Görüntü: Windy.com',look:'Tema',lang:'Dil',hint:'Sol ve sağ tuşla değiştir'},
  en:{days:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],mon:['January','February','March','April','May','June','July','August','September','October','November','December'],
    before:'Before',after:'After',ba:'Before / after',consent:'Shared with patient consent.',wx:'Weather',date:(d,n,m)=>`${d}, ${n} ${m}`,wind:'Wind',hum:'Humidity',sunset:'Sunset',now:'Now',today:'Today',
    feel:a=>`Feels like ${a}°`,kmh:' km/h',pct:n=>n+'%',hello:'Welcome',
    cond:['Clear','Partly cloudy','Overcast','Foggy','Drizzle','Rain','Snow','Showers','Snow showers','Thunderstorm'],
    ago:(m,h)=>m<60?Math.max(1,m)+' min ago':h<24?h+(h===1?' hour ago':' hours ago'):'yesterday',camAt:'Image time',camSrc:'Image: Windy.com',look:'Theme',lang:'Language',hint:'Change with left and right'}};
const LANGS={tr:'Türkçe',en:'English'};
const T=k=>STR[LANG][k];
const DICT={'Önden':'Front','Alttan':'Base view','Üstten':'Top view','Sağ profil':'Right profile','Sol profil':'Left profile','Yarım profil':'Three-quarter view',
  'Sağ yarım profil':'Right three-quarter','Sol yarım profil':'Left three-quarter','Ameliyat masasında':'On the table','Önce / sonra':'Before / after','Hava':'Weather','Hava durumu':'Weather','Duyuru':'Notice','Bilgi':'Info','Randevu':'Appointments'};
/* içerikteki İngilizce karşılık: {..., en:{t1,body,...}} */
function LOC(o){
  if(LANG!=='en'||!o||typeof o!=='object')return o;const r={...o},en=o.en&&typeof o.en==='object'?o.en:{};
  for(const k of ['m','v','label','kicker'])if(DICT[r[k]])r[k]=DICT[r[k]];
  for(const k in en){const v=en[k];if(v!==''&&v!=null&&!(Array.isArray(v)&&!v.length))r[k]=v}
  /* başlığın iki parçası birlikte çevrilir: "Hoş geldiniz" -> "Welcome" */
  if(en.t1||en.t2){r.t1=en.t1||'';r.t2=en.t2||''}
  return r}

/* ---------- renk ---------- */
const HEX=/^#[0-9a-f]{6}$/i;
const rgb=h=>[1,3,5].map(k=>parseInt(h.slice(k,k+2),16));
const lum=h=>{const c=rgb(h).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const mix=(a,b,k)=>{const x=rgb(a),y=rgb(b);return '#'+x.map((v,n)=>Math.round(v+(y[n]-v)*k).toString(16).padStart(2,'0')).join('')};
const contrast=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
/* zeminde en iyi okunan yazı rengi */
const inkOn=(bg,dark='#15130e',light='#ffffff')=>contrast(bg,dark)>=contrast(bg,light)?dark:light;

/* ---------- marka ve tema ---------- */
const LOOKS=window.LOOKS||{};
let RAW=null,SET={},LOOK='',THEME=null,BRAND={name:'Lobby TV',city:'',logo:'',logo2:'',bg:''};
const LOGO={}; /* yol -> {mono,dark}: saydam tek renk logo mu, koyu mu */
function readLogo(src){
  if(!src||LOGO[src])return Promise.resolve();
  return new Promise(ok=>{const im=new Image();im.onerror=()=>{LOGO[src]={mono:false,dark:false,ar:1,bad:true};ok()};im.onload=()=>{
    const r={mono:false,dark:false,ar:im.naturalWidth/im.naturalHeight||1};
    try{const c=document.createElement('canvas');c.width=48;c.height=48;const g=c.getContext('2d');g.drawImage(im,0,0,48,48);const d=g.getImageData(0,0,48,48).data;
      let clear=0,n=0,sum=0,hue=0;for(let k=0;k<d.length;k+=4){if(d[k+3]<40){clear++;continue}n++;const mx=Math.max(d[k],d[k+1],d[k+2]),mn=Math.min(d[k],d[k+1],d[k+2]);sum+=(mx+mn)/510;if(mx-mn>40)hue++}
      r.mono=clear>230&&hue<n*.06;r.dark=n?sum/n<.45:false;r.clear=clear>230}catch(e){}
    LOGO[src]=r;ok()};im.src=src})}
/* light: zemin açık mı. Tek renk saydam logo zeminin yazı rengini alır; renkli logo okunmuyorsa ters zeminli kutuya girer */
function logoHTML(src,light,cls=''){
  const L=LOGO[src];if(!src||!L||L.bad)return '';
  if(L.mono)return `<i class="logo ${cls}" style="aspect-ratio:${L.ar.toFixed(3)};-webkit-mask-image:url('${esc(src)}');mask-image:url('${esc(src)}')"></i>`;
  const clash=L.clear&&light!==L.dark;
  return `<img class="logo ${cls}${clash?' boxed '+(light?'dk':'lt'):''}" src="${esc(src)}" alt="">`}
const brandLogos=(light,cls)=>logoHTML(BRAND.logo,light,cls)+logoHTML(BRAND.logo2,light,cls);
/* vaka fotoğrafının altındaki marka: fotoğraf her zaman koyu geçişle biter, logo açık renk basılır */
const photoLogos=()=>BRAND.logo||BRAND.logo2?`<div class="logos">${brandLogos(false)}</div>`:'';

/* kumandadan seçilen tema yalnız bu ekranda geçerlidir; panelden yeni tema gönderilince silinir */
const KEY_LOOK='lobby-look';
function wantedLook(){
  if(LOOKS[Q.get('look')])return Q.get('look');
  const base=LOOKS[SET.look]?SET.look:'renk';if(PREVIEW)return base;
  try{const o=JSON.parse(store.get(KEY_LOOK));if(o&&LOOKS[o.look]){if(String(o.at)===String(SET.lookAt||0))return o.look;store.del(KEY_LOOK)}}catch(e){}
  return base}
function paletteOf(id){
  const L=LOOKS[id],p=L.palettes.find(x=>x.id===(SET.palette||{})[id])||L.palettes[0];
  const old=SET.look?'':(SET.theme?.accent||''),own=HEX.test(SET.color||'')?SET.color:HEX.test(old)&&old.toUpperCase()!=='#2A8C82'?old:'';
  return own?L.brand({...p.c},own):p.c}
function applyLook(){
  const id=wantedLook(),fresh=id!==LOOK;LOOK=id;THEME=LOOKS[id];stage.dataset.look=id;
  const c=paletteOf(id);Object.entries(c).forEach(([k,v])=>{stage.style.setProperty('--'+k,v);stage.style.setProperty('--on-'+k,inkOn(v));stage.style.setProperty('--'+k+'-rgb',rgb(v).join(','))});
  if(fresh)$('#slides').innerHTML='';THEME.c=c;$('#ground').innerHTML=THEME.ground?.()||'';$('#chrome').innerHTML=THEME.chrome?.()||'';tick();paintWxBits();return fresh}
function applyBrand(){
  const b=SET.brand||{};BRAND={name:b.name||'Lobby TV',city:b.city||'',logo:b.logo||'',logo2:b.logo2||'',bg:b.bg||''};document.title=BRAND.name;
  let tz=b.tz||'Europe/Istanbul';try{new Intl.DateTimeFormat('en',{timeZone:tz})}catch(e){tz='Europe/Istanbul'}
  const has=v=>v!==''&&v!=null&&Number.isFinite(+v),at=has(b.lat)&&has(b.lon)?[+b.lat,+b.lon]:null;
  const moved=String(at)!==String(WXAT)||tz!==TZ;TZ=tz;WXAT=at;
  if(moved&&at)loadWx().then(()=>ticker())}

/* ---------- saat ---------- */
let TZ='Europe/Istanbul',WXAT=null;
const localNow=()=>new Date(new Date().toLocaleString('en-US',{timeZone:TZ}));
const p2=n=>String(n).padStart(2,'0');
function put(sel,txt){$$(sel).forEach(e=>{if(e.textContent!==txt)e.textContent=txt})}
function tick(){const d=localNow();put('[data-clock]',p2(d.getHours())+':'+p2(d.getMinutes()));put('[data-date]',T('date')(T('days')[d.getDay()],d.getDate(),T('mon')[d.getMonth()]))}
setInterval(tick,1000);

/* ---------- hava (Open-Meteo) ---------- */
let WX=null;
const condIdx=c=>c===0?0:c<=2?1:c===3?2:c<=48?3:c<=57?4:c<=67?5:c<=77?6:c<=82?7:c<=86?8:9;
const wxKind=c=>c<=1?'sun':c===2?'partly':c===3?'cloud':c<=48?'fog':c<=67||(c>=80&&c<=82)?'rain':c<=77||c===85||c===86?'snow':'storm';
/* önbellek en çok 6 saat geçerli: eski hava "şimdi" diye gösterilmez */
const wxFresh=()=>!!WX?.current&&Date.now()-(WX._at||0)<=6*3600e3;
try{WX=JSON.parse(store.get('rp-tv-wx'));if(!wxFresh())WX=null}catch(e){WX=null}
function loadWx(){
  if(!WXAT)return Promise.resolve();
  return fetch('https://api.open-meteo.com/v1/forecast?latitude='+WXAT[0]+'&longitude='+WXAT[1]+'&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,sunset&timezone='+encodeURIComponent(TZ)+'&forecast_days=6')
    .then(r=>r.json()).then(w=>{if(w&&w.current){w._at=Date.now();WX=w;store.set('rp-tv-wx',JSON.stringify(w))}}).catch(()=>{}).then(()=>{if(WX&&!wxFresh())WX=null;paintWxBits()})}
function paintWxBits(){put('[data-temp]',wxFresh()?Math.round(WX.current.temperature_2m)+'°':'')}
function wxModel(){
  const c=WX.current,d=WX.daily,h=WX.hourly,R=Math.round,n=localNow(),key=`${n.getFullYear()}-${p2(n.getMonth()+1)}-${p2(n.getDate())}T${p2(n.getHours())}:00`;
  let s=h.time.indexOf(key);if(s<0)s=0;const hours=[];
  for(let k=0;k<6;k++){const x=s+k*2;if(h.time[x]==null)break;hours.push({h:k?h.time[x].slice(11,16):T('now'),t:R(k?h.temperature_2m[x]:c.temperature_2m),kind:wxKind(h.weather_code[x])})}
  const days=d.time.slice(0,5).map((t,k)=>({d:k?T('days')[new Date(t+'T12:00').getDay()]:T('today'),lo:R(d.temperature_2m_min[k]),hi:R(d.temperature_2m_max[k]),kind:wxKind(d.weather_code[k])}));
  return{now:R(c.temperature_2m),feels:R(c.apparent_temperature),cond:T('cond')[condIdx(c.weather_code)],kind:wxKind(c.weather_code),night:c.is_day===0,
    wind:R(c.wind_speed_10m)+T('kmh'),hum:T('pct')(R(c.relative_humidity_2m)),sunset:d.sunset[0].slice(11,16),hours,days,city:BRAND.city}}

/* ---------- medya ---------- */
const isVid=f=>/\.(mp4|webm|m4v)$/i.test(f||'');
const AR={}; /* yol -> en/boy; 0 = açılamadı */
function measure(src){
  if(!src||AR[src])return Promise.resolve();
  return new Promise(ok=>{
    if(isVid(src)){const v=document.createElement('video');v.preload='metadata';v.muted=true;v.onloadedmetadata=()=>{AR[src]=v.videoWidth/v.videoHeight||1.778;v.removeAttribute('src');v.load();ok()};v.onerror=()=>{AR[src]=0;ok()};v.src=src}
    else{const m=new Image();m.onload=()=>{AR[src]=m.naturalWidth/m.naturalHeight||1.5;(m.decode?m.decode().catch(()=>{}):Promise.resolve()).then(ok)};m.onerror=()=>{AR[src]=0;ok()};m.src=src}})}
const within=(p,ms)=>Promise.race([p,new Promise(ok=>setTimeout(ok,ms))]);
const media=src=>src?{src,vid:isVid(src)}:null;
function mediaHTML(m,cls=''){return m.vid?`<video class="${cls}" src="${esc(m.src)}" muted playsinline loop preload="auto"></video>`:`<img class="${cls}" src="${esc(m.src)}" alt="">`}
/* kırpılmayan fotoğraf sırası: hepsi aynı yükseklikte, gerçek oranında. cells: [{m,lab:'b|a|h|v',cap,logos}] */
function photoRow(cells,W,H,{gap=28,lab=72,side=64,cap=72}={}){
  const list=cells.filter(c=>c.m&&c.m.ar);if(!list.length)return '';
  let s=0,ew=0,eh=0;list.forEach(c=>{s+=c.m.ar;if(c.lab==='v')ew+=side;eh=Math.max(eh,(c.lab&&c.lab!=='v'?lab:0)+(c.cap?cap:0))});
  const h=Math.floor(Math.min(H-eh,(W-gap*(list.length-1)-ew)/s)),B=esc(T('before')),A=esc(T('after'));
  return `<div class="row" style="gap:${gap}px;width:${W}px;height:${H}px">`+list.map((c,k)=>{
    const L=c.lab==='b'?`<div class="labs" style="height:${lab}px"><span>${B}</span></div>`:c.lab==='a'?`<div class="labs" style="height:${lab}px"><span class="a">${A}</span></div>`
      :c.lab==='h'?`<div class="labs" style="height:${lab}px"><span>${B}</span><span class="a">${A}</span></div>`:c.lab==='v'?`<div class="labs v" style="width:${side}px;height:${h}px"><span>${B}</span><span class="a">${A}</span></div>`:'';
    return `<div class="cell${c.lab==='v'?' v':''} in" style="--d:${k+1}">${c.lab==='v'?L:''}<div class="ph" style="width:${Math.floor(h*c.m.ar)}px;height:${h}px">${mediaHTML(c.m)}${c.logos?photoLogos():''}</div>${c.lab!=='v'?L:''}${c.cap?`<div class="cap" style="height:${cap}px">${esc(c.cap)}</div>`:''}</div>`}).join('')+'</div>'}
const handlesHTML=v=>v.handles.map(h=>`<b>${esc(h.t)}</b>${h.n&&(v.handles.length>1||h.n.includes(','))?`<small>${esc(h.n)}</small>`:''}`).join('');
/* sığmayan yazıyı küçült */
function fitText(s){
  s.classList.add('measure');const rep=[];
  s.querySelectorAll('[data-fit]').forEach(el=>{
    el.style.fontSize='';const fs0=parseFloat(getComputedStyle(el).fontSize);let fs=fs0,n=0;
    while((el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)&&n++<44){fs*=.96;el.style.fontSize=fs+'px'}
    rep.push({block:el.dataset.fit||'col',scale:+(fs/fs0).toFixed(3)})});
  s.offsetWidth;s.classList.remove('measure');return rep}

/* ---------- desteler: karışık sıra, son gösterilenler hemen tekrar gelmez ---------- */
const shuffle=a=>{for(let k=a.length-1;k>0;k--){const j=Math.random()*(k+1)|0;[a[k],a[j]]=[a[j],a[k]]}return a};
function deck(pool,mem){let q=[],rec=[];return (pred=()=>true)=>{
  let k=q.findIndex(pred);
  if(k<0){const ex=new Set([...q,...rec].map(x=>x._k));q=q.concat(shuffle(pool.filter(x=>!ex.has(x._k))));k=q.findIndex(pred);
    if(k<0){q=q.concat(shuffle(pool.filter(pred)));k=q.findIndex(pred)}}
  if(k<0)return null;const it=q.splice(k,1)[0];rec.push(it);if(rec.length>mem)rec.shift();return it}}
let POOLS={},D={},TD={},NEWS=[],NI=0,LIVE=[],LASTG='',CAMS=[];
const poolItems=n=>(POOLS[n]?.items||[]).filter(x=>x.f);
function poolDeck(n){if(!D[n]){const l=poolItems(n).map(x=>({...x,_k:(x.b||'')+'|'+x.f}));D[n]=deck(l,Math.max(0,Math.min(4,l.length-2)))}return D[n]}
const seq=(list,start)=>{let k=start;return (pred=()=>true)=>{for(let n=0;n<list.length;n++){const it=list[k++%list.length];if(pred(it))return it}return null}};
const pickDeck=n=>PICK!=null?seq(poolItems(n),PICK):poolDeck(n);

/* ---------- görünüm modeli: null = bu tur atla ---------- */
const TYPES=new Set(['cover','procedure','announce','case','casewall','strip','timeline','gallery','treatment','doctor','news','video','photo','weather','cam']);
const cleanFacts=f=>(Array.isArray(f)?f:[]).filter(x=>x&&(x.v||x.l)).slice(0,3);
const ago=at=>{const m=Math.round((Date.now()-at)/60e3);return T('ago')(m,Math.round(m/60))};
function model(raw){
  const o=LOC(raw),v={type:o.type==='timeline'?'strip':o.type,kicker:o.kicker||'',title:[o.t1,o.t2].filter(Boolean).join(' '),body:o.body||'',facts:cleanFacts(o.facts),rev:!!o.rev,clear:!!o.clear,
    sec:Math.max(4,+o.sec||10),n:raw._at,media:[],opt:[],o};
  const add=src=>{const m=media(src);if(m)v.media.push(m);return m};
  const bg=o.bg??BRAND.bg;
  if(v.type==='cover')v.img=add(o.img||bg);
  if(v.type==='procedure'||v.type==='announce'){v.img=add(o.img);if(!o.img)v.bg=add(bg)}
  if(v.type==='doctor'){v.img=add(o.img);/* aynı ad birden çok ağda kullanılıyorsa bir kez yazılır, altına ağlar gelir */
    const by=new Map();(o.handles||[]).forEach((h,k)=>{h=String(h||'').trim();if(h)by.set(h,[...(by.get(h)||[]),['Instagram','YouTube','LinkedIn'][k]].filter(Boolean))});
    v.handles=[...by].map(([t,n])=>({t,n:n.join(', ')}));v.qr=o.qr||'';v.cta=o.cta||''}
  /* canlı kamera: görüntüyü sunucu eki verir (/api/cams), yoksa slayt atlanır */
  if(v.type==='cam'){const c=CAMS.find(x=>!o.cam||x.id===String(o.cam))||CAMS[0];if(!c){WHY='no-cam';return null}
    v.img=add(c.img);v.body=v.body||T('camSrc');v.facts=[{v:new Date(c.at).toLocaleTimeString(LANG==='en'?'en-GB':'tr-TR',{hour:'2-digit',minute:'2-digit',timeZone:TZ}),l:T('camAt')}]}
  if(v.type==='photo'){if(!o.img){WHY='error';return null}v.img=add(o.img)}
  if(v.type==='video'){
    let src=o.src||o.img;
    /* video havuzu: her gösterimde sıradaki klip; aynı gruptan iki klip art arda gelmez */
    if(o.pool){const d=pickDeck(o.pool),it=d(x=>isVid(x.f)&&(x.g||x.f)!==LASTG)||d(x=>isVid(x.f));if(!it){WHY='pool-empty';return null}LASTG=it.g||it.f;src=it.f}
    if(!src){WHY='error';return null}v.video=add(src);v.sound=!!o.sound}
  if(v.type==='treatment'){
    const all=o.items||[],items=all.filter(x=>x.t1||x.t2);if(!items.length){WHY='no-items';return null}
    if(!TD[raw._at])TD[raw._at]=deck(items.map((x,k)=>({...x,_k:k})),Math.max(0,Math.min(2,items.length-2)));
    const r=PICK!=null?all[PICK]:null,t=LOC(r&&(r.t1||r.t2)?r:TD[raw._at]());
    Object.assign(v,{kicker:t.kicker||'',title:[t.t1,t.t2].filter(Boolean).join(' '),body:t.body||'',facts:cleanFacts(t.facts),img:add(t.img),o:{...o,...t,bg:t.bg||o.bg}});if(!t.img)v.bg=add(t.bg||bg)}
  if(v.type==='case'){
    const it=LOC(pickDeck(o.pool)());if(!it){WHY='pool-empty';return null}
    v.it=it;v.kicker=v.kicker||(v.title?'':T('ba'));v.note=o.note||T('consent');v.tags=[it.m,it.v].filter(Boolean);
    v.cells=it.b?[{m:add(it.b),lab:'b',logos:true},{m:add(it.f),lab:'a',logos:true}]:[{m:add(it.f),lab:it.lay==='v'?'v':'h',logos:true}]}
  if(v.type==='casewall'){
    const d=pickDeck(o.pool),out=[];for(let k=0;k<(+o.n||3);k++){const it=d(x=>!x.b&&!out.includes(x));if(!it)break;out.push(it)}
    if(!out.length){WHY='no-composites';return null}v.cells=out.map(LOC).map(it=>({m:add(it.f),lab:it.lay==='v'?'v':'h',logos:true,cap:it.m||''}))}
  if(v.type==='strip'){const it=(o.items||[]).filter(x=>x.img).map(LOC);if(!it.length){WHY='no-items';return null}v.cells=it.map(x=>({m:add(x.img),cap:x.label||''}))}
  if(v.type==='gallery'){const d=pickDeck(o.pool);v.pool=[];for(let k=0;k<4;k++){const it=d(x=>!v.pool.some(y=>y.src===x.f));if(!it)break;v.pool.push(add(it.f))}if(!v.pool.length){WHY='pool-empty';return null}}
  if(v.type==='news'){
    if(!NEWS.length){WHY='no-news';return null}const n=Math.min(+o.n||3,3,NEWS.length);
    v.news=Array.from({length:n},(_,k)=>NEWS[(NI+k)%NEWS.length]).map(x=>({cat:x.cat,t:x.t,src:x.src,ago:ago(x.at),img:x.img?{src:x.img}:null}));v.opt=v.news.map(x=>x.img).filter(Boolean);NI=(NI+n)%NEWS.length}
  if(v.type==='weather'){if(!wxFresh())return null;v.wx=wxModel();v.title=v.title||T('wx')}
  return v}
/* oranlar gelince modele yaz; açılamayan dosya modelden düşer */
function settle(v){
  v.missing=v.media.filter(m=>AR[m.src]===0).map(m=>m.src);v.media.forEach(m=>{m.ar=AR[m.src]===0?0:AR[m.src]||(m.vid?1.778:1.5)});
  if(v.img&&!v.img.ar)v.img=null;if(v.bg&&!v.bg.ar)v.bg=null;
  if(v.cells)v.cells=v.cells.filter(c=>c.m.ar);
  if(v.news)v.news.forEach(x=>{if(x.img&&!(x.img.ar=AR[x.img.src]))x.img=null});
  /* galeri: ekranı dolduracak kadar foto (oran toplamı 2,2'ye ulaşınca dur) */
  if(v.pool&&THEME.pool)v.pool=THEME.pool(v.pool.filter(m=>m.ar));
  else if(v.pool){let s=0;v.pool=v.pool.filter(m=>{if(!m.ar||s>=2.15)return false;s+=m.ar;return true})}
  return !(v.cells&&!v.cells.length)&&!(v.pool&&!v.pool.length)&&!(v.type==='video'&&!v.video.ar)&&!(v.type==='photo'&&!v.img)}

/* ---------- alt yazı: tek tek, yumuşak geçişle ---------- */
let TK=[],TKi=0,tkT=0,tkNow=null;
function ticker(fresh){
  const wx=wxFresh()?`${Math.round(WX.current.temperature_2m)}°, ${T('cond')[condIdx(WX.current.weather_code)].toLocaleLowerCase(LANG)}`:'';
  const own=(SET.ticker||[]).filter(x=>x.text||x.label).map(LOC).map(x=>{const t=String(x.text||'');return{b:x.label,t:t==='{hava}'?(wx&&(BRAND.city?BRAND.city+' ':'')+wx):t.includes('{hava}')?(wx?t.replaceAll('{hava}',wx):''):t}}).filter(x=>x.t);
  const live=LIVE.filter(x=>!x.until||x.until>Date.now()).map(x=>({b:x.label,t:x.text,s:x.src}));
  const news=SET.newsInTicker?NEWS.slice(0,8).map(x=>({b:x.cat,t:x.t,s:x.src})):[];
  TK=[];const L=Math.max(own.length,live.length,news.length);for(let k=0;k<L;k++)[own[k],live[k],news[k]].forEach(x=>x&&TK.push(x));
  if(!TK.length)TK=[{b:BRAND.name,t:BRAND.city||T('hello')}];
  if(fresh){TKi=0;clearInterval(tkT);tkT=0}
  if(!tkT){nextTicker();tkT=setInterval(nextTicker,9000)}}
function nextTicker(){tkNow=TK[TKi++%TK.length];drawTicker()}
function drawTicker(){
  const host=$('[data-tk]');if(!host||!tkNow||!host.clientWidth)return;
  const x=tkNow,el=document.createElement('div');el.className='tki';el.innerHTML=`${x.b?`<b>${esc(x.b)}</b>`:''}<span>${esc(x.t)}</span>${x.s?`<small>${esc(x.s)}</small>`:''}`;host.appendChild(el);
  const over=()=>el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1,sp=el.querySelector('span');
  let fs=parseFloat(getComputedStyle(el).fontSize);while(over()&&fs>27){fs-=1;el.style.fontSize=fs+'px'}
  if(over())el.classList.add('two');
  if(over()){const w=String(x.t).split(/\s+/);while(w.length>1&&over()){w.pop();sp.textContent=w.join(' ').replace(/[\s,;:.·-]+$/,'')+'…'}}
  if(STILL&&!PLAY)el.classList.add('on');else requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add('on')));
  [...host.children].forEach(p=>{if(p===el)return;p.classList.remove('on');if(STILL&&!PLAY)p.remove();else setTimeout(()=>p.remove(),700)})}

/* ---------- slayt akışı ---------- */
let slides=[],i=0,t=0,cur=null,turn=0,stopRun=null;
const live=()=>!STILL||PLAY;
function leave(s){
  if(!s)return;stopRun?.();stopRun=null;s.classList.remove('on');s.classList.add('off');
  s.querySelectorAll('video').forEach(v=>{v.onended=v.onloadedmetadata=v.onerror=null;v.pause()});if(s._v?.sound)MUSIC.hold(false);
  if(live())setTimeout(()=>s.remove(),1300);else s.remove()}
async function show(k,guard=0){
  if(!slides.length)return;clearTimeout(t);const my=++turn,nk=(k+slides.length)%slides.length,raw=slides[nk];
  let v=null;WHY='';try{v=model(raw);if(v)THEME.prep?.(v)}catch(e){console.warn(e);WHY='error'}
  if(v){await within(Promise.all([document.fonts?.ready,...v.media.map(m=>measure(m.src)),within(Promise.all((v.opt||[]).map(m=>measure(m.src))),2500)]),6000);if(my!==turn)return;if(!settle(v))v=null}
  if(!v){
    if(PREVIEW&&!PLAY){leave(cur);cur=null;i=nk;$('#slides').innerHTML='<section class="slide on"></section>';THEME.place?.(null);post({type:'rendered',at:RENDER_AT,ok:false,reason:WHY||'error',fit:[],missing:[],ticker:TK.slice(0,40)});return}
    if(guard<slides.length)return show(nk+1,guard+1);
    /* gösterecek hiçbir şey yok: logo ve saat ekranı */
    v={type:'cover',kicker:'',title:BRAND.name,body:BRAND.city,facts:[],sec:20,n:0,media:[],missing:[]}}
  const s=document.createElement('section');s.className='slide t-'+v.type;s._v=v;s._at=raw._at;
  try{s.innerHTML=THEME.render(v)}catch(e){console.error(e);if(guard<slides.length)return show(nk+1,guard+1);return}
  /* çengelli ve noktalı büyük harfler alt satıra değmesin */
  s.querySelectorAll('h1').forEach(h=>{if(/[ŞÇşç]|\s\S*[İÖÜĞ]/.test(h.textContent))h.classList.add('dz')});
  const old=cur;i=nk;cur=s;$('#slides').appendChild(s);drawQR();tick();paintWxBits();
  const fit=fitText(s);leave(old);THEME.place?.(v);drawTicker();
  if(live()){s.offsetWidth;requestAnimationFrame(()=>requestAnimationFrame(()=>s.classList.add('on')))}else s.classList.add('on');
  stopRun=THEME.run?.(s,v,live())||null;
  s.querySelectorAll('video:not(.vid)').forEach(x=>x.play().catch(()=>{}));
  post({type:'rendered',at:PLAY?raw._at:RENDER_AT,ok:true,reason:'',fit,missing:v.missing||[],ticker:TK.slice(0,40)});
  const vid=s.querySelector('video.vid');if(vid)playVideo(s,vid,v);else if(live())t=setTimeout(()=>show(i+1),v.sec*1000);
  beat();
  /* sıradaki slaytın sabit fotoğraflarını önden al */
  if(live()){const n=slides[(i+1)%slides.length];if(n){measure(n.img);if(n.bg)measure(n.bg)}}}
/* video slaytı sonuna kadar oynar; "sesli" ise müzik durur */
function playVideo(s,x,v){
  x.muted=!v.sound||PREVIEW;if(v.sound&&!PREVIEW)MUSIC.hold(true);let done=false;
  const next=()=>{if(cur===s&&live())show(i+1)};
  const start=()=>{if(done||cur!==s)return;done=true;clearTimeout(t);const d=isFinite(x.duration)&&x.duration>0?x.duration:v.sec;if(live())t=setTimeout(next,(d+1.5)*1000)};
  if(x.readyState>=1)start();else{x.onloadedmetadata=start;if(live())t=setTimeout(()=>{if(!done)next()},20000)}
  x.onended=next;x.onerror=next;x.play().catch(()=>{x.muted=true;x.play().catch(()=>{})})}

/* QR kütüphanesi CDN'de: açılışı bekletmez, gelince kareler çizilir */
function drawQR(){if(typeof QRCode==='undefined')return;$$('.qr:empty').forEach(q=>{try{new QRCode(q,{text:q.dataset.qr,width:320,height:320,colorDark:'#000',colorLight:'#fff'})}catch(e){}})}
function loadQR(){const j=document.createElement('script');j.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';j.async=true;j.onload=drawQR;j.onerror=()=>{j.remove();setTimeout(loadQR,5*60e3)};document.head.appendChild(j)}
if(!THUMB)addEventListener('load',loadQR,{once:true});

/* ---------- ekran menüsü: yukarı/aşağı açar ve satır değiştirir, sol/sağ seçer ---------- */
const menu={on:false,row:0,t:0};
function menuRows(){return[{name:T('look'),opts:Object.entries(LOOKS).map(([k,L])=>[k,L.name[LANG]]),cur:LOOK,set:setLook},{name:T('lang'),opts:Object.entries(LANGS),cur:LANG,set:setLang}]}
function drawMenu(){
  $('#menu').innerHTML=menuRows().map((r,k)=>`<div class="mr${k===menu.row?' f':''}"><b>${esc(r.name)}</b><div>${r.opts.map(([id,n])=>`<span class="${id===r.cur?'on':''}">${esc(n)}</span>`).join('')}</div></div>`).join('')+`<p>${esc(T('hint'))}</p>`;
  $('#menu').classList.add('on');menu.on=true;clearTimeout(menu.t);menu.t=setTimeout(closeMenu,7000)}
function closeMenu(){clearTimeout(menu.t);menu.on=false;$('#menu').classList.remove('on')}
function menuMove(d){if(menu.on)menu.row=(menu.row+d+2)%2;else menu.row=0;drawMenu()}
async function menuPick(d){const r=menuRows()[menu.row],k=r.opts.findIndex(o=>o[0]===r.cur);drawMenu();await r.set(r.opts[(k+d+r.opts.length)%r.opts.length][0]);if(menu.on)drawMenu()}
function setLook(id){if(id===LOOK||!LOOKS[id]||!RAW)return;store.set(KEY_LOOK,JSON.stringify({look:id,at:SET.lookAt||0}));leave(cur);cur=null;applyLook();show(i)}
async function setLang(l){
  if(l===LANG||!RAW)return;LANG=l;store.set('rp-tv-lang',l);document.documentElement.lang=l;NEWS=[];NI=0;TD={};
  await loadNews();leave(cur);cur=null;applyLook();ticker(true);show(i)}
/* Android 2.0 her tuşu tvKey ile gönderir. 1.x sürümleri yukarı/aşağıda flipLang(), sol/sağda go(i±1) çağırır: menü açıkken o çağrılar da menüye gider */
function tvKey(k){
  if(k==='up'||k==='down')menuMove(k==='up'?-1:1);
  else if(k==='left'||k==='right'){const d=k==='left'?-1:1;if(menu.on)menuPick(d);else show(i+d)}
  else if((k==='ok'||k==='back')&&menu.on){closeMenu();return true}
  else return false;
  return true}
function flipLang(){menuMove(1)}
function go(k){if(menu.on&&k!==i)return menuPick(k<i?-1:1);show(k)}
if(!PREVIEW)addEventListener('keydown',e=>{
  const k={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'ok',Escape:'back'}[e.key];
  if(k){if(!e.repeat&&tvKey(k))e.preventDefault();return}
  if(e.key==='MediaPlayPause'||e.key===' ')MUSIC.toggle();if(e.key==='MediaTrackNext')MUSIC.next()});

/* ---------- veri ---------- */
const CACHE='rp-tv-content';
async function getJSON(url,key){
  try{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw 0;const c=await r.json();store.set(key,JSON.stringify(c));return c}
  catch(e){try{return JSON.parse(store.get(key))}catch(_){return null}}}
async function loadNews(){const en=LANG==='en',n=await getJSON(en?'/api/news?lang=en':'/api/news',en?'rp-tv-news-en':'rp-tv-news');if(n&&n.items){NEWS=n.items;NI=NEWS.length?NI%NEWS.length:0;ticker()}}
async function loadLive(){const n=await getJSON('/api/live','rp-tv-live');if(n&&n.items){LIVE=n.items.filter(x=>!x.until||x.until>Date.now());ticker()}}
async function loadCams(){if(!(RAW?.slides||[]).some(s=>s?.type==='cam'&&s.on!==false))return;const n=await getJSON('/api/cams','rp-tv-cams');if(n&&n.items){CAMS=n.items;CAMS.forEach(x=>measure(x.img))}}
let ver=null,booted=false;
async function start(c,at){
  RAW=c;SET=c.settings||{};POOLS=c.pools||{};D={};TD={};applyBrand();await within(Promise.all([readLogo(BRAND.logo),readLogo(BRAND.logo2),loadCams()]),3000);if(RAW!==c)return;
  leave(cur);cur=null;applyLook();slides=(c.slides||[]).map((o,n)=>({...o,_at:n})).filter(o=>o&&o.on!==false&&TYPES.has(o.type));
  ticker(true);if(!STILL)MUSIC.set(SET.music);
  if(!slides.length){$('#slides').innerHTML='';slides=PREVIEW?[]:[{type:'cover',t1:BRAND.name,body:BRAND.city,_at:0,sec:20}];if(PREVIEW)return}
  return show(Math.min(at||0,slides.length-1))}

/* ekran kalp atışı (paneldeki "Ekran durumu") */
const SID=(()=>{let v=store.get('rp-tv-id');if(!v){v=Math.random().toString(36).slice(2,10);store.set('rp-tv-id',v)}return v})();
let beatAt=0;
function beat(force){
  if(STILL)return;const n=Date.now();if(!force&&n-beatAt<10000)return;beatAt=n;const o=cur?._v||{};
  fetch('/api/beat',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({id:SID,ver:PLAYER_VER,version:ver,at:i+1,of:slides.length,type:o.type||'',title:(o.title||'').slice(0,60),look:LOOK,
    w:document.documentElement.clientWidth,h:document.documentElement.clientHeight,ua:navigator.userAgent.slice(0,120),wx:wxFresh(),music:MUSIC.state()})}).catch(()=>{})}

/* panel önizlemesi: içerik postMessage ile gelir, /api/content okunmaz */
async function onMsg(e){
  if(e.origin!==location.origin||e.source!==parent)return;const m=e.data||{};
  if(m.type==='render'){
    PLAY=false;clearTimeout(t);document.documentElement.classList.add('still');PICK=Number.isInteger(m.pick)?m.pick:null;RENDER_AT=m.at;NI=0;
    if((m.lang==='en'||m.lang==='tr')&&m.lang!==LANG){LANG=m.lang;document.documentElement.lang=LANG;NEWS=[];await loadNews()}
    const o=(m.content?.slides||[])[m.at];if(!o)return post({type:'rendered',at:m.at,ok:false,reason:'error',fit:[],missing:[],ticker:[]});
    await start({...m.content,slides:[{...o,on:true}]},0);
    if(!slides.length)post({type:'rendered',at:m.at,ok:false,reason:'unknown-type',fit:[],missing:[],ticker:TK.slice(0,40)})}
  if(m.type==='play'){PLAY=true;PICK=null;document.documentElement.classList.remove('still');start(m.content,(m.content.slides||[]).slice(0,m.at||0).filter(o=>o.on!==false&&TYPES.has(o.type)).length)}
  if(m.type==='stop'){PLAY=false;clearTimeout(t);document.documentElement.classList.add('still')}
  if(m.type==='refresh')Promise.allSettled([loadNews(),loadLive()]).then(()=>post({type:'ticker',ticker:TK.slice(0,40)}))}

document.documentElement.lang=LANG;
function boot(){
  if(PREVIEW){
    addEventListener('message',onMsg);
    within(Promise.allSettled([loadNews(),loadLive()]),3000).then(()=>post({type:'ready',ver:PLAYER_VER,bg:{}}));
    setInterval(()=>loadWx().then(()=>ticker()),15*60e3);return}
  Promise.all([getJSON('/api/content',CACHE),loadNews(),loadLive()]).then(async([c])=>{
    booted=true;c=c||{version:null,settings:{},pools:{},slides:[]};ver=c.version;
    if(STILL){SET=c.settings||{};applyBrand();await within(loadWx(),5000)}
    start(c,(+location.hash.slice(1)||1)-1);setInterval(()=>loadWx().then(()=>ticker()),15*60e3)});
  if(STILL)addEventListener('hashchange',()=>show((+location.hash.slice(1)||1)-1))}
/* panelde "Ekrana gönder" denince ekran kendini yeniler */
async function refresh(){const c=await getJSON('/api/content',CACHE);if(c&&c.version!==ver){ver=c.version;start(c)}}
if(!STILL){
  /* EventSource ağ kopmasında kendi bağlanır; HTTP hatasında kapanır, o zaman yeniden kur */
  const sse=()=>{try{const es=new EventSource('/api/events');
    es.addEventListener('update',refresh);es.addEventListener('news',loadNews);es.addEventListener('live',loadLive);es.addEventListener('cams',loadCams);
    es.addEventListener('reload',e=>{let d={};try{d=JSON.parse(e.data)}catch(_){}if(!d.id||d.id===SID)location.reload()});
    es.onopen=()=>{if(booted)refresh();loadLive()};es.onerror=()=>{if(es.readyState===2)setTimeout(sse,10000)}}catch(e){setTimeout(sse,10000)}};
  sse();setInterval(refresh,5*60e3);setInterval(loadNews,20*60e3);setInterval(loadLive,5*60e3);setInterval(()=>beat(true),30000);
  /* gece 04.00 tam yenileme */
  setInterval(()=>{const d=localNow();if(d.getHours()===4&&d.getMinutes()===0)location.reload()},60e3)}
boot();

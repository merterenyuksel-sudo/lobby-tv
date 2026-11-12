/* ===== TV içerik motoru: /api/content (panelden), /api/news (haber), /api/live (dışarıdan gelen şerit yazıları) =====
   Kurallar: fotoğraflar kırpılmaz (ortak yükseklikte, gerçek oranında), yazı taşmaz (sığmazsa küçülür),
   bir slaytta tek prosedür, önce/sonra etiketleri fotoğrafın dışında. */
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PREVIEW=/[?&]preview\b/.test(location.search);
const STILL=PREVIEW||/still/.test(location.search);if(STILL)document.documentElement.classList.add('still');
const PLAYER_VER='3';let PLAY=false,PICK=null,WHY='',RENDER_AT=0;
const post=m=>{if(PREVIEW)parent.postMessage(m,location.origin)};

const BG={cover:'',weather:'',news:'',treatment:'',case:'',casewall:'',strip:'',gallery:'',doctor:'',procedure:'',announce:'',video:'',photo:''};
/* marka ve tema: panelde "Marka ve tema" sayfasından gelir (settings.brand, settings.theme) */
let BRAND={name:'Lobby TV',city:'',logo:'',logo2:'',bg:''};
const logos=()=>BRAND.logo||BRAND.logo2?`<div class="logos">${BRAND.logo?`<img src="${esc(BRAND.logo)}" alt="">`:''}${BRAND.logo2?`<img class="h" src="${esc(BRAND.logo2)}" alt="">`:''}</div>`:'';
const HEX=/^#[0-9a-f]{6}$/i;
function setImg(el,src){if(!el)return;el.hidden=!src;if(src)el.src=src;else el.removeAttribute('src')}
function applyBrand(set){
  const b=set?.brand||{},t=set?.theme||{},root=document.documentElement.style;
  BRAND={...BRAND,name:b.name||'Lobby TV',city:b.city||'',logo:b.logo||'',logo2:b.logo2||'',bg:b.bg||''};
  document.title=BRAND.name;
  [['accent','--teal'],['mid','--green'],['deep','--deep'],['muted','--silver']].forEach(([k,v])=>{if(HEX.test(t[k]||''))root.setProperty(v,t[k]);else root.removeProperty(v)});
  if(HEX.test(t.deep||''))root.setProperty('--deep-rgb',[1,3,5].map(i=>parseInt(t.deep.slice(i,i+2),16)).join(','));else root.removeProperty('--deep-rgb');
  setImg($('#bar .mono'),BRAND.logo);setImg($('#bar .ht'),BRAND.logo2);
  Object.keys(BG).forEach(k=>{if(k!=='photo')BG[k]=BRAND.bg});
  STR.tr.wxk=BRAND.city?BRAND.city+' hava durumu':'Hava durumu';STR.en.wxk=BRAND.city?BRAND.city+' weather':'Weather';
  document.getElementById('tpl-weather').content.querySelector('.kicker').textContent=T('wxk');
  let tz=b.tz||'Europe/Istanbul';try{new Intl.DateTimeFormat('en',{timeZone:tz})}catch(e){tz='Europe/Istanbul'}
  const at=Number.isFinite(+b.lat)&&Number.isFinite(+b.lon)&&b.lat!==''&&b.lat!=null&&b.lon!==''&&b.lon!=null?[+b.lat,+b.lon]:null;
  const moved=String(at)!==String(WXAT)||tz!==TZ;TZ=tz;WXAT=at;
  if(moved){if(typeof tick==='function')tick();if(at)loadWx().then(()=>{if(CFG)ticker()})}
}
const ICONS=[
 '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/></svg>',
 '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/></svg>',
 '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v7M8 7v.5M12 17v-4a2 2 0 0 1 4 0v4M12 10v7"/></svg>'];
window.logosHtml=logos;
const isVid=f=>/\.(mp4|webm|m4v)$/i.test(f||'');

/* yazı parçaları */
const kick=(t,d='d1')=>t?`<div class="kicker in ${d}">${esc(t)}</div>`:'';
const hl=(o,cls='')=>o.t1||o.t2?`<div class="hl ${cls} in d2">${o.t1?`<div>${esc(o.t1)}</div>`:''}${o.t2?`<div><span class="l2">${esc(o.t2)}</span></div>`:''}</div>`:'';
const hlInline=o=>`<div class="hl sm in d2" style="margin-top:.25em"><div>${esc(o.t1||'')}${o.t2?` <span class="l2" style="margin-left:.08em">${esc(o.t2)}</span>`:''}</div></div>`;
const body=(t,d='d3')=>t?`<div class="body in ${d}">${esc(t)}</div>`:'';
const facts=(f,cls='facts',d='d4')=>(f||[]).filter(x=>x&&(x.v||x.l)).length?`<div class="${cls} in ${d}">${f.filter(x=>x&&(x.v||x.l)).slice(0,3).map(x=>`<div class="fact"><b>${esc(x.v)}</b><span>${esc(x.l)}</span></div>`).join('')}</div>`:'';
const header=(o,right='')=>`<div class="top" data-fit="w"><div>${kick(o.kicker)}${hlInline(o)}</div>${right}</div>`;

/* fotoğraf hücresi: kırpılmaz; boyutu sizeRow verir */
function cell(src,{labs='',cap='',capT=false,logos=false,d='d2'}={}){
  const media=isVid(src)?`<video src="${esc(src)}" muted playsinline loop preload="auto"></video>`:`<img src="${esc(src)}" alt="">`;
  const B=esc(T('before')),A=esc(T('after'));
  const L=labs==='b'?`<div class="labs"><span><i>${B}</i></span></div>`
    :labs==='a'?`<div class="labs"><span class="a"><i>${A}</i></span></div>`
    :labs==='h'||labs==='v'?`<div class="labs"><span><i>${B}</i></span><span class="a"><i>${A}</i></span></div>`:'';
  return `<div class="cell in ${d}${labs==='v'?' v':''}">${L}<div class="ph">${media}${logos?window.logosHtml():''}</div>${cap?`<div class="cap"><i${capT?' class="t"':''}>${esc(cap)}</i></div>`:''}</div>`;
}
/* vaka: {b,f} çift ya da {f} birleşik foto (lay: 'h' yan yana, 'v' alt alta) */
function caseCells(it){
  if(it.b)return cell(it.b,{labs:'b',logos:true,d:'d2'})+cell(it.f,{labs:'a',logos:true,d:'d3'});
  return cell(it.f,{labs:it.lay==='v'?'v':'h',logos:true});
}
function sizeRow(row){
  const cells=[...row.querySelectorAll(':scope>.cell')];if(!cells.length)return;
  cells.forEach(c=>{const m=c.querySelector('.ph img');if(m&&!m.naturalWidth&&!m._rs){m._rs=1;m.addEventListener('load',()=>sizeRow(row),{once:true})}});
  const W=row.clientWidth,H=row.clientHeight,gap=parseFloat(getComputedStyle(row).columnGap)||28;
  let sar=0,ew=0,eh=0;
  const info=cells.map(c=>{const m=c.querySelector('.ph img,.ph video');
    const ar=(m.naturalWidth||m.videoWidth)?(m.naturalWidth||m.videoWidth)/(m.naturalHeight||m.videoHeight):(+m.dataset.ar||1);
    const v=c.classList.contains('v');const lab=c.querySelector('.labs'),cap=c.querySelector('.cap');
    const h=(!v&&lab?62:0)+(cap?72:0);sar+=ar;ew+=v?66:0;eh=Math.max(eh,h);return{c,ar}});
  const h=Math.floor(Math.min(H-eh,(W-gap*(cells.length-1)-ew)/sar));
  info.forEach(({c,ar})=>{const p=c.querySelector('.ph');p.style.width=Math.floor(h*ar)+'px';p.style.height=h+'px';
    const v=c.classList.contains('v');if(v)c.querySelector('.labs').style.height=h+'px'});
}
/* yazı sığmazsa küçült */
function fitText(s){
  s.classList.add('measure');const rep=[];
  s.querySelectorAll('[data-fit]').forEach(el=>{
    el.style.fontSize='';let fs=parseFloat(getComputedStyle(el).fontSize),n=0;const fs0=fs;
    const wOnly=el.dataset.fit==='w';
    while(((!wOnly&&el.scrollHeight>el.clientHeight+1)||el.scrollWidth>el.clientWidth+1)&&n++<40){fs*=.95;el.style.fontSize=fs+'px'}
    rep.push({block:el.classList.contains('top')?'top':el.classList.contains('news')?'news':'col',scale:+(fs/fs0).toFixed(3)});
  });
  s.offsetWidth;s.classList.remove('measure');return rep;
}
function whenLoaded(s){
  /* haber küçük resimleri beklenmez: dış sunucu yavaşsa yazı görünmez kalmasın */
  const ms=[...s.querySelectorAll('.ph img, .cover-logo')].filter(m=>!m.complete).map(m=>new Promise(ok=>{m.addEventListener('load',ok,{once:true});m.addEventListener('error',ok,{once:true})}));
  const vs=[...s.querySelectorAll('.ph video')].filter(v=>v.readyState<1).map(v=>new Promise(ok=>{v.addEventListener('loadedmetadata',ok,{once:true});v.addEventListener('error',ok,{once:true});setTimeout(ok,4000)}));
  return Promise.race([Promise.all([document.fonts?document.fonts.ready:0,...ms,...vs]),new Promise(ok=>setTimeout(ok,6000))]);
}

/* slayt yapıları */
const BUILD={
  cover:o=>`<div class="split"><div class="col wide" data-fit>
      ${BRAND.logo?`<img class="cover-logo in d1" src="${esc(BRAND.logo)}" alt="">`:''}
      ${kick(o.kicker,'d2')}${hl(o)}${body(o.body)}</div><div class="media"></div></div>`,
  procedure:o=>`<div class="split${o.rev?' rev':''}"><div class="col" data-fit>${kick(o.kicker)}${hl(o)}${body(o.body)}${facts(o.facts)}</div>
      <div class="media">${o.img?`<div class="row">${cell(o.img,{d:'d2'})}</div>`:''}</div></div>`,
  case:o=>`${header({...o,kicker:o.kicker||T('ba')},'<div class="chips in d3" data-chips></div>')}<div class="below"><div class="row" data-case></div></div>
      <div class="note in d4">${esc(o.note||T('consent'))}</div>`,
  casewall:o=>`${header(o)}<div class="below"><div class="row" data-wall></div></div>`,
  strip:o=>{const it=(o.items||[]).filter(x=>x.img).map(LOC);return `${header(o)}<div class="below"><div class="row">${it.map((x,k)=>cell(x.img,{cap:x.label,capT:k===it.length-1,d:'d'+Math.min(5,k+2)})).join('')}</div></div>`},
  gallery:o=>`${header(o)}<div class="below"><div class="row" data-gal></div></div>`,
  treatment:o=>`<div data-tr style="position:absolute;inset:0"></div>`,
  doctor:o=>`<div class="split rev"><div class="col" data-fit>${kick(o.kicker)}${hl(o,'sm')}${body(o.body)}
      <div class="handles in d4">${(o.handles||[]).map((h,k)=>h?`<div>${ICONS[k]||''}${esc(h)}</div>`:'').join('')}</div>
      ${o.qr?`<div class="qr-row in d5"><div class="qr"></div><span>${esc(o.cta||'')}</span></div>`:''}</div>
      <div class="media">${o.img?`<div class="row">${cell(o.img,{d:'d1'})}</div>`:''}</div></div>`,
  news:o=>`${header(o)}<div class="below" style="left:110px;right:110px"><div class="news" data-news data-fit></div></div>`,
  video:o=>`<video class="vid" src="${esc(o.src||o.img)}" playsinline preload="auto" muted></video>`,
  photo:o=>`<div class="below" style="top:60px"><div class="row">${cell(o.img,{d:'d1'})}</div></div>`,
};
BUILD.announce=BUILD.procedure;BUILD.timeline=BUILD.strip;

function trHTML(t){
  const right=t.img?`<div class="media"><div class="row">${cell(t.img,{d:'d3'})}</div></div>`:facts(t.facts,'bigfacts','d3');
  return `<div class="split"><div class="col" data-fit>${kick(t.kicker)}${hl(t)}${body(t.body)}</div>${right}</div>`;
}

/* karışık sıra, son gösterilenler hemen tekrar gelmez */
const shuffle=a=>{for(let k=a.length-1;k>0;k--){const j=Math.random()*(k+1)|0;[a[k],a[j]]=[a[j],a[k]]}return a};
function deck(pool,mem){let q=[],rec=[];return (pred=()=>true)=>{
  let k=q.findIndex(pred);
  if(k<0){const ex=new Set([...q,...rec].map(x=>x._k));q=q.concat(shuffle(pool.filter(x=>!ex.has(x._k))));k=q.findIndex(pred);
    if(k<0){q=q.concat(shuffle(pool.filter(pred)));k=q.findIndex(pred)}}
  if(k<0)return null;const it=q.splice(k,1)[0];rec.push(it);if(rec.length>mem)rec.shift();return it}}
let POOLS={},D={},NEWS=[],NI=0,LIVE=[],CFG={};
function poolDeck(name){
  if(!D[name]){const items=(POOLS[name]?.items||[]).filter(x=>x.f).map(x=>({...x,_k:(x.b||'')+'|'+x.f}));D[name]=deck(items,Math.max(0,Math.min(4,items.length-2)))}
  return D[name]}
/* önizleme: PICK verilirse rastgele deste yerine sabit sıra */
const seq=(list,start)=>{let k=start;return (pred=()=>true)=>{for(let n=0;n<list.length;n++){const it=list[k++%list.length];if(pred(it))return it}return null}};
const pickDeck=name=>PICK!=null?seq((POOLS[name]?.items||[]).filter(x=>x.f),PICK):poolDeck(name);
const ARS={};function preload(f){if(!f||ARS[f]||isVid(f))return;const im=new Image();im.onload=()=>ARS[f]=im.naturalWidth/im.naturalHeight;im.src=f}

/* slayt gösterilmeden hemen önce içeriği doldur; false = bu tur atla */
function fill(s){
  const o=s._cfg;
  const cs=s.querySelector('[data-case]');
  if(cs){const it=LOC(pickDeck(o.pool)());if(!it){WHY='pool-empty';return false}cs.innerHTML=caseCells(it);
    s.querySelector('[data-chips]').innerHTML=[it.m?`<span class="chip t">${esc(it.m)}</span>`:'',it.v?`<span class="chip">${esc(it.v)}</span>`:''].join('')}
  const wall=s.querySelector('[data-wall]');
  if(wall){const d=pickDeck(o.pool),out=[];for(let k=0;k<(+o.n||3);k++){const it=d(x=>!x.b&&!out.includes(x));if(!it)break;out.push(it)}
    if(!out.length){WHY='no-composites';return false}wall.innerHTML=out.map(LOC).map((it,k)=>cell(it.f,{labs:it.lay==='v'?'v':'h',logos:true,cap:it.m||'',d:'d'+(k+2)})).join('')}
  const gal=s.querySelector('[data-gal]');
  if(gal){const d=pickDeck(o.pool),H=560,MAXW=1820,GAP=28;let w=0,out=[],tries=0;
    while(tries++<12&&out.length<4){const it=d(x=>!out.includes(x.f));if(!it)break;const iw=H*(ARS[it.f]||.75);
      if(out.length&&w+GAP+iw>MAXW){if(out.length>=2)break;continue}out.push(it.f);w+=(out.length>1?GAP:0)+iw}
    if(!out.length){WHY='pool-empty';return false}gal.innerHTML=out.map((f,k)=>cell(f,{d:'d'+(k+2)})).join('')}
  const tr=s.querySelector('[data-tr]');
  if(tr){const items=(o.items||[]).filter(x=>x.t1||x.t2);if(!items.length){WHY='no-items';return false}
    if(!s._deck)s._deck=deck(items.map((x,k)=>({...x,_k:k})),Math.max(0,Math.min(2,items.length-2)));
    const raw=PICK!=null?(o.items||[])[PICK]:null;const t=LOC(raw&&(raw.t1||raw.t2)?raw:s._deck());tr.innerHTML=trHTML(t);setBg(s,t.bg||o.bg||BG.treatment)}
  const nw=s.querySelector('[data-news]');
  if(nw){if(!NEWS.length){WHY='no-news';return false}const n=+o.n||3,out=[];for(let k=0;k<Math.min(n,NEWS.length);k++)out.push(NEWS[(NI+k)%NEWS.length]);NI=(NI+n)%NEWS.length;
    nw.innerHTML=out.map((x,k)=>`<div class="nw in d${k+2}">${x.img?`<img class="nwi" src="${esc(x.img)}" alt="" onerror="this.remove()">`:''}<div><span class="chip${x.cat==='Sağlık turizmi'?' t':''}">${esc(x.cat)}</span><p>${esc(x.t)}</p><small>${esc(x.src)}, ${ago(x.at)}</small></div></div>`).join('');
    /* küçük resim sonradan gelince (ya da silinince) yazı alanı değişir: yeniden sığdır */
    nw.querySelectorAll('.nwi').forEach(m=>{if(m.complete)return;const re=()=>{if(cur===s&&s.classList.contains('ready'))fitText(s)};m.addEventListener('load',re,{once:true});m.addEventListener('error',re,{once:true})})}
  if(o.type==='weather'){if(!wxFresh())return false;renderWx()}
  return true;
}
function ago(at){const m=Math.round((Date.now()-at)/60e3);return T('ago')(m,Math.round(m/60))}
function setBg(s,img){const b=s.querySelector('.bg');if(b&&img)b.style.backgroundImage=`url('${img}')`}

function build(c){
  CFG=c;POOLS=c.pools||{};D={};
  const host=$('#slides');host.innerHTML='';
  (c.slides||[]).forEach((o,n)=>{
    if(o.on===false)return;let s;o=LOC(o);
    if(o.type==='weather'){s=document.getElementById('tpl-weather').content.firstElementChild.cloneNode(true)}
    else if(BUILD[o.type]){s=document.createElement('section');s.className='slide';
      const bg=o.bg??BG[o.type]??'';const veil=o.type==='cover'?'cover':['casewall','strip','gallery','news','case','photo','video'].includes(o.type)?'full':'';
      s.innerHTML=`<div class="bg${o.type==='cover'?' sharp':''}"></div><div class="veil ${veil}"></div>`+BUILD[o.type](o)}
    else return;
    s._cfg=o;s._at=n;s.dataset.sec=Math.max(4,+o.sec||10);host.appendChild(s);
    setBg(s,o.type==='photo'?o.img:(o.bg??BG[o.type]));
  });
  drawQR();
  Object.values(POOLS).forEach(p=>(p.items||[]).forEach(x=>{preload(x.f);preload(x.b)}));
  ticker(true);
}

/* QR kütüphanesi CDN'de: sayfa açılışını asla bekletmez, gelince kareler çizilir */
function drawQR(){if(typeof QRCode==='undefined')return;$$('.qr:empty').forEach(q=>{const o=q.closest('.slide')._cfg;try{new QRCode(q,{text:o.qr,width:150,height:150,colorDark:'#000',colorLight:'#fff'})}catch(e){}})}
function loadQR(){const j=document.createElement('script');j.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';j.async=true;j.onload=drawQR;j.onerror=()=>{j.remove();setTimeout(loadQR,5*60e3)};document.head.appendChild(j)}
if(document.readyState==='complete')loadQR();else addEventListener('load',loadQR,{once:true});

/* alt şerit: tek tek, yumuşak geçişle (kayan yazı yok) */
let TK=[],TKi=0,tkT;
function ticker(fresh){
  const wx=WX?.current?`${Math.round(WX.current.temperature_2m)}°, ${WTXT(WX.current.weather_code).toLowerCase()}`:'';
  const own=(CFG.settings?.ticker||[]).filter(x=>x.text||x.label).map(LOC).map(x=>({b:x.label,t:x.text==='{hava}'?(wx&&(BRAND.city?BRAND.city+' ':'')+wx):String(x.text||'').includes('{hava}')?(wx?x.text.replaceAll('{hava}',wx):''):x.text})).filter(x=>x.t);
  const live=LIVE.filter(x=>!x.until||x.until>Date.now()).map(x=>({b:x.label,t:x.text,s:x.src}));
  const news=CFG.settings?.newsInTicker?NEWS.slice(0,8).map(x=>({b:x.cat,t:x.t,s:x.src})):[];
  TK=[];const L=Math.max(own.length,live.length,news.length);
  for(let k=0;k<L;k++)[own[k],live[k],news[k]].forEach(x=>x&&TK.push(x));
  if(!TK.length)TK=[{b:BRAND.name,t:BRAND.city||'Hoş geldiniz'}];
  if(fresh){TKi=0;clearInterval(tkT);tkT=0}
  if(!tkT){showTk();tkT=setInterval(showTk,9000)}
}
function showTk(){
  const host=$('#tk');const x=TK[TKi++%TK.length];const el=document.createElement('div');el.className='tki';
  el.innerHTML=`${x.b?`<b>${esc(x.b)}</b>`:''}<span>${esc(x.t)}</span>${x.s?`<small>${esc(x.s)}</small>`:''}`;
  host.appendChild(el);const sp=el.querySelector('span');let fs=30;while(sp.scrollWidth>sp.clientWidth+1&&fs>24){fs-=1;el.style.fontSize=fs+'px'}
  /* 24px'te de sığmıyorsa iki satıra al; cümle yarıda kalmasın. İki satıra da sığmazsa kelime sınırından kes */
  if(sp.scrollWidth>sp.clientWidth+1){el.classList.add('two');el.style.fontSize='26px';
    if(sp.scrollHeight>sp.clientHeight+1){const w=String(x.t).split(/\s+/);while(w.length>1){w.pop();sp.textContent=w.join(' ').replace(/[\s,;:.·-]+$/,'')+'…';if(sp.scrollHeight<=sp.clientHeight+1)break}}}
  requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add('on')));
  [...host.children].slice(0,-1).forEach(p=>{p.classList.remove('on');setTimeout(()=>p.remove(),900)});
}

/* slayt akışı */
let slides=[],i=0,t,cur=null;const nav=$('#nav'),prog=$('#prog');
function leave(s){if(!s)return;s.classList.remove('on');
  s.querySelectorAll('video').forEach(v=>{v.pause();v.onended=v.onloadedmetadata=v.onerror=null});if(s._cfg?.sound)MUSIC.hold(false)}
function progress(sec){prog.style.transition='none';prog.style.width='0';prog.offsetWidth;prog.style.transition=`width ${sec}s linear`;prog.style.width='100%'}
function go(k,guard=0){
  if(!slides.length)return;clearTimeout(t);
  const nk=(k+slides.length)%slides.length,s=slides[nk];
  let ok=true;WHY='';try{ok=fill(s)!==false}catch(e){console.warn(e);ok=false;WHY=WHY||'error'}
  if(!ok&&PREVIEW&&!PLAY){leave(cur!==s?cur:null);i=nk;cur=s;s.classList.add('on','ready');
    post({type:'rendered',at:RENDER_AT,ok:false,reason:WHY||'error',fit:[],missing:[],ticker:TK.slice(0,40)});return}
  if(!ok&&guard<slides.length)return go(nk+1,guard+1);
  leave(cur!==s?cur:null);i=nk;cur=s;
  [...nav.children].forEach((b,j)=>b.classList.toggle('on',j===i));
  s.classList.remove('ready');s.classList.add('on');
  whenLoaded(s).then(()=>{if(cur!==s)return;s.querySelectorAll('.row').forEach(sizeRow);const fit=fitText(s);s.classList.add('ready');
    post({type:'rendered',at:PLAY?s._at:RENDER_AT,ok:true,reason:'',fit,
      missing:[...s.querySelectorAll('img')].filter(m=>m.complete&&!m.naturalWidth).map(m=>m.getAttribute('src')),
      ticker:TK.slice(0,40)})});
  s.querySelectorAll('.ph video').forEach(v=>{v.currentTime=0;v.play().catch(()=>{})});
  const sec=+s.dataset.sec,v=s.querySelector('video.vid');
  if(v)playVideo(s,v,sec);else{progress(sec);if(!STILL||PLAY)t=setTimeout(()=>go(i+1),sec*1000)}
  beat();
}
/* video slaytı: sonuna kadar oynar; "sesli" ise müzik durur */
function playVideo(s,v,sec){
  const o=s._cfg;v.currentTime=0;v.muted=!o.sound||PREVIEW;if(o.sound&&!PREVIEW)MUSIC.hold(true);
  const live=()=>!STILL||PLAY;let done=false;
  const start=()=>{if(done||cur!==s)return;done=true;clearTimeout(t);const d=isFinite(v.duration)&&v.duration>0?v.duration:sec;progress(d);if(live())t=setTimeout(()=>go(i+1),(d+1.5)*1000)};
  if(v.readyState>=1)start();else{v.onloadedmetadata=start;if(live())t=setTimeout(()=>{if(!done&&cur===s)go(i+1)},20000)}
  v.onended=()=>{if(cur===s&&live())go(i+1)};v.onerror=()=>{if(cur===s&&live())go(i+1)};
  v.play().catch(()=>{v.muted=true;v.play().catch(()=>{})});
}
/* dil değiştir: içerik ve haberler yeniden kurulur, müzik kesilmez */
let RAW=null,lgT,lgAt=0;
async function setLang(l){
  if(l===LANG||!RAW)return;LANG=l;try{localStorage.setItem('rp-tv-lang',l)}catch(e){}
  document.documentElement.lang=l;tick();NEWS=[];NI=0;
  const b=$('#lg');b.textContent=T('name');b.classList.add('on');clearTimeout(lgT);lgT=setTimeout(()=>b.classList.remove('on'),2500);
  await loadNews();const at=i;leave(cur);cur=null;applyBrand(RAW.settings);build(RAW);slides=$$('#slides .slide');go(Math.min(at,slides.length-1));
}
const flipLang=()=>{const n=Date.now();if(n-lgAt<700)return;lgAt=n;setLang(LANG==='en'?'tr':'en')};
document.documentElement.lang=LANG;
addEventListener('keyup',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown')flipLang()});
addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'||e.key==='l'||e.key==='L'){e.preventDefault();flipLang()}if(e.key==='ArrowRight')go(i+1);if(e.key==='ArrowLeft')go(i-1);if(e.key==='MediaPlayPause'||e.key===' ')MUSIC.toggle();if(e.key==='MediaTrackNext')MUSIC.next()});

function start(c,at){
  RAW=c;applyBrand(c.settings);
  leave(cur);cur=null;
  build(c);slides=$$('#slides .slide');nav.innerHTML='';
  slides.forEach((_,k)=>{const b=document.createElement('button');b.onclick=()=>go(k);nav.appendChild(b)});
  go(at||0);
  if(!STILL)MUSIC.set(c.settings?.music);
}
const CACHE='rp-tv-content';
async function getJSON(url,key){
  try{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw 0;const c=await r.json();if(!PREVIEW)try{localStorage.setItem(key,JSON.stringify(c))}catch(e){}return c}
  catch(e){try{return JSON.parse(localStorage.getItem(key))}catch(_){return null}}
}
async function loadNews(){const en=LANG==='en',n=await getJSON(en?'/api/news?lang=en':'/api/news',en?'rp-tv-news-en':'rp-tv-news');if(n&&n.items){NEWS=n.items;NI=NEWS.length?NI%NEWS.length:0;ticker()}}
async function loadLive(){const n=await getJSON('/api/live','rp-tv-live');if(n&&n.items){LIVE=n.items.filter(x=>!x.until||x.until>Date.now());ticker()}}
let ver=null,booted=false;
/* ekran kalp atışı (panelde ekran durumu) */
const SID=(()=>{try{let v=localStorage.getItem('rp-tv-id');if(!v){v=Math.random().toString(36).slice(2,10);localStorage.setItem('rp-tv-id',v)}return v}catch(e){return 'x'+Math.random().toString(36).slice(2,9)}})();
let beatAt=0;
function beat(force){if(STILL)return;const n=Date.now();if(!force&&n-beatAt<10000)return;beatAt=n;const o=cur?._cfg||{};
  fetch('/api/beat',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({id:SID,ver:PLAYER_VER,version:ver,at:i+1,of:slides.length,
    type:o.type||'',title:[o.t1,o.t2].filter(Boolean).join(' ').slice(0,60),w:document.documentElement.clientWidth,h:document.documentElement.clientHeight,
    ua:navigator.userAgent.slice(0,120),wx:!!WX?.current,music:MUSIC.state()})}).catch(()=>{})}
/* panel önizlemesi: postMessage ile içerik alır, /api/content okumaz */
function onMsg(e){
  if(e.origin!==location.origin||e.source!==parent)return;
  const m=e.data||{};
  if(m.type==='render'){
    PLAY=false;clearTimeout(t);document.documentElement.classList.add('still');
    PICK=Number.isInteger(m.pick)?m.pick:null;RENDER_AT=m.at;NI=0;
    if((m.lang==='en'||m.lang==='tr')&&m.lang!==LANG){LANG=m.lang;document.documentElement.lang=LANG;tick();NEWS=[];loadNews().then(()=>onMsg(e));return}
    const o=(m.content?.slides||[])[m.at];
    if(!o)return post({type:'rendered',at:m.at,ok:false,reason:'error',fit:[],missing:[],ticker:[]});
    start({...m.content,slides:[{...o,on:true}]},0);
    if(!slides.length)post({type:'rendered',at:m.at,ok:false,reason:'unknown-type',fit:[],missing:[],ticker:TK.slice(0,40)});
  }
  if(m.type==='play'){
    PLAY=true;PICK=null;document.documentElement.classList.remove('still');
    const before=(m.content.slides||[]).slice(0,m.at||0).filter(o=>o.on!==false&&(BUILD[o.type]||o.type==='weather')).length;
    start(m.content,before);
  }
  if(m.type==='stop'){PLAY=false;clearTimeout(t);document.documentElement.classList.add('still')}
  if(m.type==='refresh'){Promise.allSettled([loadNews(),loadLive()]).then(()=>post({type:'ticker',ticker:TK.slice(0,40)}))}
}
if(PREVIEW){
  addEventListener('message',onMsg);
  Promise.race([Promise.allSettled([loadNews(),loadLive(),loadWx()]),new Promise(ok=>setTimeout(ok,3000))])
    .then(()=>post({type:'ready',ver:PLAYER_VER,bg:BG}));
  setInterval(()=>loadWx().then(ticker),15*60e3);
}else{
  Promise.all([getJSON('/api/content',CACHE),loadNews(),loadLive(),STILL?loadWx():0]).then(([c])=>{
    booted=true;
    if(!c){$('#slides').innerHTML='<section class="slide on"><div class="split"><div class="col"><div class="hl"><div>Lobby TV</div></div></div></div></section>';return}
    ver=c.version;start(c,(+location.hash.slice(1)||1)-1);
    if(!STILL)loadWx().then(ticker);setInterval(()=>loadWx().then(ticker),15*60e3);
  });
}
if(STILL&&!PREVIEW)addEventListener('hashchange',()=>go((+location.hash.slice(1)||1)-1));
/* panelde "Kaydet" denince ekran kendini yeniler */
async function refresh(){const c=await getJSON('/api/content',CACHE);if(c&&c.version!==ver){ver=c.version;start(c)}}
if(!STILL){
  /* EventSource ağ kopmasında kendi bağlanır; HTTP hatasında (deploy sırasında 502/404) kapanır, o zaman yeniden kur */
  const sse=()=>{try{const es=new EventSource('/api/events');
    es.addEventListener('update',refresh);es.addEventListener('news',loadNews);es.addEventListener('live',loadLive);
    es.addEventListener('reload',e=>{let d={};try{d=JSON.parse(e.data)}catch(_){ }if(!d.id||d.id===SID)location.reload()});
    es.onopen=()=>{if(booted)refresh();loadLive()};
    es.onerror=()=>{if(es.readyState===2)setTimeout(sse,10000)}}catch(e){setTimeout(sse,10000)}};
  sse();
  setInterval(refresh,5*60e3);setInterval(loadNews,20*60e3);setInterval(loadLive,5*60e3);setInterval(()=>beat(true),30000);
}
/* gece 04:00 tam yenileme */
if(!PREVIEW)setInterval(()=>{const d=ist();if(d.getHours()===4&&d.getMinutes()===0)location.reload()},60e3);

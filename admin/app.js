/* Lobby TV Yönetim Paneli. Tek dosya, framework yok. Şifre JS tarafından asla okunmaz: tüm çağrılar tarayıcının Basic oturumuyla gider. */
'use strict';

/* ===== state ===== */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const SVGNS='http://www.w3.org/2000/svg';
const KEY_DRAFT='ktv-admin-draft',KEY_PREV='ktv-admin-draft-prev',KEY_DOCK='ktv-admin-dock';

const state={published:null,baseline:'',draft:null,undo:[],redo:[],
  selection:{slideId:null,itemIdx:0,poolKey:null,caseIdx:0},
  media:new Map(),news:null,health:null,live:[],previewReady:false,bgTable:{},
  dirty:false,saveFailed:false,savedAt:0,offline:false,uploading:0,saving:false,
  issues:[],byPath:new Map(),changes:[],render:new Map(),dims:new Map(),status:null,screens:null,ticker:[],booted:false};
const ui={route:null,arg:null,timers:[],pendingFocus:null,picked:new Set(),link:null,mode:'one',playing:false,playAt:null,
  histView:null,gecmisOpen:false,fileSel:null,noteDone:new Set(),preOffline:0};

const serialize=x=>JSON.stringify(x,(k,v)=>k==='_id'?undefined:v);
const rid=()=>Math.random().toString(36).slice(2,10).padEnd(8,'0');
function assignIds(c){
  (c.slides||[]).forEach(s=>{s._id||=rid();if(Array.isArray(s.items))s.items.forEach(x=>{if(x&&typeof x==='object')x._id||=rid()})});
  for(const p of Object.values(c.pools||{}))if(p&&Array.isArray(p.items))p.items.forEach(x=>{if(x&&typeof x==='object')x._id||=rid()});
  return c;
}
/* yerel taslak ve geçmiş sürümler _id taşımaz: yayındaki sürümle eşleştir ki fark listesi doğru çıksın */
function alignList(list,ref,same=()=>true,after=null){
  if(!Array.isArray(list)||!Array.isArray(ref))return;
  const pool=new Map(),taken=new Set();
  ref.forEach(r=>{if(!r||typeof r!=='object')return;const k=serialize(r);(pool.get(k)||pool.set(k,[]).get(k)).push(r)});
  const rest=[];
  list.forEach((x,i)=>{if(!x||typeof x!=='object')return;const c=pool.get(serialize(x));
    if(c&&c.length){const r=c.shift();x._id=r._id;taken.add(r);after?.(x,r)}else rest.push([x,i])});
  rest.forEach(([x,i])=>{let r=ref[i];if(!r||typeof r!=='object'||taken.has(r)||!same(x,r))r=ref.find(y=>y&&typeof y==='object'&&!taken.has(y)&&same(x,y));
    if(r){x._id=r._id;taken.add(r);after?.(x,r)}});
}
function alignIds(c,ref){
  alignList(c.slides,ref.slides,(a,b)=>a.type===b.type,(a,b)=>alignList(a.items,b.items));
  for(const[k,p]of Object.entries(c.pools||{}))alignList(p?.items,ref.pools?.[k]?.items,(a,b)=>(a.f===b.f)||(a.b&&a.b===b.b));
  return assignIds(c);
}
function normalizeLoaded(c){if(!c||typeof c!=='object')c={};c.settings||={};c.pools||={};if(!Array.isArray(c.slides))c.slides=[];return c}
function setPublished(c){state.published=c;state.baseline=serialize(c)}
function resetDraftFrom(c){state.draft=structuredClone(c);state.undo=[];state.redo=[];state.dirty=false}

let lastKey=null,lastT=0;
const snap=()=>({d:structuredClone(state.draft),sel:{...state.selection}});
function pushUndo(){state.undo.push(snap());if(state.undo.length>50)state.undo.shift();state.redo.length=0}
/* her taslak değişikliği buradan geçer: key verilirse aynı alandaki yazım 800 ms içinde tek adım sayılır */
function edit(fn,key=null,opts={}){
  const now=Date.now();
  if(!(key&&key===lastKey&&now-lastT<800))pushUndo();
  lastKey=key;lastT=now;
  fn(state.draft);
  syncLinked();
  changed(opts);
}
function changed({structure=false}={}){
  state.dirty=serialize(state.draft)!==state.baseline;
  scheduleAutosave();
  scheduleDerived();
  if(structure)rerender();
  pushPreview();
}
function restore(entry,other){
  other.push(snap());
  state.draft=entry.d;state.draft.version=state.published.version;
  const s=state.selection,old=s.slideId;Object.assign(s,entry.sel);
  if(!byId(s.slideId))s.slideId=byId(old)?old:state.draft.slides[0]?._id||null;
  lastKey=null;ui.picked.clear();ui.link=null;computeLink();
  state.dirty=serialize(state.draft)!==state.baseline;
  scheduleAutosave();derive();syncHash();rerender();pushPreview();
}
function undo(){const e=state.undo.pop();if(e)restore(e,state.redo)}
function redo(){const e=state.redo.pop();if(e)restore(e,state.undo)}

let autoT=0;
function scheduleAutosave(){clearTimeout(autoT);autoT=setTimeout(autosave,600)}
function autosave(){
  clearTimeout(autoT);
  try{
    if(!state.dirty){localStorage.removeItem(KEY_DRAFT);state.saveFailed=false;state.savedAt=0}
    else{const t=Date.now();localStorage.setItem(KEY_DRAFT,JSON.stringify({baseVersion:state.published.version,savedAt:t,content:JSON.parse(serialize(state.draft))}));
      state.savedAt=t;state.saveFailed=false}
  }catch(e){state.saveFailed=true}
  renderTop();
}
function clearAutosave(){clearTimeout(autoT);try{localStorage.removeItem(KEY_DRAFT)}catch(e){}state.saveFailed=false;state.savedAt=0}
function keepPrev(){try{const v=localStorage.getItem(KEY_DRAFT);if(v)localStorage.setItem(KEY_PREV,v);else if(state.dirty)localStorage.setItem(KEY_PREV,JSON.stringify({baseVersion:state.published.version,savedAt:Date.now(),content:JSON.parse(serialize(state.draft))}))}catch(e){}}

/* küçük yardımcılar */
function el(tag,attrs,...kids){
  const e=document.createElement(tag);
  if(attrs)for(const[k,v]of Object.entries(attrs)){
    if(v==null||v===false)continue;
    if(k==='on'){for(const[ev,f]of Object.entries(v))e.addEventListener(ev,f)}
    else if(k==='class')e.className=v;
    else if(k==='text')e.textContent=v;
    else if(k==='style')e.style.cssText=v;
    else if(k.startsWith('data-')||k.startsWith('aria-')||k==='role'||k==='for'||k==='list'||k==='tabindex')e.setAttribute(k,v===true?'true':v);
    else if(k in e)e[k]=v;
    else e.setAttribute(k,v);
  }
  for(const k of kids.flat(Infinity))if(k!=null&&k!==false)e.append(k);
  return e;
}
function ic(name,cls){const s=document.createElementNS(SVGNS,'svg');s.setAttribute('class','ic'+(cls?' '+cls:''));s.setAttribute('aria-hidden','true');
  const u=document.createElementNS(SVGNS,'use');u.setAttribute('href','#i-'+name);s.append(u);return s}
const btn=(label,fn,cls,attrs={})=>el('button',{type:'button',class:cls||'',on:{click:fn},...attrs},label);
const isVid=f=>/\.(mp4|webm|m4v)$/i.test(f||'');
const isAud=f=>/\.(mp3|m4a|aac|ogg|wav)$/i.test(f||'');
const pad2=n=>String(n).padStart(2,'0');
const fmtClock=t=>{const d=new Date(t);return pad2(d.getHours())+':'+pad2(d.getMinutes())};
const MON=['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
function fmtDay(t){const d=new Date(t),n=new Date();const same=(a,b)=>a.toDateString()===b.toDateString();
  if(same(d,n))return 'Bugün '+fmtClock(t);const y=new Date(n);y.setDate(n.getDate()-1);if(same(d,y))return 'Dün '+fmtClock(t);
  return `${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear()!==n.getFullYear()?' '+d.getFullYear():''} ${fmtClock(t)}`}
function ago(t){const s=Math.max(0,Math.round((Date.now()-t)/1000));if(s<60)return s+' sn önce';const m=Math.round(s/60);if(m<60)return m+' dk önce';const h=Math.round(m/60);if(h<48)return h+' saat önce';return Math.round(h/24)+' gün önce'}
function fmtDur(sec){const m=Math.floor(sec/60),s=Math.round(sec-m*60);return m?(s?`${m} dk ${s} sn`:`${m} dk`):`${s} sn`}
function fmtBytes(n){if(n==null)return '';if(n<1024)return n+' B';if(n<1048576)return Math.round(n/1024)+' KB';if(n<1073741824)return (n/1048576).toLocaleString('tr',{maximumFractionDigits:1})+' MB';return (n/1073741824).toLocaleString('tr',{maximumFractionDigits:1})+' GB'}
const baseName=p=>String(p||'').split('/').pop();
const moveArr=(a,from,to)=>{const[x]=a.splice(from,1);a.splice(to,0,x);return a};
function debounce(fn,ms){let t;const f=(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms)};return f}

function toast(text,{action,err,ms=5000}={}){
  const box=$('#toasts');const t=el('div',{class:'toast fade'+(err?' err':'')},el('span',{text}));
  const kill=()=>{clearTimeout(tm);t.remove()};
  if(action)t.append(btn(action.label,()=>{kill();action.fn()}));
  const tm=setTimeout(kill,ms);box.append(t);while(box.children.length>4)box.firstChild.remove();return t;
}
function banner(id,kind,content,actions=[]){
  clearBanner(id);
  const b=el('div',{class:'banner fade '+(kind||''),'data-id':id,role:'status'},el('span',{class:'grow',text:content}),actions.map(a=>btn(a.label,a.fn)));
  $('#banners').append(b);return b;
}
const clearBanner=id=>$(`#banners [data-id="${id}"]`)?.remove();
function dialog({title,body,foot,cls,onClose,close=true}){
  const d=el('dialog',{class:'dlg '+(cls||'')});
  const inner=el('div',{class:'dlg-in'},
    el('div',{class:'dlg-head'},el('h2',{text:title}),close&&btn(ic('close'),()=>d.close(),'icon ghost',{'aria-label':'Kapat'})),
    el('div',{class:'dlg-body'},body),foot&&el('div',{class:'dlg-foot'},foot));
  d.append(inner);document.body.append(d);
  if(!close)d.addEventListener('cancel',e=>e.preventDefault());
  d.addEventListener('close',()=>{d.remove();onClose?.(d.returnValue)});
  d.showModal();return d;
}
function ask({title,text,body,buttons,cls}){return new Promise(ok=>{let v=null;
  const d=dialog({title,cls,body:[text&&el('p',{text,style:'margin-bottom:8px'}),body],onClose:()=>ok(v),
    foot:buttons.map(b=>btn(b.label,async()=>{if(b.run){await b.run();return}v=b.value;d.close()},b.cls))})})}
const confirmDlg=(title,text,yes='Evet',cls='primary')=>ask({title,text,buttons:[{label:'Vazgeç',value:false},{label:yes,value:true,cls}]});
function popup(anchor,items){
  $('.popup')?.remove();
  const close=()=>{p.remove();removeEventListener('pointerdown',out,true);removeEventListener('keydown',esc,true)};
  const out=e=>{if(!p.contains(e.target))close()};
  const esc=e=>{if(e.key==='Escape'){e.stopPropagation();close();anchor.focus?.()}};
  const p=el('div',{class:'popup',role:'menu'},items.map(i=>btn([i.label,i.key&&el('span',{class:'kbd',text:i.key})],()=>{close();i.fn()},i.danger?'danger':'',{disabled:i.disabled,role:'menuitem'})));
  document.body.append(p);
  const r=anchor.getBoundingClientRect(),w=p.offsetWidth,h=p.offsetHeight;
  p.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';
  p.style.top=(r.bottom+h+8>innerHeight?Math.max(8,r.top-h-4):r.bottom+4)+'px';
  addEventListener('pointerdown',out,true);addEventListener('keydown',esc,true);
  $('button:not(:disabled)',p)?.focus();
}
/* sürükle-bırak: ekleme çizgisiyle sıralama. handle verilirse sürükleme yalnız oradan başlar (metin seçimi bozulmaz) */
function sortable(box,{sel,handle,axis='y',onMove}){
  let from=null,tgt=null;
  const clear=()=>$$('.drop-before,.drop-after',box).forEach(x=>x.classList.remove('drop-before','drop-after'));
  const list=()=>[...box.children].filter(x=>x.matches(sel));
  if(handle)box.addEventListener('pointerdown',e=>{const h=e.target.closest(handle);if(h){const it=h.closest(sel);if(it)it.draggable=true}});
  else list().forEach(x=>x.draggable=true);
  box.addEventListener('dragstart',e=>{const it=e.target.closest(sel);if(!it||it.parentElement!==box)return;from=it;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','');e.stopPropagation()});
  box.addEventListener('dragover',e=>{if(!from)return;const t=e.target.closest(sel);if(!t||t.parentElement!==box)return;e.preventDefault();clear();
    const r=t.getBoundingClientRect(),after=axis==='x'?e.clientX>r.left+r.width/2:e.clientY>r.top+r.height/2;t.classList.add(after?'drop-after':'drop-before');if(axis==='x')t.classList.add('x');tgt={t,after}});
  box.addEventListener('dragleave',e=>{if(!box.contains(e.relatedTarget))clear()});
  box.addEventListener('drop',e=>{if(!from||!tgt)return;e.preventDefault();e.stopPropagation();const a=list(),f=a.indexOf(from);let to=a.indexOf(tgt.t)+(tgt.after?1:0);if(to>f)to--;clear();const ok=f>=0&&to!==f;const ff=f;from=null;tgt=null;if(ok)onMove(ff,to)});
  box.addEventListener('dragend',e=>{clear();if(from&&handle)from.draggable=false;from=null;tgt=null});
}

/* ===== api ===== */
const opt=(o={})=>({credentials:'same-origin',...o});
async function apiRaw(path,o){return fetch(path,opt(o))}
async function apiGet(path){
  const r=await apiRaw(path,{cache:'no-store'});
  if(r.status===401){sessionExpired();throw new Error('401')}
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
async function apiJSON(path,method,body){
  const r=await apiRaw(path,{method,headers:{'Content-Type':'application/json'},body:body==null?undefined:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(r.status===401){sessionExpired();throw new Error('Oturum sona erdi')}
  if(!r.ok)throw new Error(j.error||errText(r.status));
  return j;
}
const errText=s=>s===413?'Çok büyük':s===403?'İzin verilmedi':`Sunucu hatası (${s})`;
let expiredShown=false;
function sessionExpired(){if(expiredShown)return;expiredShown=true;
  dialog({title:'Oturum sona erdi',body:el('p',{text:'Oturum sona erdi. Sayfayı yenileyip şifrenizi girin. Taslağınız bu bilgisayarda saklı.'}),close:false,
    foot:[btn('Sayfayı yenile',()=>{autosave();location.reload()},'primary')]})}
async function loadMedia(){const j=await apiGet('/api/media');
  /* sunucu eki: kuruluma özel fotoğraf klasörleri ve canlı kamera */
  if(Array.isArray(j.folders))FB_TABS.splice(1,FB_TABS.length-2,...j.folders);if(j.cam&&!ADD_GROUPS[3][1].some(x=>x[0]==='cam'))ADD_GROUPS[3][1].push(['cam','Canlı kamera','Birkaç dakikada bir yenilenen kamera görüntüsü.']);const keep=[...state.media.values()].filter(x=>x.isNew);
  state.media=new Map((j.items||[]).map(x=>[x.path,x]));keep.forEach(x=>{const y=state.media.get(x.path);if(y)y.isNew=true;else state.media.set(x.path,x)})}
async function loadNewsData(){state.news=await apiGet('/api/news')}
async function loadHealth(){try{state.health=await apiGet('/api/news/health')}catch(e){state.health=null}}
async function loadLiveData(){const j=await apiGet('/api/live');state.live=j.items||[]}

/* ===== rules ===== */
const BRANDS=['Botox','Dysport','Xeomin','Juvederm','Restylane','Teosyal','Belotero','Radiesse','Sculptra','Profhilo','Ozempic','Wegovy','Saxenda','Mounjaro','Roaccutane','Minoxidil'];
const LIMITS={kicker:28,t1:44,t2:44,body:160,factV:8,factL:40,label:22,m:22,v:22,note:60,cta:60,tkLabel:24,tkText:110,pool:40};
const lowers=s=>[String(s).toLocaleLowerCase('tr'),String(s).toLowerCase()];
const fixDash=s=>s.replace(/\s*\u2014\s*/g,', ').replace(/\s+–\s+/g,', ');
function textProblems(str){
  const out=[];if(!str)return out;const L=lowers(str),any=re=>L.some(x=>re.test(x));
  if(any(/uzman/))out.push({level:'error',code:'uzman',msg:"'uzman' kullanılamaz"});
  if(any(/(?<![\p{L}\p{N}])en\s+iyi/u))out.push({level:'error',code:'en-iyi',msg:"'en iyi' kullanılamaz"});
  if(any(/garanti/))out.push({level:'error',code:'garanti',msg:"'garanti' kullanılamaz"});
  if(any(/(?<![\p{L}\p{N}])free(?![\p{L}\p{N}])/u))out.push({level:'error',code:'free',msg:"'Free' kullanılamaz"});
  if(str.includes('\u2014'))out.push({level:'error',code:'em-dash',msg:'Uzun tire kullanılamaz',canFix:true});
  if(/\s–\s/.test(str))out.push({level:'warn',code:'en-dash',msg:'Boşluklu kısa tire yerine virgül önerilir',canFix:true});
  for(const b of BRANDS)if(any(new RegExp('(?<![\\p{L}\\p{N}])'+b.toLowerCase(),'u'))){out.push({level:'warn',code:'brand',msg:'Marka/ilaç adı olabilir, genel adını yazın'});break}
  return out;
}
function poolKind(p){if(p?.kind==='case'||p?.kind==='gallery')return p.kind;const it=p?.items||[];return it.length&&it.every(x=>!x.b&&!x.lay&&!x.m&&!x.v)?'gallery':'case'}
function trackInfo(url){
  const u=(url||'').trim();if(!u)return{cls:'',txt:'Boş',empty:true};
  const p=MUSIC.parse(u);
  if(p.kind==='bad'){if(/spotify|apple/i.test(u))return{cls:'bad',txt:'Spotify ve Apple Music çalınamaz',bad:true};return{cls:'bad',txt:'Bu link tanınmadı',bad:true}}
  if(p.kind==='audio')return{cls:'',txt:/^media\//.test(u)?'Yüklenen dosya':'Radyo veya ses linki'};
  return{cls:'',txt:p.list?'YouTube çalma listesi':'YouTube video',yt:p};
}
function validate(c,forRestore){
  const out=[];
  const add=(path,level,code,msg,where,fix)=>out.push({path,level,code,msg,where,fix});
  const tx=(path,obj,key,limit,where)=>{const v=obj?.[key];if(typeof v!=='string'||!v)return;
    for(const p of textProblems(v))add(path,p.level,p.code,p.msg,where,p.canFix?{label:'Virgülle değiştir',run:()=>{obj[key]=fixDash(obj[key])}}:null);
    if(limit&&[...v].length>limit)add(path,'warn','len',`Uzun yazı (${[...v].length}/${limit}), TV'de küçülür`,where)};
  const file=(path,p,where)=>{if(!p||typeof p!=='string'||/^https?:/.test(p)||!state.media.size)return;if(!state.media.has(p))add(path,'error','missing','Dosya bulunamadı: '+p,where)};
  const lowres=(path,p,where)=>{if(!p||isVid(p)||!state.media.has(p))return;const d=state.dims.get(p);if(!d){if(!forRestore)measure(p);return}if(Math.max(d.w,d.h)<1200)add(path,'warn','lowres',`Düşük çözünürlük (${d.w}×${d.h})`,where)};
  const slides=c.slides||[];
  if(!slides.some(s=>s.on!==false&&KNOWN.has(s.type)))add('global','error','no-slide','Ekranda hiçbir şey görünmez','Akış');
  slides.forEach((s,k)=>{
    const b='slide:'+s._id,w=`Slayt ${k+1}`,on=s.on!==false;
    ['kicker','t1','t2','body','note','cta'].forEach(f=>tx(`${b}:${f}`,s,f,LIMITS[f],w));
    (s.facts||[]).forEach?.((x,i)=>{tx(`${b}:facts:${i}:v`,x,'v',LIMITS.factV,w);tx(`${b}:facts:${i}:l`,x,'l',LIMITS.factL,w)});
    file(`${b}:img`,s.img,w);file(`${b}:bg`,s.bg,w);file(`${b}:src`,s.src,w);
    if(s.bg)lowres(`${b}:bg`,s.bg,w);
    if(!KNOWN.has(s.type))add(b,'warn','unknown-type','Bu tür TV\'de gösterilmez',w);
    if(s.type==='photo'){if(!s.img)add(`${b}:img`,'error','no-photo','Fotoğraf seçilmedi',w);else lowres(`${b}:img`,s.img,w)}
    if(s.type==='video'&&!s.src&&!s.img&&!s.pool)add(`${b}:src`,'error','no-photo','Video seçilmedi',w);
    if(s.qr&&!/^https?:\/\//i.test(s.qr))add(`${b}:qr`,'warn','qr','QR adresi http ile başlamalı',w);
    if(['case','casewall','gallery'].includes(s.type)){
      const p=c.pools?.[s.pool];const its=(p?.items||[]).filter(x=>x.f);
      if(!p||!its.length)add(`${b}:pool`,'warn','pool',p?'Havuz boş, TV\'de atlanır':'Havuz bulunamadı, TV\'de atlanır',w);
      else if(s.type==='casewall'&&!its.some(x=>!x.b))add(`${b}:pool`,'warn','pool','Birleşik vaka yok, TV\'de atlanır',w);
    }
    if(Array.isArray(s.items)){
      if(s.type==='treatment'){
        if(!s.items.some(x=>x.t1||x.t2))add(b,'warn','no-items','Başlıklı tedavi yok, TV\'de atlanır',w);
        s.items.forEach(x=>{const ib=`${b}:items:${x._id}`;['kicker','t1','t2','body'].forEach(f=>tx(`${ib}:${f}`,x,f,LIMITS[f],w));
          (x.facts||[]).forEach?.((y,i)=>{tx(`${ib}:facts:${i}:v`,y,'v',LIMITS.factV,w);tx(`${ib}:facts:${i}:l`,y,'l',LIMITS.factL,w)});
          file(`${ib}:img`,x.img,w);file(`${ib}:bg`,x.bg,w)});
      }else if(s.type==='strip'||s.type==='timeline'){
        s.items.forEach(x=>{tx(`${b}:items:${x._id}:label`,x,'label',LIMITS.label,w);file(`${b}:items:${x._id}:img`,x.img,w)});
      }
    }
    if((s.type==='strip'||s.type==='timeline')&&!(s.items||[]).some(x=>x.img))add(b,'warn','no-photo','Sadece başlık görünür',w);
    if(s.type==='news'&&state.news&&!(state.news.items||[]).length)add(b,'warn','no-news','Şu an haber yok, atlanır',w);
    const r=state.render.get(s._id);
    if(on&&r?.ok&&r.fit?.some(f=>f.scale<.8))add(b,'warn','fit',`Yazı çok küçüldü, %${Math.round(Math.min(...r.fit.map(f=>f.scale))*100)}`,w);
  });
  const keys=Object.keys(c.pools||{});
  keys.forEach(key=>{
    const p=c.pools[key],b='pool:'+key,w='Havuz '+(p?.label||key);
    if(!/^[a-z0-9-]+$/.test(key))add(b,'error','pool-key','Havuz kodu geçersiz',w);
    tx(`${b}:label`,p,'label',LIMITS.pool,w);
    (p?.items||[]).forEach?.(x=>{const ib=`${b}:item:${x._id}`;tx(`${ib}:m`,x,'m',LIMITS.m,w);tx(`${ib}:v`,x,'v',LIMITS.v,w);file(`${ib}:f`,x.f,w);file(`${ib}:b`,x.b,w)});
  });
  (c.settings?.ticker||[]).forEach?.((x,i)=>{const b='ticker:'+i,w='Alt yazı';
    tx(`${b}:label`,x,'label',LIMITS.tkLabel,w);tx(`${b}:text`,x,'text',LIMITS.tkText,w);
    if(x.label&&!x.text)add(`${b}:text`,'warn','tk-empty','Yazı boş, TV\'de görünmez',w)});
  const m=c.settings?.music;
  if(m){const tr=Array.isArray(m.tracks)?m.tracks:[];let good=0;
    tr.forEach((t,i)=>{const info=trackInfo(t.url);const b='music:'+i;if(info.bad)add(`${b}:url`,'error','music',info.txt,'Müzik');else if(!info.empty)good++;
      if(/^media\//.test(t.url||''))file(`${b}:url`,t.url,'Müzik')});
    if(m.on!==false&&!good&&tr.length)add('music','warn','music','Müzik çalmaz, geçerli parça yok','Müzik');
    if(m.on===true&&!tr.length)add('music','warn','music','Müzik çalmaz, parça yok','Müzik');
  }
  return out;
}
function usage(c){
  const m=new Map();const add=(p,label,hash,auto)=>{if(!p||typeof p!=='string')return;(m.get(p)||m.set(p,[]).get(p)).push({label,hash,auto:!!auto})};
  (c.slides||[]).forEach((s,k)=>{const h='#/akis/'+(k+1),n=`Slayt ${k+1}`;
    add(s.img,n+', fotoğraf',h);add(s.src,n+', video',h);add(s.bg,n+', arka plan',h);
    (Array.isArray(s.items)?s.items:[]).forEach(x=>{add(x.img,n+', fotoğraf',h);add(x.bg,n+', arka plan',h)})});
  for(const[key,p]of Object.entries(c.pools||{}))(p?.items||[]).forEach?.(x=>{const h='#/fotograflar/'+encodeURIComponent(key);add(x.b,'Havuz: '+(p.label||key),h);add(x.f,'Havuz: '+(p.label||key),h)});
  for(const[k,n]of[['logo','Marka: ana logo'],['logo2','Marka: ikinci logo'],['bg','Marka: açılış fotoğrafı']])add(c.settings?.brand?.[k],n,'#/marka');
  (c.settings?.music?.tracks||[]).forEach?.(t=>{if(/^media\//.test(t.url||''))add(t.url,'Müzik','#/muzik')});
  return m;
}
const measuring=new Set();
function measure(p){if(!p||state.dims.has(p)||measuring.has(p)||isVid(p)||isAud(p))return Promise.resolve(state.dims.get(p));measuring.add(p);
  return new Promise(ok=>{const im=new Image();im.onload=()=>{measuring.delete(p);state.dims.set(p,{w:im.naturalWidth,h:im.naturalHeight});scheduleDerived();ok(state.dims.get(p))};
    im.onerror=()=>{measuring.delete(p);ok(null)};im.src='/'+p})}

/* farklar: panel içi bellekteki nesnelerde, _id ile çalışır */
const FIELD={kicker:'üst yazı',t1:'başlık',t2:'başlığın devamı',body:'açıklama',note:'alt not',cta:'QR yazısı'};
const clip=(v,n=44)=>{const s=String(v??'');return [...s].length>n?[...s].slice(0,n).join('')+'…':s};
function lisKeep(a){ /* en uzun artan alt dizi: taşınmayanlar */
  const tails=[],prev=a.map(()=>-1),pos=[];
  a.forEach((v,i)=>{let lo=0,hi=tails.length;while(lo<hi){const m=(lo+hi)>>1;if(tails[m]<v)lo=m+1;else hi=m}tails[lo]=v;pos[lo]=i;prev[i]=lo?pos[lo-1]:-1});
  const keep=new Set();let k=pos[tails.length-1];while(k>=0&&k!=null){keep.add(a[k]);k=prev[k]}return keep;
}
function diffSlide(o,s,i,out){
  const n=`Slayt ${i+1}`,path='slide:'+s._id;const push=text=>out.push({text,path});
  const keys=new Set([...Object.keys(o),...Object.keys(s)]);keys.delete('_id');
  for(const k of keys){
    const a=o[k],b=s[k];if(serialize(a)===serialize(b))continue;
    if(k==='on'){push(b===false?`${n} kapatıldı`:`${n} açıldı`)}
    else if(k==='sec')push(`${n}: süre ${a??10} → ${b??10} sn`);
    else if(k==='en')push(`${n}: İngilizce yazılar değişti`);
    else if(FIELD[k])push(`${n}: ${FIELD[k]} '${clip(a)}' → '${clip(b)}'`);
    else if(k==='img'||k==='src')push(`${n}: fotoğraf değişti`);
    else if(k==='bg')push(`${n}: arka plan ${b==null?'otomatik oldu':b===''?'kaldırıldı':'değişti'}`);
    else if(k==='pool')push(`${n}: havuz ${a||'yok'} → ${b||'yok'}`);
    else if(k==='rev')push(`${n}: yerleşim ${b?'çevrildi':'düz oldu'}`);
    else if(k==='n')push(`${n}: yan yana sayısı ${a??3} → ${b??3}`);
    else if(k==='sound')push(`${n}: video sesi ${b?'açıldı':'kapatıldı'}`);
    else if(k==='facts')push(`${n}: kutucuklar değişti`);
    else if(k==='handles')push(`${n}: sosyal medya adresleri değişti`);
    else if(k==='qr')push(`${n}: QR adresi değişti`);
    else if(k==='items'){const A=Array.isArray(a)?a:[],B=Array.isArray(b)?b:[];const ids=new Set(A.map(x=>x._id));const add=B.filter(x=>!ids.has(x._id)).length,del=A.length-(B.length-add);
      const chg=B.filter(x=>ids.has(x._id)&&serialize(x)!==serialize(A.find(y=>y._id===x._id))).length;
      const seg=[add&&`${add} kart eklendi`,del&&`${del} kart silindi`,chg&&`${chg} kart değişti`].filter(Boolean);push(`${n}: ${seg.join(', ')||'kart sırası değişti'}`)}
    else push(`${n}: ayar değişti (${k})`);
  }
}
function diffContent(a,b){
  const out=[];const A=a.slides||[],B=b.slides||[];
  const ia=new Map(A.map((s,i)=>[s._id,i])),ib=new Map(B.map((s,i)=>[s._id,i]));
  B.forEach((s,i)=>{if(!ia.has(s._id))out.push({text:`Yeni slayt: ${typeName(s)} (${i+1}. sıra)`,path:'slide:'+s._id});else diffSlide(A[ia.get(s._id)],s,i,out)});
  A.forEach(s=>{if(!ib.has(s._id))out.push({text:`Slayt silindi: ${typeName(s)}${s.t1?' ('+clip(s.t1,24)+')':''}`})});
  const seq=B.filter(s=>ia.has(s._id)).map(s=>ia.get(s._id));
  if(seq.length){const keep=lisKeep(seq);B.forEach((s,i)=>{if(ia.has(s._id)&&!keep.has(ia.get(s._id)))out.push({text:`Slayt taşındı: ${ia.get(s._id)+1}. sıradan ${i+1}. sıraya`,path:'slide:'+s._id})})}
  const pa=a.pools||{},pb=b.pools||{};
  for(const key of new Set([...Object.keys(pa),...Object.keys(pb)])){
    const x=pa[key],y=pb[key],path='pool:'+key;
    if(!x){out.push({text:`Yeni havuz: ${y.label||key}`,path});continue}
    if(!y){out.push({text:`Havuz silindi: ${x.label||key}`});continue}
    if(x.label!==y.label)out.push({text:`Havuz ${key}: ad '${clip(x.label)}' → '${clip(y.label)}'`,path});
    const X=x.items||[],Y=y.items||[],ids=new Set(X.map(q=>q._id)),idy=new Set(Y.map(q=>q._id));
    const add=Y.filter(q=>!ids.has(q._id)).length,del=X.filter(q=>!idy.has(q._id)).length;
    const chg=Y.filter(q=>ids.has(q._id)&&serialize(q)!==serialize(X.find(w=>w._id===q._id))).length;
    if(add)out.push({text:`Havuz ${key}: ${add} vaka eklendi`,path});if(del)out.push({text:`Havuz ${key}: ${del} vaka çıkarıldı`,path});if(chg)out.push({text:`Havuz ${key}: ${chg} vaka düzenlendi`,path});
    if(!add&&!del&&!chg&&X.map(q=>q._id).join()!==Y.map(q=>q._id).join())out.push({text:`Havuz ${key}: sıra değişti`,path});
  }
  const sa=a.settings||{},sb=b.settings||{};
  if(serialize(sa.ticker)!==serialize(sb.ticker))out.push({text:'Alt yazılar değişti',path:'ticker:0:text'});
  if(!!sa.newsInTicker!==!!sb.newsInTicker)out.push({text:`Haber başlıkları alt şeritte ${sb.newsInTicker?'açıldı':'kapatıldı'}`,path:'ticker:0:text'});
  if(serialize(sa.brand)!==serialize(sb.brand))out.push({text:'Marka bilgileri değişti',path:'brand:name'});
  if((sa.look||'renk')!==(sb.look||'renk'))out.push({text:`Tema: ${lookName(sa.look)} → ${lookName(sb.look)}`,path:'look'});
  else if((sa.lookAt||0)!==(sb.lookAt||0))out.push({text:'Bütün ekranlar panelin temasına alınacak',path:'look'});
  if(serialize(sa.palette)!==serialize(sb.palette)||(sa.color||'')!==(sb.color||''))out.push({text:'Tema renkleri değişti',path:'look'});
  if(serialize(sa.news)!==serialize(sb.news))out.push({text:'Haber kaynakları değişti',path:'ticker:0:text'});
  const ma=sa.music||{},mb=sb.music||{};
  if((ma.on!==false)!==(mb.on!==false))out.push({text:`Müzik ${mb.on===false?'kapatıldı':'açıldı'}`,path:'music'});
  if(!!ma.shuffle!==!!mb.shuffle)out.push({text:`Karışık sıra ${mb.shuffle?'açıldı':'kapatıldı'}`,path:'music'});
  if((ma.volume??60)!==(mb.volume??60))out.push({text:`Müzik: ses ${ma.volume??60} → ${mb.volume??60}`,path:'music'});
  if(serialize(ma.tracks)!==serialize(mb.tracks))out.push({text:`Müzik: parça listesi değişti (${(ma.tracks||[]).length} → ${(mb.tracks||[]).length})`,path:'music'});
  return out;
}
let derT=0;
function scheduleDerived(){if(derT)return;derT=setTimeout(()=>{derT=0;derive()},90)}
function derive(){
  if(!state.draft)return;
  state.issues=validate(state.draft);
  state.byPath=new Map();state.issues.forEach(x=>{(state.byPath.get(x.path)||state.byPath.set(x.path,[]).get(x.path)).push(x)});
  state.changes=state.dirty?diffContent(state.published,state.draft):[];
  renderTop();paintRows();paintMsgs();
}
function msgEl(x){
  return el('div',{class:'msg '+x.level},ic(x.level==='error'?'error':'warn'),el('span',{text:x.msg}),
    x.fix&&btn(x.fix.label,()=>{edit(()=>x.fix.run(),null,{structure:true})},'small'));
}
function paintMsgs(){$$('[data-msgs]').forEach(b=>{const l=state.byPath.get(b.dataset.msgs)||[];b.replaceChildren(...l.map(msgEl))})}
const msgsBox=path=>el('div',{class:'msgs','data-msgs':path});

/* ===== schema ===== */
const TYPE_NAME={cover:'Açılış',procedure:'Hizmet tanıtımı',announce:'Duyuru / yenilik',treatment:'Tedaviler',doctor:'Doktor ve sosyal medya',
  case:'Tek vaka',casewall:'Vakalar yan yana',strip:'İyileşme süreci, foto sırası',timeline:'İyileşme süreci, foto sırası',gallery:'Galeri',photo:'Tek fotoğraf',video:'Video',weather:'Hava durumu',news:'Haberler',cam:'Canlı kamera'};
const KNOWN=new Set(Object.keys(TYPE_NAME));
const typeName=s=>TYPE_NAME[s?.type]||String(s?.type||'Bilinmeyen tür');
const ADD_GROUPS=[
  ['Tanıtım',[['cover','Açılış','Karşılama yazısı, logo, saat ve büyük fotoğraf.'],['procedure','Hizmet tanıtımı','Başlık, kısa açıklama, sayılar ve fotoğraf.'],['announce','Duyuru / yenilik','Yeni bir hizmet ya da haber için kısa duyuru.'],['treatment','Tedaviler','Her gösterimde sıradaki tedavi kartı görünür.'],['doctor','Doktor ve sosyal medya','Portre, sosyal medya adresleri ve QR kod.']]],
  ['Önce / sonra',[['case','Tek vaka','Havuzdan her gösterimde sıradaki vaka gelir.'],['casewall','3 vaka yan yana','Birleşik önce/sonra fotoğraflardan üç vaka.'],['strip','İyileşme süreci, foto sırası','Etiketli fotoğraflar yan yana dizilir.']]],
  ['Fotoğraf ve video',[['gallery','Galeri','Havuzdan 2 ila 4 fotoğraf yan yana.'],['photo','Tek fotoğraf','Tek fotoğraf tam ekran, kırpılmadan.'],['video','Video','Video sonuna kadar oynar.']]],
  ['Canlı',[['weather','Hava durumu','Hava durumu otomatik gelir. Şehir: Marka sayfası.'],['news','Haberler','Süzülmüş kısa haberler otomatik gelir.']]]];
const NEW={cover:()=>({t1:'Hoş geldiniz',body:'',img:''}),
  procedure:()=>({kicker:'',t1:'Başlık',t2:'',body:'',img:'',facts:[]}),
  announce:()=>({kicker:'Yenilik',t1:'Başlık',t2:'',body:'',img:'',facts:[]}),
  case:()=>({pool:'vakalar',t1:'Önce ve sonra'}),
  casewall:()=>({pool:'vakalar',t1:'Sonuçlarımız'}),
  strip:()=>({kicker:'',t1:'Başlık',t2:'',items:[]}),
  treatment:()=>({items:[{kicker:'',t1:'',t2:'',body:'',facts:[],img:''}]}),
  gallery:()=>({pool:'gallery',t1:'Galeri',body:''}),
  doctor:()=>({img:'',kicker:'Op. Dr.',t1:'',t2:'',body:'',handles:['','',''],qr:'',cta:''}),
  video:()=>({src:'',sound:false}),photo:()=>({img:''}),weather:()=>({}),news:()=>({t1:'Gündem'}),cam:()=>({t1:'Şu an',en:{t1:'Right now'}})};
const TEXTS={kicker:{label:'Üst küçük yazı',limit:LIMITS.kicker},t1:{label:'Başlık',limit:LIMITS.t1,join:'t2'},
  body:{label:'Açıklama (2 cümle)',limit:LIMITS.body,multi:true},note:{label:'Alt not',limit:LIMITS.note},cta:{label:'QR yanındaki yazı',limit:LIMITS.cta}};
const T=(k,o={})=>({w:'text',k,...TEXTS[k],...o});
const FACTS={w:'facts'};
const BGW={w:'bg'};
const TOPS=[T('kicker'),T('t1')];
const SCHEMA={
  cover:{texts:[T('t1'),T('body',{label:'Alt açıklama'})],media:[{w:'photo',k:'img',label:'Açılış fotoğrafı (boşsa Marka sayfasındaki)'},{w:'info',text:'Logo Marka sayfasından gelir.'}],adv:[]},
  procedure:{texts:[...TOPS,T('body'),FACTS],media:[{w:'photo',k:'img',label:'Fotoğraf veya video',video:true}],adv:[{w:'switch',k:'clear',label:'Yazı fotoğrafın üstüne gelmesin (önce/sonra görseli)',trueOnly:true},{w:'switch',k:'rev',label:'Fotoğraf ve yazı yer değiştirsin',trueOnly:true},BGW]},
  case:{texts:[T('kicker',{placeholder:'Önce / sonra'}),T('t1'),T('note',{placeholder:'Hasta onayıyla paylaşılmıştır.'})],media:[{w:'pool'}],adv:[]},
  casewall:{texts:[T('t1')],media:[{w:'pool',wall:true}],adv:[{w:'nseg',k:'n',label:'Yan yana vaka sayısı',opts:[2,3,4]}]},
  strip:{texts:[T('t1')],media:[{w:'strip'}],adv:[]},
  gallery:{texts:[...TOPS,T('body')],media:[{w:'pool',gallery:true}],adv:[]},
  treatment:{cards:true,texts:[...TOPS,T('body'),FACTS],media:[{w:'photo',k:'img',label:'Fotoğraf (boşsa başlık bütün ekranı kaplar)'}],adv:[{w:'switch',k:'rev',label:'Fotoğraf ve yazı yer değiştirsin',trueOnly:true},{w:'bg',two:true}]},
  doctor:{texts:[...TOPS,T('body'),T('cta')],media:[{w:'photo',k:'img',label:'Portre'},{w:'handles'},{w:'qr'}],adv:[]},
  video:{texts:[T('t1')],media:[{w:'info',text:'Tek video ya da video havuzu seçin. Havuz seçiliyse her gösterimde sıradaki klip oynar.'},{w:'video'},{w:'pool',video:true},{w:'switch',k:'sound',label:'Videonun sesi açık (müzik bu sırada durur)'}],adv:[]},
  photo:{texts:[T('t1')],media:[{w:'photo',k:'img',label:'Fotoğraf',required:true},{w:'info',text:'Fotoğraf kırpılmadan, kendi oranında gösterilir.'}],adv:[]},
  weather:{texts:[],media:[{w:'info',text:'Hava durumu otomatik gelir. Şehir: Marka sayfası.'}],adv:[]},
  cam:{texts:TOPS,media:[{w:'info',text:'Görüntü kameradan otomatik gelir, birkaç dakikada bir yenilenir.'}],adv:[]},
  news:{texts:[T('t1')],media:[{w:'newsinfo'}],adv:[{w:'nseg',k:'n',label:'Bir seferde haber sayısı',opts:[1,2,3]}]},
};
SCHEMA.announce=SCHEMA.procedure;SCHEMA.timeline=SCHEMA.strip;

/* ===== widgets ===== */
function mediaThumb(p,alt=''){
  if(!p)return null;
  if(isVid(p))return el('video',{src:'/'+p,muted:true,preload:'metadata',playsInline:true,'aria-label':baseName(p)});
  return el('img',{src:'/'+p,alt,loading:'lazy',decoding:'async'});
}
function fieldText(spec,obj,base,after){
  const path=`${base}:${spec.k}`,had=spec.k in obj,J=spec.join;
  const read=()=>J?[obj[spec.k],obj[J]].filter(Boolean).join(' '):obj[spec.k]??'';
  const cnt=el('span',{class:'cnt'});
  const inp=el(spec.multi?'textarea':'input',{type:spec.multi?undefined:'text',value:read(),placeholder:spec.placeholder||'','data-path':path,rows:spec.multi?3:undefined,'aria-label':spec.label});
  const upd=()=>{const n=[...inp.value].length;if(spec.limit){cnt.textContent=`${n} / ${spec.limit}`;cnt.classList.toggle('over',n>spec.limit)}};
  upd();
  inp.addEventListener('input',()=>{edit(()=>{spec.attach?.();const v=inp.value;if(v===''&&!had)delete obj[spec.k];else obj[spec.k]=v;if(J)delete obj[J]},path);upd();after?.()});
  return el('label',{class:'f'},el('span',{class:'lab'},spec.label,cnt),inp,msgsBox(path));
}
function fieldFacts(obj,base,attach){
  const rows=[0,1,2].map(i=>{
    const cur=()=>(Array.isArray(obj.facts)?obj.facts[i]:null)||{v:'',l:''};
    const mk=(key,ph,lim)=>{const path=`${base}:facts:${i}:${key}`;
      const inp=el('input',{type:'text',value:cur()[key]??'',placeholder:ph,'data-path':path,'aria-label':`Kutucuk ${i+1} ${key==='v'?'değeri':'açıklaması'}`});
      inp.addEventListener('input',()=>edit(()=>{attach?.();const had='facts' in obj;const a=Array.isArray(obj.facts)?obj.facts.slice():[];while(a.length<=i)a.push({v:'',l:''});a[i]={...a[i],[key]:inp.value};
        while(a.length&&!(a[a.length-1]?.v||a[a.length-1]?.l))a.pop();if(!a.length&&!had)delete obj.facts;else obj.facts=a},`${base}:facts`));
      return [inp,msgsBox(path)]};
    return el('div',{class:'factrow'},el('div',{class:'two'},el('div',{},mk('v','15 dk')),el('div',{},mk('l','Uygulama süresi'))));
  });
  return el('div',{class:'f'},el('span',{class:'lab'},'Kısa bilgiler (en fazla 3)',el('small',{text:'Değer ve açıklama. Boş bırakılan görünmez.'})),rows);
}
function fieldSwitch(label,checked,fn,attrs={}){
  const i=el('input',{type:'checkbox',role:'switch',checked:!!checked,on:{change:e=>{e.stopPropagation();fn(e.target.checked)}},'aria-label':label||'Açık / kapalı',...attrs});
  return el('label',{class:'sw'+(label?'':' mini'),title:attrs.title||null,on:{click:e=>e.stopPropagation()}},i,el('i'),label||null);
}
function photoField({label,get,set,clear,path,video,only,required}){
  const wrap=el('div',{class:'f','data-path':path,tabindex:-1});
  const prog=el('div');
  const file=el('input',{type:'file',hidden:true,accept:ACCEPT[only||(video?'imagevideo':'image')],on:{change:e=>{const f=e.target.files[0];e.target.value='';if(f)doUpload(f)}}});
  const doUpload=f=>upload(f,{box:prog,onDone:p=>{set(p);draw()}});
  const draw=()=>{
    const v=get();const box=el('div',{class:'pf-box'+(v?'':' none')});
    if(v){const m=mediaThumb(v,label);box.append(m)}else box.textContent=only==='video'?'Video yok':'Fotoğraf yok';
    ['dragover','dragenter'].forEach(ev=>box.addEventListener(ev,e=>{e.preventDefault();box.classList.add('drag')}));
    box.addEventListener('dragleave',()=>box.classList.remove('drag'));
    box.addEventListener('drop',e=>{e.preventDefault();box.classList.remove('drag');const f=e.dataTransfer.files[0];if(f)doUpload(f)});
    const missing=v&&state.media.size&&!/^https?:/.test(v)&&!state.media.has(v);
    side.replaceChildren(...[
      v&&el('div',{class:'pf-name',text:baseName(v),title:v}),
      missing&&el('div',{class:'pf-err',text:'Dosya bulunamadı: '+v}),
      el('div',{class:'pf-btns'},
        btn(v?'Değiştir':'Seç',async()=>{const r=await pickFile({kind:only||(video?'imagevideo':'image'),current:v});if(r?.[0]){set(r[0]);draw()}},'small'),
        btn('Bilgisayardan yükle',()=>file.click(),'small'),
        v&&btn('Kaldır',()=>{clear();draw()},'small danger')),
      prog,msgsBox(path)].filter(Boolean));
    wrap.replaceChildren(el('span',{class:'lab'},label),el('div',{class:'pf'},box,side),file);
    paintMsgs();
  };
  const side=el('div',{class:'pf-side'});
  draw();return wrap;
}
function bgStateOf(o){const b=o.bg;if(b==null)return 'auto';if(b==='')return 'none';return 'other'}
function bgControl(o,base,spec,slide){
  const wrap=el('div',{class:'f','data-path':`${base}:bg`,tabindex:-1});
  const write=fn=>{edit(fn,null);draw()};
  const pick=async()=>{const r=await pickFile({kind:'image',current:o.bg});if(r?.[0])write(()=>{o.bg=r[0]})};
  const autoSrc=()=>state.bgTable[slide.type];
  const draw=()=>{
    const st=bgStateOf(o);const kids=[];
    const opts=spec.item?[['auto','Slaytın arka planı'],['other','Fotoğraf seç']]:spec.two?[['auto','Otomatik'],['other','Fotoğraf seç']]
      :[['auto','Otomatik'],['other','Fotoğraf seç'],['none','Yok']];
    const shown=st;
    const seg=el('div',{class:'seg',role:'group','aria-label':'Arka plan'},opts.map(([v,t])=>btn(t,()=>{
      if(v===shown&&v!=='other')return;
      if(v==='auto')write(()=>{delete o.bg});
      else if(v==='none')write(()=>{o.bg=''});
      else pick();
    },shown===v?'on':'')));
    kids.push(el('span',{class:'lab'},'Arka plan',el('small',{text:'Yalnız fotoğrafsız slaytta ve Tam kare temasında görünür.'})),seg);
    if(shown==='auto'){const a=spec.item?null:autoSrc();if(a)kids.push(el('div',{class:'auto-thumb'},mediaThumb(a)));}
    if(shown==='other')kids.push(el('div',{style:'margin-top:8px'},photoField({label:'Seçili fotoğraf',path:`${base}:bg:file`,get:()=>o.bg,set:p=>edit(()=>{o.bg=p}),clear:()=>write(()=>{delete o.bg})})));
    if(spec.note)kids.push(el('div',{class:'hint small',text:spec.note,style:'margin-top:6px'}));
    kids.push(msgsBox(`${base}:bg`));
    wrap.replaceChildren(...kids);paintMsgs();
  };
  draw();return wrap;
}
function poolCounts(p){const it=(p?.items||[]).filter(x=>x.f);const pair=it.filter(x=>x.b).length;return{all:it.length,pair,comp:it.length-pair}}
function poolPicker(s,base,spec){
  const pools=state.draft.pools,path=`${base}:pool`,known=s.pool in pools;
  const sel=el('select',{'data-path':path,'aria-label':'Havuz',on:{change:e=>{edit(()=>{if(e.target.value)s.pool=e.target.value;else delete s.pool},null,{structure:true})}}},
    spec.video&&el('option',{value:'',selected:!s.pool,text:'Havuz yok, tek video'}),
    !known&&(s.pool||!spec.video)&&el('option',{value:s.pool??'',selected:true,disabled:true,text:s.pool?`(yok: ${s.pool})`:'Havuz seçin'}),
    Object.entries(pools).map(([k,p])=>el('option',{value:k,selected:k===s.pool,text:`${p.label||k} (${(p.items||[]).length})`})));
  const p=pools[s.pool],c=poolCounts(p);
  let note=null;
  if(p&&spec.wall)note=`${c.comp} uygun vaka${c.pair?`, ${c.pair} çift bu slaytta kullanılmaz`:''}`;
  if(p&&spec.gallery)note=`${c.all} foto, ekranda 2 ila 4 tanesi yan yana`;
  return el('div',{class:'f'},el('span',{class:'lab'},spec.video?'Video havuzu':'Fotoğraf havuzu'),sel,msgsBox(path),
    p&&el('div',{class:'pool-strip'},(p.items||[]).filter(x=>x.f).slice(0,6).map(x=>el('div',{},mediaThumb(x.f)))),
    note&&el('div',{class:'hint',text:note}),
    p&&el('a',{href:'#/fotograflar/'+encodeURIComponent(s.pool),text:'Havuzu aç'}));
}
function nSeg(s,spec){
  const cur=+s[spec.k]||3;
  return el('div',{class:'f'},el('span',{class:'lab'},spec.label),el('div',{class:'seg'},spec.opts.map(v=>btn(String(v),()=>edit(()=>{if(v===3)delete s[spec.k];else s[spec.k]=v},null,{structure:true}),v===cur?'on':''))));
}
function secCard(s,base){
  const path=`${base}:sec`,isVideo=s.type==='video';let touched=false;
  const inp=el('input',{type:'number',min:4,max:600,step:1,value:s.sec??10,'data-path':path,'aria-label':'Süre, saniye',class:'tnum'});
  const write=v=>edit(()=>{s.sec=v},path);
  inp.addEventListener('input',()=>{touched=true;const v=Math.round(+inp.value);if(inp.value!==''&&v>=4&&v<=600)write(v)});
  inp.addEventListener('blur',()=>{if(!touched)return;touched=false;let v=Math.round(+inp.value);if(inp.value===''||!Number.isFinite(v))v=10;v=Math.min(600,Math.max(4,v));inp.value=v;if(s.sec!==v)write(v)});
  return el('section',{class:'card'},el('h3',{text:'Süre'}),
    isVideo&&el('div',{class:'hint',style:'margin-bottom:6px',text:'Video bitene kadar oynar. Açılmazsa en fazla:'}),
    el('div',{class:'sec-row'},inp,el('span',{text:'sn'}),!isVideo&&[8,10,15,20].map(v=>btn(String(v),()=>{inp.value=v;write(v)},'small'))));
}

/* ===== upload ===== */
const ACCEPT={image:'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',video:'video/mp4,.mp4',imagevideo:'image/jpeg,image/png,image/webp,video/mp4,.jpg,.jpeg,.png,.webp,.mp4',audio:'audio/*,.mp3,.m4a,.aac,.ogg,.wav'};
const UP_EXT=['jpg','jpeg','png','webp','mp4','mp3','m4a','aac','ogg','wav'];
const UP={queue:[],active:0};
function checkFile(f){
  const ext=(f.name.match(/\.([^.]+)$/)||[])[1]?.toLowerCase()||'';
  if(ext==='heic'||ext==='heif')return 'iPhone HEIC biçimi. Telefonda Ayarlar > Kamera > Biçimler > En Uyumlu seçin ya da JPG olarak gönderin.';
  if(!UP_EXT.includes(ext))return 'Bu dosya türü desteklenmiyor. JPG, PNG, WEBP, MP4, MP3, M4A kullanın.';
  const lim=ext==='mp4'?2*1024**3:60*1024**2;
  if(f.size>lim)return `Dosya ${fmtBytes(f.size)}, sınır ${fmtBytes(lim)}.`;
  return '';
}
/* fotoğrafı kırpmadan uzun kenarı 2400'e indir; çözülemezse aslını gönder */
function shrink(file){return new Promise(ok=>{
  if(!/\.(jpe?g|png|webp)$/i.test(file.name))return ok({body:file,name:file.name});
  const u=URL.createObjectURL(file),im=new Image();
  im.onload=()=>{const M=2400,k=Math.min(1,M/Math.max(im.width,im.height));
    if(k===1&&/jpeg|png|webp/.test(file.type)){URL.revokeObjectURL(u);return ok({body:file,name:file.name})}
    const c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
    c.toBlob(b=>{URL.revokeObjectURL(u);if(!b)return ok({body:file,name:file.name});ok({body:b,name:file.name.replace(/\.[^.]+$/,'')+'.jpg'})},'image/jpeg',.9)};
  im.onerror=()=>{URL.revokeObjectURL(u);ok({body:file,name:file.name})};im.src=u})}
function upRow(job){
  const n=el('div',{class:'n',text:job.file.name,title:job.file.name}),bar=el('i'),st=el('div',{class:'st tnum',text:'Sırada'}),acts=el('div',{class:'acts'});
  const row=el('div',{class:'uprow'},n,acts,el('div',{class:'upbar'},bar),st);
  job.ui={row,bar,st,acts};return row;
}
function upActs(job,...b){job.ui.acts.replaceChildren(...b.filter(Boolean))}
function upload(file,{box,onDone}={}){
  const job={file,onDone,box:box||$('#uploads')};job.box.append(upRow(job));
  const bad=checkFile(file);
  if(bad){jobFail(job,bad,false);return job}
  enqueue(job);return job;
}
function enqueue(job){upActs(job,btn('İptal',()=>cancelJob(job)));job.ui.row.classList.remove('err');job.ui.st.textContent='Sırada';job.ui.bar.style.width='0';UP.queue.push(job);state.uploading++;pump()}
function jobEnd(job){state.uploading=Math.max(0,state.uploading-1)}
function cancelJob(job){const q=UP.queue.indexOf(job);if(q>=0){UP.queue.splice(q,1);jobEnd(job)}job.cancelled=true;job.xhr?.abort();job.ui.row.remove()}
function jobFail(job,msg,retry=true){job.ui.row.classList.add('err');job.ui.st.textContent=msg;upActs(job,retry&&btn('Tekrar dene',()=>enqueue(job)),btn('Kapat',()=>job.ui.row.remove()))}
async function pump(){
  while(UP.active<3&&UP.queue.length){const job=UP.queue.shift();UP.active++;runJob(job).finally(()=>{UP.active--;jobEnd(job);pump()})}
}
async function runJob(job){
  job.ui.st.textContent='Hazırlanıyor';
  const{body,name}=await shrink(job.file);
  if(job.cancelled)return;
  await new Promise(done=>{
    const x=new XMLHttpRequest();job.xhr=x;const t0=performance.now();
    x.open('POST','/api/upload?name='+encodeURIComponent(name));
    x.upload.onprogress=e=>{if(!e.lengthComputable)return;const p=e.loaded/e.total*100,sec=(performance.now()-t0)/1000;job.ui.bar.style.width=p.toFixed(1)+'%';
      job.ui.st.textContent=`%${Math.round(p)} · ${fmtBytes(e.loaded/Math.max(.2,sec))}/sn`};
    x.onerror=()=>{if(!job.cancelled)jobFail(job,'Bağlantı koptu');done()};
    x.onabort=()=>done();
    x.onload=()=>{let j={};try{j=JSON.parse(x.responseText)}catch(e){}
      if(x.status===401){sessionExpired();jobFail(job,'Oturum sona erdi');return done()}
      if(x.status<200||x.status>=300||!j.path){jobFail(job,j.error||(x.status===413?'Dosya çok büyük':errText(x.status)));return done()}
      const kind=isVid(j.path)?'video':isAud(j.path)?'audio':'image';
      state.media.set(j.path,{path:j.path,folder:'media',kind,size:j.size,mtime:Date.now(),isNew:true});
      if(job.box===$('#uploads'))job.ui.row.remove();else{job.ui.st.textContent='Yüklendi';job.ui.bar.style.width='100%';upActs(job)}
      try{job.onDone?.(j.path,job)}finally{done()}};
    x.send(body);
  });
}

/* ===== preview ===== */
const REASON={'pool-empty':'Havuz boş','no-composites':'Bu havuzda birleşik vaka yok','no-items':'Hiçbir tedavinin başlığı yok','no-news':'Şu an haber yok','no-cam':'Kamera görüntüsü yok','unknown-type':"Bu tür TV'de gösterilmez",error:'Önizleme hatası'};
const pv=()=>$('#pv');
let pvT=0,pvFailT=0,lastSent=null;
const pvPost=m=>{try{pv().contentWindow?.postMessage(m,location.origin)}catch(e){}};
const pushPreview=()=>{clearTimeout(pvT);pvT=setTimeout(sendPreview,250)};
function curView(){
  const d=state.draft;if(!d)return null;
  if(ui.histView)return{content:ui.histView.content,at:Math.min(ui.histIdx||0,Math.max(0,(ui.histView.content.slides||[]).length-1))};
  if(ui.route==='fotograflar'){
    const key=state.selection.poolKey,p=d.pools[key];if(!p)return null;
    const type=poolKind(p)==='gallery'?'gallery':'case';
    const list=(p.items||[]).filter(x=>x.f);const it=(p.items||[])[state.selection.caseIdx];
    const pick=Math.max(0,list.indexOf(it));
    return{content:{...d,slides:[...d.slides,{type,pool:key,sec:10}]},at:d.slides.length,pick,synthetic:true};
  }
  const k=Math.max(0,d.slides.findIndex(s=>s._id===state.selection.slideId));const s=d.slides[k];if(!s)return null;
  const v={content:d,at:k};
  if(['case','casewall','gallery'].includes(s.type))v.pick=state.selection.pick||0;
  if(s.type==='treatment')v.pick=state.selection.itemIdx||0;
  return v;
}
function sendPreview(){
  if(!state.previewReady||ui.playing)return;
  if(!['akis','gorunum','fotograflar','altyazi','marka'].includes(ui.route)&&!ui.histView)return;
  const v=curView();if(!v)return;
  lastSent=v;
  const m={type:'render',content:v.content,at:v.at,lang:ui.lang||'tr'};if(Number.isInteger(v.pick))m.pick=v.pick;
  pvPost(m);
}
function pvOverlay(text){const o=$('#pvOverlay');o.hidden=!text;o.textContent=text?`Bu slayt TV'de atlanır: ${text}`:''}
function onPvMessage(e){
  if(e.origin!==location.origin||e.source!==pv().contentWindow)return;
  const m=e.data||{};
  if(m.type==='ready'){
    state.previewReady=true;clearTimeout(pvFailT);$('#pvFail').hidden=true;
    state.bgTable=m.bg&&typeof m.bg==='object'?m.bg:{};
    if(ui.route==='akis')renderList();if(state.draft){scheduleDerived();sendPreview()}
    if(state.selection.slideId&&ui.route==='akis')renderEditor();
  }
  if(m.type==='rendered'){
    if(Array.isArray(m.ticker)){state.ticker=m.ticker;paintOrder()}
    const synth=lastSent?.synthetic&&m.at===lastSent.at&&!ui.playing;
    if(ui.histView){pvOverlay(m.ok?'':(REASON[m.reason]||''));return}
    const s=state.draft?.slides[m.at];
    if(!synth&&s){const prev=state.render.get(s._id);state.render.set(s._id,{ok:m.ok,reason:m.reason,fit:m.fit||[],missing:m.missing||[]});
      if(serialize(prev)!==serialize(state.render.get(s._id)))scheduleDerived()}
    if(ui.playing){ui.playAt=m.at;paintDock();return}
    let why='';
    if(!m.ok){why=REASON[m.reason]||'Önizleme hatası';if(s?.type==='weather'&&!synth)why='Hava durumu alınamadı'}
    pvOverlay(why);paintDock();
  }
  if(m.type==='ticker'&&Array.isArray(m.ticker)){state.ticker=m.ticker;paintOrder()}
}
function watchPreview(){
  clearTimeout(pvFailT);
  pvFailT=setTimeout(()=>{if(state.previewReady)return;const f=$('#pvFail');f.hidden=false;
    f.replaceChildren(el('span',{text:'Önizleme açılamadı'}),btn('Yeniden dene',()=>{f.hidden=true;state.previewReady=false;pv().src='/?preview';watchPreview()},'small'))},5000);
}
function setFull(on){document.body.classList.toggle('dock-full',on)}
function fitOf(id){return state.render.get(id)}
function fitBadges(r){
  if(!r||!r.ok)return [];
  const lst=(r.fit||[]);if(!lst.length)return [];
  const NAME={top:'Başlık',col:'Yazı',news:'Haber'};
  const worst=new Map();lst.forEach(f=>{const n=NAME[f.block]||'Yazı';if(!worst.has(n)||worst.get(n).scale>f.scale)worst.set(n,f)});
  return [...worst].map(([n,f])=>{const p=Math.round(f.scale*100);
    if(f.scale>=.8)return el('span',{class:'badge ok'},ic('check'),`${n} sığıyor`);
    if(f.scale>=.6)return el('span',{class:'badge warn'},ic('warn'),`${n} %${p}'e küçüldü`);
    return el('span',{class:'badge err'},ic('error'),`${n} çok küçüldü, %${p}`)});
}

/* ===== route:akis ===== */
const byId=id=>state.draft?.slides.find(s=>s._id===id);
const curSlide=()=>byId(state.selection.slideId);
function tvNumbers(){const m=new Map();let n=0;for(const s of state.draft.slides)if(s.on!==false&&KNOWN.has(s.type))m.set(s._id,++n);return m}
function roundInfo(){let sec=0,on=0,vid=false;for(const s of state.draft.slides){if(s.on===false||!KNOWN.has(s.type))continue;on++;if(s.type==='video')vid=true;else sec+=Math.max(4,+s.sec||10)}return{sec,on,vid}}
function summary(s){
  const t=[s.t1,s.t2].filter(Boolean).join(' ');
  if(['case','casewall','gallery'].includes(s.type))return (state.draft.pools[s.pool]?.label||s.pool||'Havuz yok')+(t?' · '+t:'');
  if(s.type==='treatment')return (s.items||[]).map(x=>[x.t1,x.t2].filter(Boolean).join(' ')).filter(Boolean).join(', ')||'Başlık yok';
  if(s.type==='video')return s.pool?(state.draft.pools[s.pool]?.label||s.pool)+' (sırayla)':baseName(s.src||s.img)||'Video seçilmedi';
  if(s.type==='photo')return baseName(s.img)||'Fotoğraf seçilmedi';
  if(s.type==='weather')return 'Canlı';
  return t||'Başlık yok';
}
function thumbSrc(s){
  if(s.img)return s.img;if(s.src)return s.src;
  const it=(Array.isArray(s.items)?s.items:[]).find(x=>x?.img);if(it)return it.img;
  const f=(state.draft.pools[s.pool]?.items||[]).find(x=>x.f);if(f)return f.f;
  return (s.bg??state.bgTable[s.type])||'';
}
const rowRefs=new Map();
function buildRow(s){
  const thumb=el('div',{class:'s-thumb'}),no=el('span',{class:'s-no'}),typ=el('span',{class:'s-type'}),t2=el('div',{class:'s-t2'}),t3=el('div',{class:'s-t3'}),st=el('span',{class:'s-st'});
  const toggle=fieldSwitch('',s.on!==false,v=>{edit(()=>{s.on=v});if(s._id===state.selection.slideId)renderEditor()},{title:'Yayında','aria-label':'Yayında'});
  const sw=toggle,more=btn(ic('more'),e=>{e.stopPropagation();rowMenu(s,more)},'s-more',{'aria-label':'Slayt işlemleri',title:'İşlemler'});
  const row=el('div',{class:'srow','data-id':s._id,tabindex:0,role:'button',on:{click:()=>selectSlide(s._id),
    keydown:e=>{if(e.key==='Enter'&&e.target===row)selectSlide(s._id)}}},
    el('span',{class:'grip',title:'Sürükleyin'},ic('grip')),thumb,
    el('div',{class:'s-body'},el('div',{class:'s-t1'},no,typ),t2,t3),
    el('div',{class:'s-right'},sw,el('div',{class:'s-mini'},st,more)));
  rowRefs.set(s._id,{row,thumb,no,typ,t2,t3,st,swi:$('input',toggle),src:null});
  return row;
}
function paintRows(){
  if(!$('#rows'))return;
  const nums=tvNumbers();
  const r=roundInfo();
  const sum=$('#roundSum');
  if(sum)sum.replaceChildren(el('b',{class:'tnum',text:`Bir tur: ${fmtDur(r.sec)}${r.vid?' + video':''}`}),`${r.on} slayt yayında`);
  state.draft.slides.forEach(s=>{
    const R=rowRefs.get(s._id);if(!R)return;
    const n=nums.get(s._id),off=s.on===false;
    R.row.classList.toggle('off',off);R.row.classList.toggle('sel',s._id===state.selection.slideId);
    R.no.textContent=n?n+'.':'–';R.typ.textContent=typeName(s);
    R.t2.textContent=summary(s);R.t2.title=summary(s);
    R.t3.textContent=off?'Yayında değil':s.type==='video'?'Video süresi':`${Math.max(4,+s.sec||10)} sn`;
    const src=thumbSrc(s);
    if(src!==R.src){R.src=src;R.thumb.replaceChildren(src?mediaThumb(src):ic(s.type==='weather'||s.type==='cam'?'tv':s.type==='news'?'ticker':'photo'))}
    const iss=[...state.byPath.entries()].filter(([p])=>p==='slide:'+s._id||p.startsWith(`slide:${s._id}:`)).flatMap(([,l])=>l);
    const err=iss.filter(x=>x.level==='error'),warn=iss.filter(x=>x.level==='warn');
    R.st.className='s-st '+(err.length?'err':warn.length?'warn':'');
    R.st.title=[...err,...warn].map(x=>x.msg).join('\n');
    R.st.replaceChildren(...(err.length?[ic('error')]:warn.length?[ic('warn')]:[]));
    R.swi.checked=!off;
  });
}
function renderList(){
  const box=$('#rows');if(!box)return;rowRefs.clear();
  box.replaceChildren(...state.draft.slides.map(buildRow));
  paintRows();
}
function renderAkis(arg){
  const d=state.draft;
  if(arg){const s=d.slides[(+arg||1)-1];if(s&&s._id!==state.selection.slideId)setSelection(s._id)}
  if(!curSlide()&&d.slides.length)setSelection(d.slides[0]._id);
  syncHash();
  const rows=el('div',{id:'rows'});
  const keep=[$('#slist')?.scrollTop||0,$('#editor')?.scrollTop||0];
  $('#route').replaceChildren(el('div',{class:'akis'},
    el('section',{id:'slist','aria-label':'Slayt listesi'},
      el('div',{class:'slist-head'},el('div',{class:'sum',id:'roundSum'}),btn([ic('plus'),'Slayt ekle'],openAdd,'primary small')),rows),
    el('section',{id:'editor','aria-label':'Slayt düzenleyici'})));
  $('#slist').scrollTop=keep[0];
  sortable(rows,{sel:'.srow',handle:'.grip',onMove:(f,t)=>edit(dd=>moveArr(dd.slides,f,t),null,{structure:true})});
  renderList();renderEditor();$('#editor').scrollTop=keep[1];dockAkis();
}
function setSelection(id){const s=state.selection;s.slideId=id;s.itemIdx=0;s.pick=0;computeLink()}
function selectSlide(id){if(state.selection.slideId===id)return;
  if(ui.playing)stopPlay(true);
  setSelection(id);syncHash();paintRows();renderEditor();$('#editor')&&($('#editor').scrollTop=0);dockAkis();pushPreview()}
function syncHash(){if(ui.route!=='akis')return;const k=state.draft.slides.findIndex(s=>s._id===state.selection.slideId);if(k<0)return;const h='#/akis/'+(k+1);if(location.hash!==h)history.replaceState(null,'',h)}
function computeLink(){
  ui.link=null;const s=curSlide();if(!s||!Array.isArray(s.items)||!s.items.length)return;
  const me=serialize(s.items);
  const other=state.draft.slides.find(x=>x!==s&&x.type===s.type&&Array.isArray(x.items)&&serialize(x.items)===me);
  if(other)ui.link={slideId:s._id,otherId:other._id,on:true};
}
function syncLinked(){const l=ui.link;if(!l?.on)return;const a=byId(l.slideId),b=byId(l.otherId);if(a&&b&&a!==b)b.items=structuredClone(a.items)}
function dupSlide(s){
  const k=state.draft.slides.indexOf(s),c=structuredClone(s);
  c._id=rid();if(Array.isArray(c.items))c.items.forEach(x=>{if(x&&typeof x==='object')x._id=rid()});
  edit(d=>d.slides.splice(k+1,0,c),null);setSelection(c._id);rerender();toast('Slayt çoğaltıldı');
}
function moveSlide(s,dir){const a=state.draft.slides,k=a.indexOf(s),t=k+dir;if(t<0||t>=a.length)return;edit(d=>moveArr(d.slides,k,t),null,{structure:true})}
function delSlide(s){
  const a=state.draft.slides,k=a.indexOf(s),copy=structuredClone(s),wasSel=s._id===state.selection.slideId;
  edit(d=>d.slides.splice(k,1),null);const mark=state.undo.at(-1);
  if(wasSel){const n=a[Math.min(k,a.length-1)];setSelection(n?._id||null)}
  rerender();
  toast('Slayt silindi',{ms:10000,action:{label:'Geri al',fn:()=>{if(state.undo.at(-1)===mark)undo();else{edit(d=>d.slides.splice(Math.min(k,d.slides.length),0,copy),null);setSelection(copy._id);rerender()}}}});
}
function rowMenu(s,anchor){
  const a=state.draft.slides,k=a.indexOf(s);
  popup(anchor,[{label:'Çoğalt',key:'Ctrl+D',fn:()=>dupSlide(s)},{label:'Yukarı taşı',key:'Alt+↑',disabled:k===0,fn:()=>moveSlide(s,-1)},{label:'Aşağı taşı',key:'Alt+↓',disabled:k===a.length-1,fn:()=>moveSlide(s,1)},{label:'Sil',danger:true,fn:()=>delSlide(s)}]);
}
function openAdd(){
  const d=dialog({title:'Slayt ekle',cls:'mid',body:ADD_GROUPS.map(([g,cards])=>[el('div',{class:'addgroup',text:g}),
    el('div',{class:'addgrid'},cards.map(([type,name,desc])=>el('button',{type:'button',class:'addcard','data-type':type,on:{click:()=>{d.close();addSlide(type)}}},el('b',{text:name}),el('span',{text:desc}))))])});
}
function addSlide(type){
  const pools=state.draft.pools,keys=Object.keys(pools);
  const s={type,on:true,sec:10,...NEW[type]()};
  if('pool' in s&&!pools[s.pool])s.pool=keys[0]??s.pool;
  s._id=rid();if(Array.isArray(s.items))s.items.forEach(x=>x._id=rid());
  const k=state.draft.slides.findIndex(x=>x._id===state.selection.slideId);
  edit(d=>d.slides.splice(k<0?d.slides.length:k+1,0,s),null);
  setSelection(s._id);ui.pendingFocus=type==='treatment'?`slide:${s._id}:items:${s.items[0]._id}:t1`:null;
  rerender();
}
function pressFocus(path){
  const t=$(`[data-path="${CSS.escape(path)}"]`);if(!t)return false;
  let d=t.closest('details');while(d){d.open=true;d=d.parentElement?.closest('details')}
  t.scrollIntoView({block:'center'});t.focus({preventScroll:true});t.classList.add('flash');setTimeout(()=>t.classList.remove('flash'),1200);return true;
}
function goPath(path){
  if(!path||path==='global'){location.hash='#/akis';return}
  const[a,b,c,d]=path.split(':');
  ui.pendingFocus=path;
  if(a==='slide'){setSelection(b);if(c==='items'){const s=byId(b);const k=(s?.items||[]).findIndex(x=>x._id===d);if(k>=0)state.selection.itemIdx=k}
    if(ui.route==='akis'){rerender()}else location.hash='#/akis/'+(state.draft.slides.findIndex(s=>s._id===b)+1)}
  else if(a==='pool'){const p=state.draft.pools[b];state.selection.poolKey=b;if(c==='item'&&p){const k=p.items.findIndex(x=>x._id===d);if(k>=0)state.selection.caseIdx=k}const h='#/fotograflar/'+encodeURIComponent(b);if(location.hash===h)rerender();else location.hash=h}
  else if(a==='ticker'){if(location.hash==='#/altyazi')rerender();else location.hash='#/altyazi'}
  else if(a==='look')location.hash='#/gorunum';
  else if(a==='brand')location.hash='#/marka';
  else if(a==='music'){if(location.hash==='#/muzik')rerender();else location.hash='#/muzik'}
}
function renderEditor(){
  const host=$('#editor');if(!host)return;
  const s=curSlide();
  if(!s){host.replaceChildren(el('div',{class:'empty',text:'Henüz slayt yok. Soldan yeni bir slayt ekleyin.'}));return}
  const base='slide:'+s._id,sch=SCHEMA[s.type],nums=tvNumbers(),n=nums.get(s._id);
  const head=el('div',{class:'ed-head'},el('h2',{text:typeName(s)}),
    el('div',{class:'sp'},fieldSwitch('Yayında',s.on!==false,v=>{edit(()=>{s.on=v});renderEditor()}),
      btn(ic('copy'),()=>dupSlide(s),'icon small',{title:'Çoğalt (Ctrl+D)','aria-label':'Çoğalt'}),btn(ic('trash'),()=>delSlide(s),'icon small danger',{title:'Sil','aria-label':'Sil'})),
    el('div',{class:'sub',text:n?`TV'de ${n}. sırada`:'Yayında değil'}));
  if(!sch){
    host.replaceChildren(head,el('div',{class:'alert warn',text:"Bu tür TV'de gösterilmez"}),el('section',{class:'card'},el('h3',{text:'Ham veri'}),el('pre',{style:'white-space:pre-wrap;word-break:break-all;font-size:13px;margin:0',text:JSON.stringify(JSON.parse(serialize(s)),null,2)})),
      btn('Sil',()=>delSlide(s),'danger'));return;
  }
  const kids=[head,msgsBox(base)];
  /* kart bazlı tür: yazılar ve foto seçili karta yazılır */
  let ctx=s,ctxBase=base;
  if(sch.cards){
    if(!(s.items||[]).some(x=>x.t1||x.t2))kids.push(el('div',{class:'alert err'},ic('error'),el('span',{style:'flex:1 1 0;min-width:0',text:"Başlık yazılana kadar bu slayt TV'de görünmez"})));
    const items=Array.isArray(s.items)?s.items:[];
    if(state.selection.itemIdx>=items.length)state.selection.itemIdx=Math.max(0,items.length-1);
    const it=items[state.selection.itemIdx];
    if(it){ctx=it;ctxBase=`${base}:items:${it._id}`}
    kids.push(cardTabs(s));
    if(!it){kids.push(el('div',{class:'empty',text:'Henüz kart yok. Üstten yeni kart ekleyin.'}))}
  }
  if(ui.link&&ui.link.slideId===s._id){const o=byId(ui.link.otherId);const no=nums.get(ui.link.otherId)||state.draft.slides.indexOf(o)+1;
    if(o)kids.push(el('div',{class:'info',style:'margin-bottom:12px;flex-wrap:wrap'},el('span',{style:'flex-basis:100%',text:`Bu liste ${no}. slaytta da aynı.`}),
      fieldSwitch('Değişiklikleri iki slayta da uygula',ui.link.on,v=>{ui.link.on=v;if(v)syncLinked();changed()})))}
  if(!sch.cards||ctx!==s){
    const after=sch.cards?paintTabs:null;
    const txt=sch.texts.map(f=>f.w==='facts'?fieldFacts(ctx,ctxBase):fieldText(f,ctx,ctxBase,after));
    if(txt.length)kids.push(el('section',{class:'card'},el('h3',{text:'Yazılar'}),el('div',{id:'edFit',class:'badges',style:'margin-bottom:8px'}),txt));
    if(txt.length){
      /* İngilizce karşılıklar: ctx.en içinde durur, boş alan TV'de Türkçe gösterilir */
      const en=ctx.en&&typeof ctx.en==='object'?ctx.en:{},att=()=>{if(ctx.en!==en)ctx.en=en},eb=ctxBase+':en';
      const etx=sch.texts.map(f=>f.w==='facts'?fieldFacts(en,eb,att):fieldText({...f,attach:att,placeholder:(f.join?[ctx[f.k],ctx[f.join]].filter(Boolean).join(' '):ctx[f.k])||f.placeholder||''},en,eb,null));
      kids.push(el('details',{class:'card',open:!!ui.enOpen,on:{toggle:e=>{ui.enOpen=e.target.open}}},el('summary',{text:'İngilizce yazılar (English)'}),
        el('div',{class:'hint small',style:'margin-bottom:8px',text:"Dil, kumandada yukarı tuşuyla açılan menüden seçilir. Boş bırakılan alan TV'de Türkçe görünür."}),etx));
    }
    const med=sch.media.map(f=>renderMediaSpec(f,ctx,ctxBase,s,base)).filter(Boolean);
    if(med.length)kids.push(el('section',{class:'card'},el('h3',{text:sch.texts.length||s.type==='video'||s.type==='photo'?'Fotoğraf':'İçerik'}),med));
  }
  kids.push(secCard(s,base));
  if(sch.adv.length){
    const adv=sch.adv.map(f=>{
      if(f.w==='bg')return f.item?(ctx!==s?bgControl(ctx,ctxBase,f,s):null):bgControl(s,base,f,s);
      return renderMediaSpec(f,s,base,s,base)}).filter(Boolean);
    const openIt=s.rev||s.n||s.bg!=null||(s.type==='treatment'&&ctx.bg);
    kids.push(el('details',{class:'card',open:!!(openIt&&ui.advOpen?.has(s._id))||ui.advOpen?.has(s._id),on:{toggle:e=>{ui.advOpen||=new Set();e.target.open?ui.advOpen.add(s._id):ui.advOpen.delete(s._id)}}},el('summary',{text:'Gelişmiş'}),adv));
  }
  host.replaceChildren(...kids);
  paintMsgs();paintDock();
}
function renderMediaSpec(f,o,b,s,sb){
  switch(f.w){
    case 'info':return el('div',{class:'info',text:f.text});
    case 'newsinfo':{const n=(state.news?.items||[]).length,u=state.news?.updated;return el('div',{class:'info',style:'flex-wrap:wrap'},el('span',{text:`Şu an ${n} haber${u?' · '+ago(u)+' güncellendi':''}`}),el('a',{href:'#/altyazi',text:'Haber ayarları'}))}
    case 'photo':return photoField({label:f.label,video:f.video,required:f.required,path:`${b}:${f.k}`,get:()=>o[f.k],
      set:p=>edit(()=>{o[f.k]=p}),clear:()=>edit(()=>{o[f.k]=''})});
    case 'video':return photoField({label:'Video dosyası',only:'video',path:`${b}:src`,get:()=>o.src||o.img,set:p=>edit(()=>{o.src=p;delete o.pool;if('img' in o)delete o.img},null,{structure:true}),clear:()=>edit(()=>{o.src='';if('img' in o)delete o.img})});
    case 'switch':return el('div',{class:'f'},fieldSwitch(f.label,!!o[f.k],v=>edit(()=>{if(f.trueOnly){if(v)o[f.k]=true;else delete o[f.k]}else o[f.k]=v})));
    case 'pool':return poolPicker(o,b,f);
    case 'nseg':return nSeg(o,f);
    case 'handles':return el('div',{class:'f'},el('span',{class:'lab'},'Sosyal medya'),['Instagram','YouTube','LinkedIn'].map((n,i)=>{const path=`${b}:handles:${i}`;
      const inp=el('input',{type:'text',value:(o.handles||[])[i]||'','data-path':path,'aria-label':n,on:{input:e=>edit(()=>{const a=[0,1,2].map(j=>String((o.handles||[])[j]??''));a[i]=e.target.value;o.handles=a},path)}});
      return el('div',{class:'two'},el('span',{style:'align-self:center;font-size:14px',text:n}),inp)}));
    case 'qr':return fieldText({k:'qr',label:'QR kodun açacağı adres',placeholder:'https://...'},o,b,null).appendChild(el('div',{class:'hint small',text:'QR için TV\'de internet gerekir'})).parentElement;
    case 'strip':return stripEditor(o,b);
  }
  return null;
}
function stripEditor(s,base){
  const items=Array.isArray(s.items)?s.items:[];
  const box=el('div',{class:'stripcards'},items.map((it,k)=>{const b=`${base}:items:${it._id}`;
    return el('div',{class:'stripcard'},
      el('div',{class:'tophead'},el('span',{class:'grip',title:'Sürükleyin'},ic('grip')),`Fotoğraf ${k+1}`,el('span',{class:'sp'}),
        btn(ic('close'),()=>edit(()=>s.items.splice(k,1),null,{structure:true}),'small icon ghost',{'aria-label':'Çıkar',title:'Çıkar'})),
      photoField({label:'Fotoğraf',path:`${b}:img`,get:()=>it.img,set:p=>edit(()=>{it.img=p}),clear:()=>edit(()=>{it.img=''})}),
      fieldText({k:'label',label:'Alt yazı',limit:LIMITS.label},it,b))}));
  sortable(box,{sel:'.stripcard',handle:'.grip',axis:'x',onMove:(f,t)=>edit(()=>moveArr(s.items,f,t),null,{structure:true})});
  return el('div',{},box,el('div',{class:'rowline',style:'margin-top:8px'},btn([ic('plus'),'Fotoğraf ekle'],async()=>{
      const r=await pickFile({kind:'image',multi:true});if(r?.length)edit(()=>{s.items||=[];r.forEach(p=>s.items.push({img:p,label:'',_id:rid()}))},null,{structure:true})},'small'),
    el('span',{class:'hint small',text:'Soldan sağa, eskiden yeniye dizin'})));
}
let tabsBox=null,tabsSlide=null;
function paintTabs(){
  const s=tabsSlide;if(!tabsBox||!s)return;
  $$('.tab',tabsBox).forEach((t,k)=>{const it=s.items[k];t.textContent=[it?.t1,it?.t2].filter(Boolean).join(' ')||`Kart ${k+1}`});
}
function cardTabs(s){
  const items=Array.isArray(s.items)?s.items:[];const sel=state.selection;
  const pick=k=>{sel.itemIdx=k;renderEditor();pushPreview()};
  const row=el('div',{class:'tabs',role:'tablist'});
  items.forEach((it,k)=>row.append(el('button',{type:'button',class:'tab'+(k===sel.itemIdx?' on':''),role:'tab',title:[it.t1,it.t2].filter(Boolean).join(' '),text:[it.t1,it.t2].filter(Boolean).join(' ')||`Kart ${k+1}`,on:{click:()=>pick(k)}})));
  tabsBox=row;tabsSlide=s;
  sortable(row,{sel:'.tab',axis:'x',onMove:(f,t)=>{const id=items[sel.itemIdx]?._id;edit(()=>moveArr(s.items,f,t));sel.itemIdx=Math.max(0,s.items.findIndex(x=>x._id===id));renderEditor()}});
  const cur=items[sel.itemIdx];
  return el('div',{},row,el('div',{class:'rowline',style:'margin-bottom:12px'},
    btn([ic('plus'),'Kart ekle'],()=>{const it={kicker:'',t1:'',t2:'',body:'',facts:[],img:'',_id:rid()};edit(()=>{s.items||=[];s.items.push(it)});sel.itemIdx=s.items.length-1;ui.pendingFocus=`slide:${s._id}:items:${it._id}:t1`;rerender()},'small'),
    cur&&btn('Çoğalt',()=>{const c=structuredClone(cur);c._id=rid();edit(()=>s.items.splice(sel.itemIdx+1,0,c));sel.itemIdx++;rerender()},'small'),
    cur&&btn('Sil',()=>{edit(()=>s.items.splice(sel.itemIdx,1));sel.itemIdx=Math.max(0,sel.itemIdx-1);rerender()},'small danger')));
}
function poolLen(s){return (state.draft.pools[s.pool]?.items||[]).filter(x=>x.f).length}
function dockAkis(){
  const p=$('#dockPanel');const s=curSlide();const kids=[];
  const seg=el('div',{class:'seg'},[['one','Bu slayt'],['all','Tüm akış']].map(([v,t])=>btn(t,()=>{if(ui.mode===v)return;ui.mode=v;if(ui.playing)stopPlay(true);dockAkis();pushPreview()},ui.mode===v?'on':'')));
  const head=el('div',{class:'dock-head'},seg,ui.mode==='all'&&btn(ui.playing?[ic('stop'),'Durdur']:[ic('play'),'Oynat'],()=>ui.playing?stopPlay():startPlay(),ui.playing?'small':'small primary'),
    el('span',{class:'sp'}),btn(ui.lang==='en'?'English':'Türkçe',()=>{ui.lang=ui.lang==='en'?'tr':'en';if(ui.playing)stopPlay(true);dockAkis();sendPreview()},'small',{title:'Önizleme dili'}),
    btn([ic('expand'),'Tam ekran'],()=>setFull(true),'small'));
  kids.push(head);
  if(s&&['case','casewall','gallery'].includes(s.type)&&!ui.playing){const n=poolLen(s),sel=state.selection;
    if(n>0){const step=d=>{sel.pick=((sel.pick||0)+d+n)%n;dockAkis();pushPreview()};
      kids.push(el('div',{class:'stepper'},'Vaka',btn(ic('left'),()=>step(-1),'small icon',{'aria-label':'Önceki vaka'}),el('span',{class:'tnum',text:`${Math.min(sel.pick||0,n-1)+1}/${n}`}),btn(ic('right'),()=>step(1),'small icon',{'aria-label':'Sonraki vaka'})))}}
  kids.push(el('div',{id:'pvLine',class:'pv-line'}),el('div',{id:'pvFit',class:'badges'}),el('div',{class:'pv-note',text:'Önizleme ekranları etkilemez'}));
  p.replaceChildren(...kids);paintDock();
}
function paintDock(){
  const line=$('#pvLine'),fit=$('#pvFit'),ed=$('#edFit');
  if(ui.route!=='akis')return;
  const s=ui.playing?state.draft.slides[ui.playAt]:curSlide();
  if(line&&s){const n=tvNumbers().get(s._id);line.textContent=ui.playing?`Oynuyor: ${n||'?'}. sıra · ${typeName(s)}`:n?`Bu slayt TV'de ${n}. sırada · ${s.type==='video'?'video süresi':Math.max(4,+s.sec||10)+' sn'}`:'Bu slayt yayında değil'}
  const r=s?fitOf(s._id):null;const b=fitBadges(r);
  if(fit)fit.replaceChildren(...b);
  if(ed&&s&&!ui.playing){const low=(r?.fit||[]).some(f=>f.scale<.8);ed.replaceChildren(...(low?fitBadges(r):[]))}
}
function startPlay(){ui.playing=true;ui.playAt=null;pvOverlay('');const k=state.draft.slides.findIndex(s=>s._id===state.selection.slideId);pvPost({type:'play',content:state.draft,at:Math.max(0,k)});dockAkis()}
function stopPlay(quiet){ui.playing=false;pvPost({type:'stop'});if(!quiet){dockAkis();sendPreview()}else{setTimeout(sendPreview,0)}}

/* ===== route:foto ===== */
function poolSlides(key){const a=[];state.draft.slides.forEach((s,k)=>{if(s.pool===key)a.push(k+1)});return a}
function poolKeyFrom(label){
  const map={'ı':'i','İ':'i','I':'i','ş':'s','Ş':'s','ğ':'g','Ğ':'g','ü':'u','Ü':'u','ö':'o','Ö':'o','ç':'c','Ç':'c'};
  let k=String(label).replace(/[ıİIşŞğĞüÜöÖçÇ]/g,c=>map[c]).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'havuz';
  const taken=state.draft.pools;if(!(k in taken))return k;let n=2;while(`${k}-${n}` in taken)n++;return `${k}-${n}`;
}
function renderFoto(arg){
  const pools=state.draft.pools,keys=Object.keys(pools);
  const dosyalar=arg==='dosyalar';
  let key=dosyalar?null:(arg?decodeURIComponent(arg):state.selection.poolKey);
  if(!dosyalar&&(!key||!pools[key])){key=keys[0]||null}
  if(key!==state.selection.poolKey){state.selection.poolKey=key;state.selection.caseIdx=null;ui.picked.clear()}
  const list=el('div',{id:'plist'});
  const main=el('div',{id:'pcontent'});
  const keep=$('#pcontent')?.scrollTop||0,keep2=$('#plist')?.scrollTop||0;
  $('#route').replaceChildren(el('div',{class:'foto'},list,main));
  list.scrollTop=keep2;
  drawPoolList(list,key,dosyalar);
  if(dosyalar){drawFiles(main);}
  else if(key){drawPool(main,key);main.scrollTop=keep;dockFoto()}
  else{main.replaceChildren(el('div',{class:'empty',text:'Henüz havuz yok.'}));dockFoto()}
}
function drawPoolList(box,key,dosyalar){
  const pools=state.draft.pools;
  box.replaceChildren(...Object.entries(pools).map(([k,p])=>{
    const c=poolCounts(p),kind=poolKind(p),sl=poolSlides(k),first=(p.items||[]).find(x=>x.f);
    const links=el('div',{class:'pl-m'});
    if(sl.length){links.append('Slaytlar: ');sl.forEach((n,i)=>{links.append(el('a',{href:'#/akis/'+n,text:String(n),on:{click:e=>e.stopPropagation()}}));if(i<sl.length-1)links.append(', ')})}else links.append('Slaytta kullanılmıyor');
    return el('a',{class:'pl-row'+(k===key?' on':''),href:'#/fotograflar/'+encodeURIComponent(k)},
      el('div',{class:'pl-thumb'},first&&mediaThumb(first.f)),
      el('div',{},el('div',{class:'pl-t',text:p.label||k,title:p.label||k}),
        el('div',{class:'pl-m',text:kind==='gallery'?`${c.all} foto`:`${c.all} vaka · ${c.comp} birleşik, ${c.pair} çift`}),links));
  }),
  el('div',{class:'pl-actions'},btn([ic('plus'),'Yeni havuz'],newPool),el('a',{class:'btn'+(dosyalar?' on':''),href:'#/fotograflar/dosyalar'},ic('photo'),'Tüm dosyalar')));
}
function newPool(){
  let kind='case';
  const name=el('input',{type:'text',placeholder:'Örn. Kaş kaldırma'});
  const seg=el('div',{class:'seg'});
  const paint=()=>seg.replaceChildren(...[['case','Vaka'],['gallery','Galeri']].map(([v,t])=>btn(t,()=>{kind=v;paint()},kind===v?'on':'')));paint();
  const code=el('div',{class:'hint small',style:'margin-top:4px'});
  name.addEventListener('input',()=>{code.textContent=name.value.trim()?'Kod: '+poolKeyFrom(name.value.trim()):''});
  const go=()=>{const label=name.value.trim();if(!label)return name.focus();const key=poolKeyFrom(label);
    edit(dd=>{dd.pools[key]={label,kind,items:[]}});d.close();state.selection.poolKey=key;location.hash='#/fotograflar/'+encodeURIComponent(key)};
  name.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go()}});
  const d=dialog({title:'Yeni havuz',body:[el('label',{class:'f'},el('span',{class:'lab'},'Havuz adı'),name,code),el('div',{class:'f'},el('span',{class:'lab'},'Türü'),seg)],
    foot:[btn('Vazgeç',()=>d.close()),btn('Oluştur',go,'primary')]});
  name.focus();
}
function caseCard(p,it,k,kind){
  const sel=state.selection.caseIdx===k,multi=ui.picked.has(it._id);
  const body=[];
  const ph=(f,mid)=>el('div',{class:'cph'},mediaThumb(f),mid&&el('i',{class:'cmid '+mid}));
  if(it.b)body.push(el('div',{class:'cpair'},el('div',{},ph(it.b),el('div',{class:'clabs',text:'ÖNCE'})),el('div',{},ph(it.f),el('div',{class:'clabs',text:'SONRA'}))));
  else if(kind==='gallery'&&!it.lay)body.push(ph(it.f));
  else if(it.lay==='v')body.push(el('div',{class:'cwrap v'},el('div',{class:'clabs v'},el('span',{text:'SONRA'}),el('span',{text:'ÖNCE'})),el('div',{style:'flex:1;min-width:0'},ph(it.f,'v'))));
  else if(it.lay||kind==='case')body.push(ph(it.f,'h'),el('div',{class:'clabs'},el('span',{text:'ÖNCE'}),el('span',{text:'SONRA'})));
  else body.push(ph(it.f));
  return el('div',{class:'ccard'+(sel?' sel':'')+(multi?' multi':''),tabindex:0,role:'button','data-idx':k,'aria-label':`Vaka ${k+1}`,
    on:{click:e=>cardClick(e,k),keydown:e=>{if(e.key==='Enter')cardClick(e,k)}}},
    body,(it.m||it.v)&&el('div',{class:'cchips'},it.m&&el('span',{class:'chip t',text:it.m}),it.v&&el('span',{class:'chip',text:it.v})),msgsBox(`pool:${state.selection.poolKey}:item:${it._id}:f`));
}
function cardClick(e,k){
  const key=state.selection.poolKey,p=state.draft.pools[key],it=p.items[k];
  if(e.shiftKey&&state.selection.caseIdx!=null){const a=Math.min(state.selection.caseIdx,k),b=Math.max(state.selection.caseIdx,k);for(let i=a;i<=b;i++)ui.picked.add(p.items[i]._id);redrawPool();return}
  if(e.ctrlKey||e.metaKey){ui.picked.has(it._id)?ui.picked.delete(it._id):ui.picked.add(it._id);redrawPool();return}
  ui.picked.clear();state.selection.caseIdx=k;redrawPool();dockFoto();pushPreview();
}
function paintChips(it){const c=$(`.ccard[data-idx="${state.selection.caseIdx}"]`);if(!c)return;$('.cchips',c)?.remove();
  if(it.m||it.v)c.insertBefore(el('div',{class:'cchips'},it.m&&el('span',{class:'chip t',text:it.m}),it.v&&el('span',{class:'chip',text:it.v})),c.lastChild)}
function redrawPool(){const m=$('#pcontent'),k=state.selection.poolKey;if(!m||!k)return;const t=m.scrollTop;drawPool(m,k);m.scrollTop=t}
function drawPool(main,key){
  const pools=state.draft.pools,p=pools[key],kind=poolKind(p),items=p.items||[];
  const lab=el('input',{type:'text',value:p.label||'','data-path':`pool:${key}:label`,'aria-label':'Havuz adı',on:{input:e=>edit(()=>{p.label=e.target.value},`pool:${key}:label`)}});
  const head=el('div',{class:'section-head'},
    el('div',{style:'flex:1;min-width:220px'},el('label',{class:'f',style:'margin:0'},el('span',{class:'lab'},'Havuz adı',el('small',{text:'Kod: '+key})),lab,msgsBox(`pool:${key}:label`))),
    el('div',{class:'sp'},btn([ic('plus'),'Fotoğraf ekle'],()=>openImport(key),'primary'),btn('Havuzu sil',()=>delPool(key),'danger')));
  const kids=[head,msgsBox('pool:'+key)];
  if(ui.picked.size){
    const others=Object.keys(pools).filter(k=>k!==key);
    const mk=(label,fn)=>el('select',{'aria-label':label,on:{change:e=>{const t=e.target.value;if(t)fn(t);e.target.value=''}}},el('option',{value:'',text:label}),others.map(k=>el('option',{value:k,text:pools[k].label||k})));
    kids.push(el('div',{class:'bulk'},el('b',{text:`${ui.picked.size} seçili`}),mk('Başka havuza taşı',t=>bulk('move',t)),mk('Başka havuza kopyala',t=>bulk('copy',t)),btn('Havuzdan çıkar',()=>bulk('del')),btn('Seçimi temizle',()=>{ui.picked.clear();redrawPool()})));
  }
  if(!items.length)kids.push(el('div',{class:'empty',text:'Bu havuzda henüz fotoğraf yok. Fotoğraf ekle ile başlayın.'}));
  else{const g=el('div',{class:'cgrid'},items.map((it,k)=>caseCard(p,it,k,kind)));
    sortable(g,{sel:'.ccard',axis:'x',onMove:(f,t)=>{const id=p.items[state.selection.caseIdx]?._id;edit(()=>moveArr(p.items,f,t));if(id)state.selection.caseIdx=p.items.findIndex(x=>x._id===id);redrawPool();pushPreview()}});
    kids.push(g,el('p',{class:'hint small',style:'margin-top:10px',text:'Sürükleyerek sıralayın. Shift veya Ctrl ile çoklu seçim yapın.'}))}
  main.replaceChildren(...kids);paintMsgs();
}
function bulk(op,target){
  const key=state.selection.poolKey,p=state.draft.pools[key],ids=ui.picked;const n=ids.size;const sel=p.items.filter(x=>ids.has(x._id));
  if(op==='del'||op==='move'){
    edit(d=>{if(op==='move'){const t=d.pools[target];t.items||=[];sel.forEach(x=>t.items.push({...structuredClone(x),_id:rid()}))}d.pools[key].items=p.items.filter(x=>!ids.has(x._id))});
    const mark=state.undo.at(-1);ui.picked.clear();state.selection.caseIdx=null;rerender();
    toast(op==='del'?`${n} vaka havuzdan çıkarıldı. Dosya diskte kalır.`:`${n} vaka taşındı`,{ms:10000,action:{label:'Geri al',fn:()=>{if(state.undo.at(-1)===mark)undo();else toast('Başka değişiklik yapıldı, Geri al düğmesini kullanın')}}});
  }else{
    edit(d=>{const t=d.pools[target];t.items||=[];sel.forEach(x=>t.items.push({...structuredClone(x),_id:rid()}))});ui.picked.clear();rerender();toast(`${n} vaka kopyalandı`);
  }
}
function delPool(key){
  const sl=poolSlides(key);
  if(sl.length){toast(`Önce ${sl.join(', ')}. slaytlardan bu havuzu kaldırın`,{err:true});return}
  edit(d=>{delete d.pools[key]});const mark=state.undo.at(-1);
  state.selection.poolKey=null;state.selection.caseIdx=null;location.hash='#/fotograflar';rerender();
  toast('Havuz silindi',{ms:10000,action:{label:'Geri al',fn:()=>{if(state.undo.at(-1)===mark)undo();else toast('Başka değişiklik yapıldı, Geri al düğmesini kullanın')}}});
}
function dockFoto(){
  const box=$('#dockPanel');const key=state.selection.poolKey,p=state.draft.pools[key];
  ui.fileSel=null;
  const top=el('div',{class:'dock-head'},el('b',{text:'Seçili vaka'}),el('span',{class:'sp'}),btn([ic('expand'),'Tam ekran'],()=>setFull(true),'small'));
  const it=p?.items?.[state.selection.caseIdx];
  if(!it){box.replaceChildren(top,el('div',{class:'hint',text:p?'TV görünümünü görmek için bir vakaya tıklayın.':''}),el('div',{class:'pv-note',text:'Önizleme ekranları etkilemez'}));return}
  const b=`pool:${key}:item:${it._id}`;const kids=[top];
  kids.push(fieldText({k:'m',label:'Durum / ay',limit:LIMITS.m,placeholder:'6. ay'},it,b,()=>paintChips(it)),
    fieldText({k:'v',label:'Açı',limit:LIMITS.v,placeholder:'Sağ profil'},it,b,()=>paintChips(it)));
  if(!it.b){
    const cur=it.lay==='v'?'v':it.lay==='h'?'h':null;
    if(poolKind(p)==='case'||it.lay)kids.push(el('div',{class:'f'},el('span',{class:'lab'},'Yerleşim'),el('div',{class:'seg'},[['h','Yan yana, sol önce'],['v','Alt alta, üst önce']].map(([v,t])=>btn(t,()=>{edit(()=>{it.lay=v});redrawPool();dockFoto()},(cur||'h')===v?'on':'')))));
  }else kids.push(btn([ic('swap'),'Önce ⇄ Sonra değiştir'],()=>{edit(()=>{[it.b,it.f]=[it.f,it.b]});redrawPool()}));
  const files=[it.b,it.f].filter(Boolean);
  kids.push(el('div',{class:'hint small'},files.map(f=>el('div',{},el('a',{href:'#/fotograflar/dosyalar',text:f,on:{click:()=>{ui.fileSearch=baseName(f)}}})))));
  kids.push(el('div',{class:'pv-note',text:'Önizleme ekranları etkilemez'}));
  box.replaceChildren(...kids);paintMsgs();
}
/* Fotoğraf ekle: yükle veya kütüphaneden seç, sonra nasıl ekleneceğini sor */
const stem=n=>baseName(n).replace(/\.[^.]+$/,'');
function pairFiles(list){
  const B=new Set(['once','önce','before','pre','b','1']),A=new Set(['sonra','after','post','a','2']);
  const groups=new Map(),rest=[];
  for(const f of list){
    const name=stem(f.name||f.path).toLocaleLowerCase('tr');const toks=name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);let side=null,idx=-1;
    for(let i=toks.length-1;i>=0;i--){if(B.has(toks[i])){side='b';idx=i;break}if(A.has(toks[i])){side='a';idx=i;break}}
    if(!side){rest.push(f);continue}
    const base=toks.filter((_,i)=>i!==idx).join('-');const g=groups.get(base)||{};
    if(g[side])rest.push(f);else{g[side]=f;groups.set(base,g)}
  }
  const pairs=[];
  for(const g of groups.values()){if(g.b&&g.a)pairs.push({b:g.b,f:g.a});else rest.push(g.b||g.a)}
  rest.sort((x,y)=>(x.name||x.path).localeCompare(y.name||y.path,'tr',{numeric:true}));
  for(let i=0;i+1<rest.length;i+=2)pairs.push({b:rest[i],f:rest[i+1]});
  return{pairs,left:rest.length%2?rest[rest.length-1]:null};
}
function openImport(key){
  const p=state.draft.pools[key],kind=poolKind(p);const files=[];
  const list=el('div');
  const next=btn('Devam',()=>step2(),'primary',{disabled:true});
  const paint=()=>{next.disabled=!files.length||state.uploading>0;next.textContent=files.length?`Devam (${files.length} dosya)`:'Devam'};
  const addFile=(path,name)=>{if(files.some(f=>f.path===path))return;files.push({path,name:name||baseName(path)});paint()};
  const take=fl=>{[...fl].forEach(f=>upload(f,{box:list,onDone:pth=>addFile(pth,f.name)}));paint()};
  const inp=el('input',{type:'file',hidden:true,multiple:true,accept:kind==='gallery'?ACCEPT.imagevideo:ACCEPT.image,on:{change:e=>{const fl=[...e.target.files];e.target.value='';take(fl)}}});
  const drop=el('div',{class:'drop'},'Fotoğrafları buraya bırakın',inp,el('div',{class:'rowline'},btn([ic('upload'),'Bilgisayardan seç'],()=>inp.click(),'primary'),btn('Kütüphaneden seç',async()=>{const r=await pickFile({kind:kind==='gallery'?'imagevideo':'image',multi:true});(r||[]).forEach(x=>addFile(x));pkTick()})));
  const pkTick=()=>{picked.textContent=files.length?`${files.length} dosya hazır`:''};
  const picked=el('div',{class:'hint',style:'margin-top:8px'});
  ['dragover','dragenter'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('drag')}));
  drop.addEventListener('dragleave',()=>drop.classList.remove('drag'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('drag');take(e.dataTransfer.files)});
  const body=el('div',{},drop,list,picked);
  const foot=el('div',{style:'display:contents'},btn('Vazgeç',()=>d.close()),next);
  const tick=setInterval(()=>{paint();pkTick()},300);
  const d=dialog({title:`Fotoğraf ekle: ${p.label||key}`,cls:'mid',body,foot:[foot],onClose:()=>clearInterval(tick)});

  async function step2(){
    clearInterval(tick);
    await Promise.all(files.map(f=>measure(f.path).then(x=>{f.dim=x||state.dims.get(f.path)})));
    let mode='comp',all={m:'',v:''};
    const lays=new Map(files.map(f=>{const r=f.dim?f.dim.w/f.dim.h:1;return[f,r>=1.3?'h':r<=.77?'v':null]}));
    let {pairs,left}=pairFiles(files);
    const sub=el('div'),foot2=el('div',{style:'display:contents'});
    const add=btn('Havuza ekle',()=>doImport(),'primary');
    const mPair=()=>({m:all.m.trim(),v:all.v.trim()});
    const thumb=(f,on)=>el('div',{class:'imp-th',draggable:!!on,on:on||{}},mediaThumb(f.path,f.name));
    const paint2=()=>{
      const kids=[];let can=true,count=0;
      if(kind==='gallery'){count=files.length;kids.push(el('div',{class:'cgrid',style:'grid-template-columns:repeat(auto-fill,minmax(96px,1fr))'},files.map(f=>thumb(f))))}
      else{
        kids.push(el('div',{class:'f'},el('div',{class:'seg'},[['comp','Her fotoğraf önce+sonra içeriyor (birleşik)'],['pair','Önce ve sonra ayrı fotoğraflar (çift)']].map(([v,t])=>btn(t,()=>{mode=v;paint2()},mode===v?'on':'')))));
        if(mode==='comp'){count=files.length;files.forEach(f=>{const l=lays.get(f);if(!l)can=false;
          kids.push(el('div',{class:'imp-row'},thumb(f),el('div',{class:'nm',text:f.name}),!l&&el('span',{class:'badge warn',text:'Karar ver'}),
            el('div',{class:'seg'},[['h','Yan yana'],['v','Alt alta']].map(([v,t])=>btn(t,()=>{lays.set(f,v);paint2()},l===v?'on':'')))))})}
        else{
          count=pairs.length;
          let dragRef=null;const dragOn=(pi,side)=>({dragstart:e=>{dragRef={pi,side};e.dataTransfer.setData('text/plain','')},dragover:e=>e.preventDefault(),drop:e=>{e.preventDefault();if(!dragRef)return;const a=pairs[dragRef.pi],b=pairs[pi];[a[dragRef.side],b[side]]=[b[side],a[dragRef.side]];dragRef=null;paint2()}});
          pairs.forEach((q,i)=>kids.push(el('div',{class:'imp-row'},el('span',{class:'imp-lab',text:'ÖNCE'}),thumb(q.b,dragOn(i,'b')),btn(ic('swap'),()=>{[q.b,q.f]=[q.f,q.b];paint2()},'small icon',{'aria-label':'Önce ve sonrayı değiştir',title:'Değiştir'}),thumb(q.f,dragOn(i,'f')),el('span',{class:'imp-lab',text:'SONRA'}),el('div',{class:'nm',text:`${q.b.name} / ${q.f.name}`}))));
          if(left){can=false;kids.push(el('div',{class:'imp-row left'},thumb(left),el('div',{class:'nm',text:`${left.name}: eşi yok`}),btn('Listeden çıkar',()=>{files.splice(files.indexOf(left),1);left=null;paint2()},'small')))}
          if(!pairs.length)can=false;
        }
      }
      const mi=el('input',{type:'text',value:all.m,placeholder:'6. ay',on:{input:e=>{all.m=e.target.value}}}),vi=el('input',{type:'text',value:all.v,placeholder:'Sağ profil',on:{input:e=>{all.v=e.target.value}}});
      if(kind==='case')kids.push(el('div',{class:'card',style:'margin-top:12px;box-shadow:none'},el('div',{class:'card-title',text:'Hepsine yaz'}),el('div',{style:'display:grid;grid-template-columns:1fr 1fr;gap:10px'},el('label',{class:'f',style:'margin:0'},el('span',{class:'lab'},'Durum / ay'),mi),el('label',{class:'f',style:'margin:0'},el('span',{class:'lab'},'Açı'),vi))));
      sub.replaceChildren(...kids);
      const unit=kind==='gallery'?'foto':'vaka';add.textContent=`Havuza ekle (${count} ${unit})`;add.disabled=!can||!count;
    };
    function doImport(){
      const{m,v}=mPair();const extra=o=>{if(m)o.m=m;if(v)o.v=v;o._id=rid();return o};
      const list=kind==='gallery'?files.map(f=>({f:f.path,_id:rid()})):mode==='comp'?files.map(f=>extra({f:f.path,lay:lays.get(f)})):pairs.map(q=>extra({b:q.b.path,f:q.f.path}));
      edit(dd=>{const t=dd.pools[key];t.items||=[];t.items.push(...list)});d.close();state.selection.caseIdx=null;rerender();toast(`${list.length} ${kind==='gallery'?'foto':'vaka'} havuza eklendi`);
    }
    paint2();
    $('.dlg-body',d).replaceChildren(el('div',{class:'addgroup',text:'Bunlar nasıl eklensin?'}),sub);
    $('.dlg-foot',d).replaceChildren(btn('Vazgeç',()=>d.close()),add);
  }
}
/* Tüm dosyalar: sayfa ve "Fotoğraf seç" diyaloğu aynı bileşen */
const FB_TABS=[['media','Yüklenenler',['media']],['demo','Örnekler',['demo']],['img','Logolar',['img']]];
function fileBrowser({kind,multi,onPick,onSelect,current,search}){
  const st={tab:'media',q:search||'',type:kind==='image'?'image':kind==='video'?'video':kind==='audio'?'audio':kind==='imagevideo'?'imagevideo':'all',use:'all',sel:new Set()};
  if(current){const m=state.media.get(current);const t=m&&FB_TABS.find(x=>x[2].includes(m.folder));if(t)st.tab=t[0];st.sel.add(current)}
  const tabs=el('div',{class:'fb-tabs'}),grid=el('div',{class:'fgrid'});
  const q=el('input',{type:'search',placeholder:'Dosya adıyla ara',value:st.q,'aria-label':'Dosya adıyla ara',on:{input:debounce(e=>{st.q=e.target.value;draw()},150)}});
  const tSel=!kind&&el('select',{'aria-label':'Tür',on:{change:e=>{st.type=e.target.value;draw()}}},[['all','Tür: Tümü'],['image','Foto'],['video','Video'],['audio','Ses']].map(([v,t])=>el('option',{value:v,text:t})));
  const uSel=el('select',{'aria-label':'Kullanım',on:{change:e=>{st.use=e.target.value;draw()}}},[['all','Kullanım: Tümü'],['used','Kullanılan'],['free','Kullanılmayan'],['lost','Kayıp']].map(([v,t])=>el('option',{value:v,text:t})));
  const fits=x=>st.type==='all'||x.kind===st.type||(st.type==='imagevideo'&&(x.kind==='image'||x.kind==='video'));
  function tile(x,uses){
    const on=st.sel.has(x.path),lost=x.lost;
    const box=el('div',{class:'tm'});
    if(lost)box.append(ic('warn'));
    else if(x.kind==='image')box.append(el('img',{src:'/'+x.path,alt:'',loading:'lazy',decoding:'async',on:{load:e=>{state.dims.set(x.path,{w:e.target.naturalWidth,h:e.target.naturalHeight});const d=$('.dimtxt',e.target.closest('.tile'));if(d)d.textContent=`${e.target.naturalWidth}×${e.target.naturalHeight}`}}}));
    else if(x.kind==='video')box.append(el('video',{src:'/'+x.path,muted:true,preload:'metadata'}),el('span',{class:'ov'},ic('play')));
    else box.append(ic('music'));
    const auto=uses?.length&&uses.every(u=>u.auto);
    return el('button',{type:'button',class:'tile'+(on?' on':''),title:x.path,on:{click:()=>{
        if(multi){on?st.sel.delete(x.path):st.sel.add(x.path)}else{st.sel.clear();st.sel.add(x.path)}
        draw();onSelect?.(x,[...st.sel])},dblclick:()=>{if(onPick&&!lost){st.sel.add(x.path);onPick([...st.sel])}}}},box,
      el('div',{class:'nm',text:baseName(x.path)}),
      el('div',{class:'sz tnum'},lost?'':fmtBytes(x.size),' ',el('span',{class:'dimtxt',text:state.dims.get(x.path)?`${state.dims.get(x.path).w}×${state.dims.get(x.path).h}`:''})),
      el('div',{class:'badges'},x.isNew&&el('span',{class:'badge new',text:'Yeni'}),lost&&el('span',{class:'badge err',text:'Kayıp'}),
        uses?.length?el('span',{class:'badge mute',text:auto?'otomatik':`${uses.length} yerde`}):!lost&&el('span',{class:'badge warn',text:'Kullanılmıyor'})));
  }
  function draw(){
    const U=usage(state.draft);const lostMode=st.use==='lost';
    const folders=FB_TABS.find(t=>t[0]===st.tab)[2];
    tabs.replaceChildren(...FB_TABS.map(([k,t])=>btn(t,()=>{st.tab=k;draw()},(!lostMode&&st.tab===k)?'on':'')));
    let list;
    if(lostMode)list=[...U.keys()].filter(p=>!state.media.has(p)&&!/^https?:/.test(p)).map(p=>({path:p,lost:true,kind:isVid(p)?'video':isAud(p)?'audio':'image'}));
    else list=[...state.media.values()].filter(x=>folders.includes(x.folder));
    const needle=st.q.trim().toLocaleLowerCase('tr');
    list=list.filter(fits).filter(x=>!needle||x.path.toLocaleLowerCase('tr').includes(needle));
    if(st.use==='used')list=list.filter(x=>U.has(x.path));if(st.use==='free')list=list.filter(x=>!U.has(x.path));
    if(!list.length){grid.replaceChildren(el('div',{class:'empty',style:'grid-column:1/-1',text:'Bu filtreye uyan dosya yok.'}));return}
    grid.replaceChildren(...list.map(x=>tile(x,U.get(x.path))));
  }
  draw();
  return{root:el('div',{class:'fb'},tabs,el('div',{class:'fb-filters'},ic('search'),q,tSel,uSel),grid),sel:st.sel,draw};
}
function fileDetail(box,x){
  const U=usage(state.draft).get(x.path)||[];const p=x.path;
  const m=x.kind==='image'?el('img',{src:'/'+p,alt:baseName(p)}):x.kind==='video'?el('video',{src:'/'+p,controls:true,muted:true,preload:'metadata'}):x.kind==='audio'?el('audio',{src:'/'+p,controls:true,preload:'none',style:'width:100%'}):null;
  const d=state.dims.get(p);
  box.replaceChildren(el('div',{class:'dock-head'},el('b',{text:'Dosya'})),el('div',{class:'fd-big'},m),
    el('div',{class:'fd-path'},p),el('div',{},btn([ic('copy'),'Yolu kopyala'],async()=>{try{await navigator.clipboard.writeText(p);toast('Kopyalandı')}catch(e){toast('Kopyalanamadı',{err:true})}},'small')),
    el('dl',{class:'kv'},el('dt',{text:'Boyut'}),el('dd',{class:'tnum',text:fmtBytes(x.size)+(d?` · ${d.w}×${d.h}`:'')}),el('dt',{text:'Tarih'}),el('dd',{text:x.mtime?fmtDay(x.mtime):''})),
    el('div',{class:'drawer-h',text:'Kullanıldığı yerler'}),
    U.length?el('ul',{class:'fd-use'},U.map(u=>el('li',{},el('a',{href:u.hash,text:u.label+(u.auto?' (otomatik)':'')})))):el('div',{class:'hint',text:'Hiçbir yerde kullanılmıyor.'}));
}
function drawFiles(main){
  const fb=fileBrowser({search:ui.fileSearch||'',onSelect:x=>fileDetail($('#dockPanel'),x)});ui.fileSearch='';
  main.replaceChildren(el('div',{class:'section-head'},el('h2',{class:'section-title',text:'Tüm dosyalar'}),el('span',{class:'hint',text:`${state.media.size} dosya. Silme ve yeniden adlandırma bu panelde yoktur.`})),fb.root);
  $('#dockPanel').replaceChildren(el('div',{class:'hint',text:'Ayrıntı için bir dosya seçin.'}));
}
function pickFile({kind,multi,current}){return new Promise(ok=>{
  let res=null;const detail=el('aside',{},el('div',{class:'hint',text:'Bir dosya seçin.'}));
  const take=()=>{const s=[...fb.sel];if(!s.length)return;res=s;d.close()};
  const go=btn('Seç',take,'primary',{disabled:!current});
  const fb=fileBrowser({kind,multi,current,onPick:s=>{res=s;d.close()},onSelect:(x,s)=>{go.disabled=!s.length;go.textContent=multi&&s.length?`Seç (${s.length})`:'Seç';fileDetail(detail,x)}});
  const d=dialog({title:kind==='video'?'Video seç':kind==='audio'?'Ses seç':'Fotoğraf seç',cls:'wide',body:el('div',{class:'pick-split'},fb.root,detail),foot:[btn('Vazgeç',()=>d.close()),go],onClose:()=>ok(res)});
})}

/* ===== route:altyazi ===== */
const liveLeft=u=>{if(!u)return 'Süresiz';const m=Math.max(0,Math.round((u-Date.now())/60000)),d=Math.floor(m/1440),h=Math.floor(m%1440/60),n=m%60;return (d?`${d} gün `:'')+(h?`${h} saat `:'')+(d?'':`${n} dk `)+'kaldı'};
const tkList=()=>{const s=state.draft.settings;if(!Array.isArray(s.ticker))s.ticker=[];return s.ticker};
const tickerRead=()=>Array.isArray(state.draft.settings.ticker)?state.draft.settings.ticker:[];
function refreshPreviewLive(){pvPost({type:'refresh'})}
function renderAltyazi(){
  const page=el('div',{class:'page'},el('div',{class:'section-head'},el('h2',{class:'section-title',text:'Alt yazı ve haber'})),
    el('div',{id:'cTicker'}),el('div',{id:'cLive'}),el('div',{id:'cNews'}));
  $('#route').replaceChildren(page);
  drawTickerCard();drawLiveCard();drawNewsCard();dockAltyazi();
  routeTimer(()=>{loadLiveData().then(()=>{if(ui.route==='altyazi'&&!document.activeElement?.closest?.('#cLive form'))drawLiveList()}).catch(()=>{})},30000);
  Promise.all([loadHealth(),loadNewsData().catch(()=>{})]).then(()=>{if(ui.route==='altyazi')drawNewsCard()});
  loadLiveData().then(()=>{if(ui.route==='altyazi')drawLiveList()}).catch(()=>{});
}
function drawTickerCard(){
  const box=$('#cTicker');if(!box)return;
  const list=tickerRead();
  const rows=el('div',{},list.map((x,i)=>{
    const b='ticker:'+i,isHava=x.text==='{hava}';
    return el('div',{class:'trow'},el('span',{class:'grip',title:'Sürükleyin'},ic('grip')),
      fieldText({k:'label',label:'Etiket',limit:LIMITS.tkLabel},x,b),
      isHava?el('div',{class:'f'},el('span',{class:'lab'},'Yazı'),el('span',{class:'chip-hava'},'Canlı hava durumu')):fieldText({k:'text',label:'Yazı',limit:LIMITS.tkText},x,b),
      el('div',{style:'padding-top:26px'},btn(ic('trash'),()=>edit(()=>{tkList().splice(i,1)},null,{structure:true}),'icon danger',{'aria-label':'Sil',title:'Sil'})));
  }));
  sortable(rows,{sel:'.trow',handle:'.grip',onMove:(f,t)=>edit(()=>moveArr(tkList(),f,t),null,{structure:true})});
  const empty=!list.some(x=>x.text);
  box.replaceChildren(el('section',{class:'card'},el('h3',{text:'Sabit yazılar'}),
    el('p',{class:'hint',style:'margin-bottom:8px',text:'{hava} yazınca o anki hava durumu görünür. Cümle içinde de kullanılabilir.'}),
    rows,empty&&el('p',{class:'hint',style:'margin-top:8px',text:'Şerit boşsa klinik adı ve konum görünür'}),
    el('div',{class:'rowline',style:'margin-top:10px'},
      btn([ic('plus'),'Yazı ekle'],()=>{edit(()=>tkList().push({label:'',text:''}),null,{structure:true})}),
      btn([ic('plus'),'Canlı hava durumu ekle'],()=>{edit(()=>tkList().push({label:'Hava',text:'{hava}'}),null,{structure:true})}))));
  paintMsgs();
}
function drawLiveList(){
  const box=$('#liveList');if(!box)return;const items=state.live||[];
  box.replaceChildren(...(items.length?items.map(x=>el('div',{class:'live-row'},
    el('div',{},el('div',{class:'t'},x.label&&el('b',{text:x.label}),x.text),el('div',{class:'m tnum',text:[x.src,liveLeft(x.until)].filter(Boolean).join(' · ')})),
    btn('Kaldır',()=>liveDel(x.id),'small danger'))):[el('div',{class:'hint',text:'Şu an geçici duyuru yok.'})]));
  $('#liveAll').hidden=items.length<2;
}
async function liveDel(id){
  try{await apiJSON('/api/live?id='+encodeURIComponent(id),'DELETE');await loadLiveData();drawLiveList();refreshPreviewLive();toast('Duyuru kaldırıldı')}catch(e){toast(e.message,{err:true})}
}
function drawLiveCard(){
  const box=$('#cLive');if(!box)return;
  const f={label:'',text:'',src:'',ttl:1440,custom:false};
  const durs=[['1 saat',60],['1 gün',1440],['1 hafta',10080],['30 gün',43200]];
  const seg=el('div',{class:'seg'}),cust=el('input',{type:'number',min:1,max:43200,placeholder:'Dakika',style:'width:110px','aria-label':'Özel süre, dakika',hidden:true,on:{input:e=>{f.ttl=Math.round(+e.target.value)||0}}});
  const paintSeg=()=>seg.replaceChildren(...durs.map(([t,v])=>btn(t,()=>{f.ttl=v;f.custom=false;cust.hidden=true;paintSeg()},!f.custom&&f.ttl===v?'on':'')),btn('Özel dakika',()=>{f.custom=true;cust.hidden=false;cust.focus();paintSeg()},f.custom?'on':''));paintSeg();
  const msgs=el('div',{class:'msgs'});
  const cnt=el('span',{class:'cnt'});
  const lab=el('input',{type:'text',maxLength:24,'aria-label':'Etiket'}),txt=el('input',{type:'text',maxLength:160,'aria-label':'Yazı',on:{input:e=>{cnt.textContent=`${[...e.target.value].length} / 160`;check()}}}),src=el('input',{type:'text',maxLength:40,'aria-label':'Kaynak'});
  cnt.textContent='0 / 160';
  const send=btn('Hemen ekrana gönder',null,'primary',{type:'submit'});
  const probs=()=>[...textProblems(lab.value),...textProblems(txt.value),...textProblems(src.value)];
  function check(){const p=probs();msgs.replaceChildren(...p.map(msgEl));send.disabled=p.some(x=>x.level==='error')}
  lab.addEventListener('input',check);src.addEventListener('input',check);
  async function sendLive(){
    const text=txt.value.trim();if(!text){txt.focus();return}if(probs().some(x=>x.level==='error'))return;
    if(!(f.ttl>=1&&f.ttl<=43200)){toast('Süre 1 ile 43200 dakika arasında olmalı',{err:true});return}
    send.disabled=true;
    try{await apiJSON('/api/live','POST',{label:lab.value.trim(),text,src:src.value.trim(),ttl:f.ttl});lab.value=txt.value=src.value='';cnt.textContent='0 / 160';await loadLiveData();drawLiveList();refreshPreviewLive();toast('Duyuru ekrana gönderildi')}
    catch(e){toast(e.message,{err:true})}send.disabled=false;
  }
  box.replaceChildren(el('section',{class:'card side'},el('h3',{text:'Geçici duyurular'}),
    el('p',{class:'hint',style:'margin-bottom:8px',text:'Bu bölüm taslağa girmez, hemen ekrana gider.'}),
    el('div',{id:'liveList'}),
    el('form',{style:'margin-top:12px',on:{submit:e=>{e.preventDefault();sendLive()}}},
      el('div',{class:'dgrid'},el('label',{class:'f'},el('span',{class:'lab'},'Etiket'),lab),el('label',{class:'f'},el('span',{class:'lab'},'Kaynak'),src)),
      el('label',{class:'f'},el('span',{class:'lab'},'Yazı',cnt),txt),msgs,
      el('div',{class:'f'},el('span',{class:'lab'},'Süre'),el('div',{class:'rowline'},seg,cust)),
      el('div',{class:'rowline'},send,el('span',{style:'margin-left:auto'},btn('Tümünü kaldır',async()=>{
        if(!await confirmDlg('Tüm duyurular kaldırılsın mı?','Bu işlem hemen ekrana yansır, geri alınamaz.','Tümünü kaldır','danger'))return;
        try{await apiJSON('/api/live','DELETE');await loadLiveData();drawLiveList();refreshPreviewLive();toast('Tüm duyurular kaldırıldı')}catch(e){toast(e.message,{err:true})}},'danger',{id:'liveAll',hidden:true}))))));
  drawLiveList();
}
function drawNewsCard(){
  const box=$('#cNews');if(!box)return;const n=state.news,h=state.health,items=n?.items||[],s=state.draft.settings;
  box.replaceChildren(el('section',{class:'card'},el('h3',{text:'Haberler'}),
    el('div',{class:'f'},fieldSwitch('Haber başlıklarını alt şeritte de göster',!!s.newsInTicker,v=>edit(()=>{s.newsInTicker=v}))),
    el('div',{class:'hint tnum',style:'margin-bottom:6px',text:n?.updated?`Son güncelleme ${ago(n.updated)} · ${items.length} haber`:'Haber bilgisi alınamadı'}),
    (h?.errors||[]).map(e=>el('div',{class:'msg warn'},ic('warn'),el('span',{text:String(e)}))),
    el('p',{class:'hint small',style:'margin:6px 0',text:'Siyaset, suç ve benzeri konular otomatik süzülür.'}),
    feedEditor(),
    el('div',{},items.map(x=>el('div',{class:'news-row'},el('div',{},el('span',{class:'chip'+(x.cat==='Sağlık turizmi'?' t':''),text:x.cat||'Haber',style:'margin-right:6px'}),x.t),el('div',{class:'m',text:[x.src,x.at?ago(x.at):''].filter(Boolean).join(' · ')}))))));
}
function dockAltyazi(){
  const p=$('#dockPanel');p.replaceChildren(el('div',{class:'dock-head'},el('b',{text:'Ekranda sıra'}),el('span',{class:'sp'}),btn([ic('expand'),'Tam ekran'],()=>setFull(true),'small')),el('ol',{id:'orderList',class:'order-list'}),el('div',{id:'orderSum',class:'hint tnum'}),el('div',{class:'pv-note',text:'Önizleme ekranları etkilemez'}));
  paintOrder();
}
function paintOrder(){
  const l=$('#orderList');if(!l)return;const t=state.ticker||[];
  l.replaceChildren(...t.map(x=>el('li',{},x.b&&el('b',{text:x.b}),String(x.t||''),x.s&&el('span',{class:'hint small',text:' · '+x.s}))));
  const s=$('#orderSum');if(s)s.textContent=t.length?`Bir tur: ${t.length} × 9 sn = ${fmtDur(t.length*9)}`:'';
}

/* ===== route:muzik ===== */
const mus=()=>{const s=state.draft.settings;if(!s.music||typeof s.music!=='object')s.music={};if(!Array.isArray(s.music.tracks))s.music.tracks=[];return s.music};
const musRead=()=>state.draft.settings.music||{};
const tracksRead=()=>Array.isArray(musRead().tracks)?musRead().tracks:[];
/* ===== route:gorunum ===== */
/* renk takımları player/themes/<id>/theme.js ile aynı olmalı; test bunu denetler */
const LOOKS=[
  {id:'renk',name:'Renk alanları',desc:'Büyük düz renk blokları, dev yazı. Fotoğraf az ya da zayıfsa en iyi seçim.',sets:[['mercan','Mercan',['#ff6a3d','#ffd64f','#a8d3f5']],['deniz','Deniz',['#2b62f0','#b9f0d3','#ffc7a8']],['adacayi','Adaçayı',['#1f6b52','#f2c14e','#c4dcc6']],['kiraz','Kiraz',['#d92c55','#ffb8c6','#ffe08a']]]},
  {id:'kare',name:'Tam kare',desc:'Fotoğraf ekranı kaplar, yazı üstünde sakin durur. İyi mekân fotoğrafı ister.',sets:[['kahve','Kahve',['#17130f','#3d3029','#f0c08c']],['gece','Gece',['#0e1420','#25324d','#a9c1ff']],['orman','Orman',['#0c1713','#1f3d32','#b5e3c4']],['bordo','Bordo',['#1f0c13','#4b1d2d','#ffb7ab']]]},
  {id:'galeri',name:'Açık galeri',desc:'Beyaz zemin, siyah büyük yazı, dergi düzeni. Aydınlık salonda en rahat okunan.',sets:[['zumrut','Zümrüt',['#ffffff','#0f4a3a','#cfe0ea']],['kobalt','Kobalt',['#ffffff','#1f3fbf','#dfe5f7']],['visne','Vişne',['#ffffff','#8f1d3c','#f5dde0']],['hardal','Hardal',['#ffffff','#e9b826','#f3ecd6']]]}];
/* kuruluma özel ek temalar (aynı biçimde): window.EK_LOOKS */
if(Array.isArray(window.EK_LOOKS))LOOKS.push(...window.EK_LOOKS);
const lookName=id=>(LOOKS.find(x=>x.id===id)||LOOKS[0]).name;
const lookId=()=>LOOKS.some(x=>x.id===state.draft.settings.look)?state.draft.settings.look:'renk';
/* küçük önizlemeler: aynı slayt bütün temalarda yan yana */
function drawThumb(f){const s=curSlide()||state.draft.slides[0];if(s)try{f.contentWindow?.postMessage({type:'render',content:{...state.draft,slides:[s]},at:0,lang:'tr'},location.origin)}catch(e){}}
addEventListener('message',e=>{if(e.origin!==location.origin||e.data?.type!=='ready')return;const f=$$('.look iframe').find(x=>x.contentWindow===e.source);if(f)drawThumb(f)});
const drawThumbs=debounce(()=>$$('.look iframe').forEach(drawThumb),200);
function renderGorunum(){
  const S=()=>state.draft.settings;
  const cards=LOOKS.map(L=>{
    const pick=()=>{if(L.id===lookId())return;edit(()=>{S().look=L.id;S().lookAt=Date.now()});paint()};
    return el('div',{class:'look','data-look':L.id,role:'radio',tabindex:0,on:{click:pick,keydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick()}}}},
      el('div',{class:'look-pv'},el('iframe',{src:'/?preview&thumb&look='+L.id,title:L.name,tabindex:-1,'aria-hidden':'true'})),
      el('div',{class:'look-t'},el('b',{text:L.name}),el('span',{class:'look-on'},ic('check'),'Seçili')),el('p',{class:'hint',text:L.desc}))});
  const colors=el('section',{class:'card'});
  const paint=()=>{
    const id=lookId(),L=LOOKS.find(x=>x.id===id),own=S().color||'',cur=S().palette?.[id]||L.sets[0][0];
    $$('.look').forEach(c=>{const on=c.dataset.look===id;c.classList.toggle('on',on);c.setAttribute('aria-checked',on)});
    const inp=el('input',{type:'color',value:own||L.sets.find(x=>x[0]===cur)?.[2][1]||'#1f6b52','aria-label':'Marka rengi',on:{input:e=>{edit(()=>{S().color=e.target.value},'color');drawThumbs();mine.classList.add('on');$$('.set[data-set]',colors).forEach(x=>x.classList.remove('on'))},change:()=>paint()}});
    const mine=el('label',{class:'set own'+(own?' on':'')},inp,el('span',{text:'Kendi rengim'}));
    colors.replaceChildren(el('h3',{text:`Renkler: ${L.name}`}),
      el('div',{class:'sets'},L.sets.map(([k,n,c])=>el('button',{type:'button',class:'set'+(!own&&k===cur?' on':''),'data-set':k,on:{click:()=>{edit(()=>{const s=S();if(!s.palette||typeof s.palette!=='object')s.palette={};s.palette[id]=k;delete s.color});paint();drawThumbs()}}},
        el('span',{class:'sw3'},c.map(x=>el('i',{style:'background:'+x}))),el('span',{text:n}))),mine),
      el('p',{class:'hint',style:'margin-top:12px',text:'Kendi renginizi seçerseniz bütün temalarda geçerli olur. Yazı rengi zemine göre okunacak şekilde kendiliğinden ayarlanır.'}));
  };
  $('#route').replaceChildren(el('div',{class:'page wide'},
    el('div',{class:'section-head'},el('h2',{class:'section-title',text:'Görünüm'}),el('div',{class:'sp',id:'lookStep'})),
    el('div',{class:'looks',role:'radiogroup','aria-label':'Tema'},cards),colors,
    el('section',{class:'card'},el('h3',{text:'Kumandadan değiştirme'}),
      el('p',{class:'hint',text:"TV'de yukarı ya da aşağı tuşu tema ve dil menüsünü açar. Oradan seçilen tema yalnız o ekranda kalır. Buradan yeni bir tema gönderdiğinizde bütün ekranlar ona geçer."}),
      el('div',{class:'rowline',style:'margin-top:12px'},btn('Bütün ekranları bu temaya al',()=>{edit(()=>{S().lookAt=Date.now()});toast('Ekrana gönder dediğinizde bütün ekranlar bu temaya geçer')},'small')))));
  $('#dockPanel').replaceChildren();paint();lookStep();
}
const slidePos=()=>Math.max(0,state.draft.slides.findIndex(s=>s._id===state.selection.slideId));
function slideStepper(after){
  const n=state.draft.slides.length,k=slidePos();if(!n)return null;
  const step=d=>{setSelection(state.draft.slides[(k+d+n)%n]._id);after();pushPreview()};
  return el('div',{class:'stepper'},el('span',{class:'hint',text:typeName(state.draft.slides[k])}),btn(ic('left'),()=>step(-1),'small icon',{'aria-label':'Önceki slayt'}),el('span',{class:'tnum',text:`${k+1} / ${n}`}),btn(ic('right'),()=>step(1),'small icon',{'aria-label':'Sonraki slayt'}));
}
function lookStep(){$('#lookStep')?.replaceChildren(slideStepper(()=>{lookStep();$$('.look iframe').forEach(drawThumb)})||'',btn([ic('expand'),'Tam ekran'],()=>setFull(true),'small'))}
function dockLook(){
  $('#dockPanel').replaceChildren(el('div',{class:'dock-head'},slideStepper(dockLook),el('span',{class:'sp'}),btn([ic('expand'),'Tam ekran'],()=>setFull(true),'small')),el('div',{class:'pv-note',text:'Önizleme ekranları etkilemez'}));
}

/* ===== route:marka ===== */
const brandOf=()=>{const s=state.draft.settings;if(!s.brand||typeof s.brand!=='object')s.brand={};return s.brand};
function renderMarka(){
  const b=brandOf();
  const logo=(k,label)=>photoField({label,path:'brand:'+k,get:()=>b[k],set:p=>edit(()=>{b[k]=p}),clear:()=>edit(()=>{delete b[k]})});
  const hits=el('div',{class:'rowline',style:'margin-top:8px;flex-wrap:wrap'}),wxTxt=el('div',{class:'hint small',text:b.lat!=null&&b.lat!==''?`Konum: ${b.lat}, ${b.lon} · ${b.tz||'Europe/Istanbul'}`:'Konum seçilmedi, hava durumu görünmez'});
  const q=el('input',{type:'search',placeholder:'Şehir veya semt adı','aria-label':'Şehir ara'});
  const find=async()=>{
    const name=q.value.trim();if(!name)return;hits.replaceChildren('Aranıyor…');
    try{const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=5&language=tr&name='+encodeURIComponent(name));const d=await r.json();
      hits.replaceChildren(...((d.results||[]).map(x=>btn([x.name,x.admin1,x.country].filter(Boolean).join(', '),()=>{edit(()=>{b.lat=x.latitude;b.lon=x.longitude;if(x.timezone)b.tz=x.timezone;if(!b.city)b.city=x.name});renderMarka()},'small'))));
      if(!hits.children.length)hits.replaceChildren('Sonuç yok');
    }catch(e){hits.replaceChildren('Arama yapılamadı')}};
  q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();find()}});
  $('#route').replaceChildren(el('div',{class:'page'},el('div',{class:'section-head'},el('h2',{class:'section-title',text:'Marka'})),
    el('section',{class:'card'},el('h3',{text:'İşletme'}),
      fieldText({k:'name',label:'İşletme adı',limit:40},b,'brand'),fieldText({k:'city',label:'Konum yazısı (ör. Kadıköy, İstanbul)',limit:40},b,'brand')),
    el('section',{class:'card'},el('h3',{text:'Logolar'}),
      el('p',{class:'hint',style:'margin-bottom:12px',text:'Şeffaf zeminli PNG kullanın. Tek renkli logo her temada zemine göre kendiliğinden siyah ya da beyaz olur, renkli logo kendi renginde kalır.'}),
      logo('logo','Ana logo'),logo('logo2','İkinci logo (isteğe bağlı)')),
    el('section',{class:'card'},el('h3',{text:'Açılış fotoğrafı'}),logo('bg','Kendi fotoğrafı seçilmemiş açılış slaytında görünür')),
    el('section',{class:'card'},el('h3',{text:'Hava durumu konumu'}),
      el('div',{class:'rowline'},el('div',{class:'grow',style:'max-width:360px'},q),btn('Ara',find)),hits,wxTxt)));
  dockLook();
}
function feedEditor(){
  const s=state.draft.settings;const feeds=()=>{if(!s.news||typeof s.news!=='object')s.news={};if(!Array.isArray(s.news.feeds))s.news.feeds=[];return s.news.feeds};
  const list=s.news?.feeds||[];
  return el('div',{style:'margin:10px 0'},el('b',{text:'Haber kaynakları (RSS)'}),
    el('p',{class:'hint small',text:'Liste boşsa varsayılan kaynaklar kullanılır. Kaydedince haberler hemen yenilenir.'}),
    list.map((f,i)=>el('div',{class:'rowline',style:'margin:6px 0'},
      el('input',{type:'text',value:f.src||'',placeholder:'Kaynak adı','aria-label':'Kaynak adı',style:'width:170px',on:{input:e=>edit(()=>{f.src=e.target.value},'feed:'+i+':s')}}),
      el('input',{type:'url',value:f.url||'',placeholder:'https://…/rss.xml','aria-label':'RSS adresi',style:'flex:1',on:{input:e=>edit(()=>{f.url=e.target.value.trim()},'feed:'+i+':u')}}),
      btn(ic('trash'),()=>{edit(()=>feeds().splice(i,1));drawNewsCard()},'icon danger',{'aria-label':'Sil',title:'Sil'}))),
    btn([ic('plus'),'Kaynak ekle'],()=>{edit(()=>feeds().push({src:'',url:''}));drawNewsCard()},'small'));
}
function renderMuzik(){
  const m=musRead();const vol=m.volume??60;
  const val=el('span',{class:'tnum',style:'min-width:44px;text-align:right',text:'%'+vol});
  const file=el('input',{type:'file',hidden:true,multiple:true,accept:ACCEPT.audio,on:{change:e=>{const fl=[...e.target.files];e.target.value='';fl.forEach(f=>upload(f,{box:$('#muUp'),onDone:p=>{edit(()=>mus().tracks.push({url:p,title:f.name.replace(/\.[^.]+$/,'')}));drawTracks()}}))}}});
  const url=el('input',{type:'text',placeholder:'YouTube, mp3 veya radyo linki','aria-label':'Yeni parça linki',on:{keydown:e=>{if(e.key==='Enter'){e.preventDefault();addUrl()}}}});
  const addUrl=()=>{const u=url.value.trim();if(!u)return;edit(()=>mus().tracks.push({url:u,title:''}));url.value='';drawTracks()};
  $('#route').replaceChildren(el('div',{class:'page'},el('div',{class:'section-head'},el('h2',{class:'section-title',text:'Müzik'})),
    el('section',{class:'card'},el('div',{class:'rowline',style:'gap:20px'},
      fieldSwitch('Müzik çalsın',m.on!==false,v=>edit(()=>{mus().on=v})),
      fieldSwitch('Karışık sırayla',!!m.shuffle,v=>edit(()=>{mus().shuffle=v})),
      el('div',{class:'vol'},el('span',{class:'lab',style:'margin:0',text:'Ses'}),el('input',{type:'range',min:0,max:100,value:vol,'aria-label':'Ses',on:{input:e=>{const v=+e.target.value;val.textContent='%'+v;edit(()=>{mus().volume=v},'music:volume')}}}),val)),msgsBox('music')),
    el('section',{class:'card'},el('h3',{text:'Parçalar'}),el('div',{id:'tracks'}),
      el('div',{class:'rowline',style:'margin-top:10px'},el('div',{class:'grow',style:'min-width:240px'},url),btn([ic('plus'),'Link ekle'],addUrl,'primary'),btn([ic('upload'),'Bilgisayardan ses dosyası'],()=>file.click()),file),el('div',{id:'muUp'})),
    el('section',{class:'card',id:'nowPlay'},el('h3',{text:'Ekranda çalan'}),el('div',{class:'hint',text:'Yükleniyor...'})),
    el('p',{class:'hint small',text:'Bazı YouTube videolarının sahibi başka sitelerde çalınmasına izin vermez; TV onları atlayıp sıradakine geçer. Bekleme salonunda müzik çalmak için MESAM/MSG lisansı gerekebilir.'})));
  drawTracks();pollScreens().then(drawNow);routeTimer(()=>pollScreens().then(drawNow),15000);
  $('#dockPanel').replaceChildren();
}
function drawTracks(){
  const box=$('#tracks');if(!box)return;const list=tracksRead();
  const rows=el('div',{},list.length?list.map((t,i)=>{
    const b='music:'+i;const info=trackInfo(t.url);const kids=[];
    const lis=el('div',{class:'lis'});
    const kind=el('div',{class:'kind'}),note=el('div',{class:'kind amb'});
    const paintKind=()=>{const n=trackInfo(t.url);kind.className='kind'+(n.cls?' '+n.cls:'');kind.hidden=!!n.bad;kind.textContent=n.txt+(n.yt&&!n.yt.list&&n.yt.start?` · ${fmtDur(n.yt.start)} noktasından başlar`:'');
      let st='';try{const q=new URL(t.url).searchParams;st=q.get('t')||q.get('start')}catch(e){}
      note.textContent=st&&!(n.yt&&!n.yt.list)?'Başlangıç saniyesi desteklenmez, parça baştan çalar':'';note.hidden=!note.textContent};
    paintKind();
    return el('div',{class:'mrow'},el('span',{class:'grip',title:'Sürükleyin'},ic('grip')),
      fieldText({k:'title',label:'Ad'},t,b),
      el('label',{class:'f'},el('span',{class:'lab'},'Adres'),el('input',{type:'text',value:t.url||'','data-path':`${b}:url`,'aria-label':'Adres',on:{input:e=>{edit(()=>{t.url=e.target.value},`${b}:url`);paintKind()}}}),msgsBox(`${b}:url`)),
      el('div',{class:'btns',style:'padding-top:26px'},!info.bad&&!info.empty&&btn('Dinle',()=>listen(t,lis),'small'),btn(ic('trash'),()=>{edit(()=>mus().tracks.splice(i,1));drawTracks()},'small icon danger',{'aria-label':'Sil',title:'Sil'})),
      kind,note,lis);
  }):[el('div',{class:'hint',text:'Henüz parça yok.'})]);
  sortable(rows,{sel:'.mrow',handle:'.grip',onMove:(f,t)=>{edit(()=>moveArr(mus().tracks,f,t));drawTracks()}});
  box.replaceChildren(rows);paintMsgs();
}
let ytLoad=null;
function ytApi(){if(ytLoad)return ytLoad;ytLoad=new Promise((ok,no)=>{if(window.YT?.Player)return ok();const prev=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{prev?.();ok()};
  const s=el('script',{src:'https://www.youtube.com/iframe_api',on:{error:()=>{ytLoad=null;no()}}});document.head.append(s)});return ytLoad}
function listen(t,box){
  if(box.childElementCount){box.replaceChildren();return}
  const info=trackInfo(t.url);
  if(!info.yt){const src=/^media\//.test(t.url)?'/'+t.url:t.url;box.append(el('audio',{src,controls:true,autoplay:true,style:'width:100%;margin-top:6px'}));return}
  const hold=el('div'),err=el('div',{class:'kind bad'});box.append(el('div',{style:'margin-top:6px;max-width:400px;aspect-ratio:16/9'},hold),err);
  ytApi().then(()=>{const p=info.yt;new YT.Player(hold,{width:'100%',height:'100%',videoId:p.id||undefined,playerVars:{rel:0,start:p.start||0,...(p.list?{listType:'playlist',list:p.list}:{})},
    events:{onError:e=>{if([101,150,153].includes(e.data))err.textContent="Bu video başka sitelerde oynatılamıyor, TV'de de çalmaz";else err.textContent='Video açılamadı (kod '+e.data+')'}}})}).catch(()=>{err.textContent='YouTube yüklenemedi'});
}
function drawNow(){
  const box=$('#nowPlay');if(!box)return;const items=state.screens?.items||[];
  box.replaceChildren(el('h3',{text:'Ekranda çalan'}),...(items.length?items.map(x=>{const m=x.music||{};const name=x.name||'Adsız ekran';
    const line=!m.on?'müzik kapalı':m.playing?`çalıyor, ${m.track||'parça'} · ses ${musRead().volume??60}`:'çalmıyor';
    return el('div',{style:'padding:3px 0'},el('b',{text:name+': '}),el('span',{text:line}),m.blocked&&el('div',{class:'msg error'},ic('error'),"TV'de müzik başlatılamadı"),m.err&&el('div',{class:'msg warn'},ic('warn'),`Son hata: ${m.err}`))}):[el('div',{class:'hint',text:'Henüz ekran bilgisi gelmedi.'})]));
}

/* ===== route:durum ===== */
async function pollScreens(){try{state.screens=await apiGet('/api/screens');paintMenuDots()}catch(e){}return state.screens}
function renderDurum(){
  $('#route').replaceChildren(el('div',{class:'page',style:'max-width:1200px'},el('div',{class:'section-head'},el('h2',{class:'section-title',text:'Ekran durumu'}),el('div',{class:'sp'},btn([ic('refresh'),'Tüm ekranları yenile'],()=>reloadScreens()))),el('div',{id:'scrBox'}),el('div',{id:'sysBox',style:'margin-top:14px'})));
  $('#dockPanel').replaceChildren();
  drawDurum();pollScreens().then(drawDurum);routeTimer(()=>pollScreens().then(drawDurum),15000);
  Promise.all([loadHealth(),apiGet('/api/history').then(j=>{ui.histCount=(j.items||[]).length}).catch(()=>{})]).then(()=>{if(ui.route==='durum')drawDurum()});
}
async function reloadScreens(id){
  try{const j=await apiJSON('/api/screens/reload','POST',id?{id}:{});toast(id?'Ekrana yenileme gönderildi':`Yenileme gönderildi · ${j.screens} bağlantı`)}catch(e){toast(e.message,{err:true})}
}
function drawDurum(){
  const box=$('#scrBox');if(!box)return;const S=state.screens,items=S?.items||[],sse=S?.sse??0;
  if(document.activeElement?.closest?.('#scrBox input'))return;
  const cards=items.map(x=>{const m=x.music||{};
    const name=el('input',{type:'text',value:x.name||'',maxLength:40,placeholder:'Ekran adı','aria-label':'Ekran adı',on:{change:async e=>{try{await apiJSON('/api/screens/'+encodeURIComponent(x.id),'PUT',{name:e.target.value});toast('Ad kaydedildi');pollScreens()}catch(err){toast(err.message,{err:true})}}}});
    const fresh=String(x.version)===String(S.version);
    return el('section',{class:'card'},el('div',{class:'rowline'},el('span',{class:'sdot'+(x.online?'':' off')},el('i'),x.online?'Çevrimiçi':'Çevrimdışı'),el('span',{class:'hint tnum',text:x.seen?ago(x.seen):''})),
      el('div',{style:'margin-top:8px'},name),
      el('dl',{class:'kv'},
        el('dt',{text:'İçerik'}),el('dd',{},fresh?el('span',{class:'badge ok'},ic('check'),'güncel'):el('span',{class:'badge warn'},ic('warn'),'Eski sürüm')),
        el('dt',{text:'Şu an'}),el('dd',{text:[x.at&&x.of?`${x.at} / ${x.of}`:'',TYPE_NAME[x.type]||x.type,x.title].filter(Boolean).join(' · ')}),
        el('dt',{text:'Müzik'}),el('dd',{text:!m.on?'Kapalı':m.playing?`Çalıyor, ${m.track||''}`:'Çalmıyor'}),
        m.blocked&&el('dt',{text:''}),m.blocked&&el('dd',{},el('span',{class:'msg error'},ic('error'),"TV'de müzik başlatılamadı")),
        m.err&&el('dt',{text:'Son hata'}),m.err&&el('dd',{text:m.err}),
        el('dt',{text:'Ekran'}),el('dd',{class:'tnum',text:x.w&&x.h?`${x.w}×${x.h}`:'-'}),
        el('dt',{text:'Tema'}),el('dd',{text:LOOKS.some(l=>l.id===x.look)?lookName(x.look):'-'}),
        el('dt',{text:'Oynatıcı'}),el('dd',{class:'tnum',text:x.ver||'-'})),
      btn([ic('refresh'),'Ekranı yenile'],()=>reloadScreens(x.id),'small'));
  });
  box.replaceChildren(items.length?el('div',{class:'scr'},cards):el('div',{class:'card'},el('p',{class:'hint',text:sse>0?'Ekran henüz yeni sürümü yüklemedi (gece 04:00\'te yüklenir)':'Şu an bağlı ekran yok.'})),
    el('p',{class:'hint tnum',style:'margin-top:10px',text:`Açık bağlantı: ${sse}`}));
  const h=state.health;
  $('#sysBox').replaceChildren(el('div',{class:'scr'},
    el('section',{class:'card'},el('h3',{text:'Haberler'}),h?[el('dl',{class:'kv'},el('dt',{text:'Güncelleme'}),el('dd',{text:h.updated?ago(h.updated):'-'}),el('dt',{text:'Haber'}),el('dd',{class:'tnum',text:String(h.count??0)})),(h.errors||[]).map(e=>el('div',{class:'msg warn'},ic('warn'),el('span',{text:String(e)})))]:el('div',{class:'hint',text:'Bilgi alınamadı.'})),
    el('section',{class:'card'},el('h3',{text:'Geçmiş'}),el('p',{class:'hint tnum',text:`${ui.histCount??'?'} sürüm saklı`}))));
}

/* ===== gecmis ===== */
const histCache=new Map();
async function histGet(id){if(histCache.has(id))return histCache.get(id);const j=await apiGet('/api/history/'+encodeURIComponent(id));histCache.set(id,j);return j}
function withIdsFrom(c){return alignIds(normalizeLoaded(structuredClone(c)),state.published)}
function closeGecmis(){
  if(!ui.gecmisOpen)return;ui.gecmisOpen=false;$('#gecmis').hidden=true;$('#gecmis').replaceChildren();
  stopHistPreview();renderTop();
}
function stopHistPreview(){if(!ui.histView)return;ui.histView=null;$('#pvHist').hidden=true;document.body.classList.remove('dock-force');pvOverlay('');sendPreview()}
async function openGecmis(){
  const box=$('#gecmis');ui.gecmisOpen=true;box.hidden=false;renderTop();
  const list=el('div',{class:'glist'},el('div',{class:'hint',text:'Yükleniyor...'}));
  const close=()=>{location.hash=ui.back||'#/akis'};
  box.replaceChildren(el('div',{class:'gh'},el('h2',{text:'Geçmiş'}),state.dirty&&btn('Taslağı at',discardDraft,'small danger'),btn(ic('close'),close,'icon ghost',{'aria-label':'Kapat'})),list);
  try{
    const j=await apiGet('/api/history');const items=j.items||[];ui.histCount=items.length;
    list.replaceChildren(...(items.length?items.map(histRow):[el('div',{class:'hint',text:'Henüz kayıtlı sürüm yok.'})]));
  }catch(e){list.replaceChildren(el('div',{class:'hint',text:'Geçmiş alınamadı.'}))}
}
const histWhen=h=>fmtDay(h.version>1e12?h.version:h.at);
function histRow(h){
  const sum=el('div',{class:'sum',hidden:true});
  const toggle=async()=>{if(!sum.hidden){sum.hidden=true;return}sum.hidden=false;sum.textContent='Hazırlanıyor...';
    try{const c=withIdsFrom(await histGet(h.id));const dl=diffContent(state.published,c);sum.replaceChildren(...(dl.length?dl.map(x=>el('div',{text:x.text})):[el('div',{text:'Ekrandaki içerikle aynı.'})]))}catch(e){sum.textContent='Sürüm okunamadı.'}};
  return el('div',{class:'grow-h'},el('div',{class:'t tnum',text:histWhen(h)}),
    el('div',{class:'m tnum',text:`${fmtBytes(h.bytes)} · ${h.slides} slayt, ${h.on} yayında · ${h.pools} havuz · ${h.tracks} parça`}),
    el('div',{class:'acts'},btn('Özet',toggle,'small'),btn('Önizle',()=>histPreview(h),'small'),btn('Bu sürüme dön',()=>histRestore(h),'small'),btn('Taslak olarak aç',()=>histAsDraft(h),'small')),sum);
}
async function histPreview(h){
  try{const c=await histGet(h.id);ui.histView={id:h.id,content:structuredClone(c)};ui.histIdx=Math.max(0,(c.slides||[]).findIndex(s=>s.on!==false));
    document.body.classList.add('dock-force');
    const b=$('#pvHist');b.hidden=false;b.replaceChildren(el('span',{text:`Geçmiş sürüm gösteriliyor: ${histWhen(h)}`}),btn('Kapat',stopHistPreview,'small'));
    sendPreview();
  }catch(e){toast('Sürüm okunamadı',{err:true})}
}
async function histAsDraft(h){
  try{const c=withIdsFrom(await histGet(h.id));c.version=state.published.version;pushUndo();lastKey=null;state.draft=c;
    if(!byId(state.selection.slideId))setSelection(c.slides[0]?._id||null);else computeLink();
    state.dirty=serialize(c)!==state.baseline;scheduleAutosave();derive();location.hash='#/akis';rerender();pushPreview();toast('Sürüm taslak olarak açıldı');
  }catch(e){toast('Sürüm okunamadı',{err:true})}
}
async function histRestore(h){
  let c;try{c=await histGet(h.id)}catch(e){toast('Sürüm okunamadı',{err:true});return}
  const aligned=withIdsFrom(c);const errs=validate(aligned,true).filter(x=>x.level==='error');
  if(errs.length||state.dirty){
    const r=await ask({title:'Bu sürüm doğrudan gönderilemez',text:errs.length?`Bu sürümde ${errs.length} hata var. Önce taslak olarak açıp düzeltin.`:'Gönderilmemiş taslağınız var. Önce taslağı gönderin veya bu sürümü taslak olarak açın.',buttons:[{label:'Vazgeç',value:0},{label:'Taslak olarak aç',value:1,cls:'primary'}]});
    if(r)histAsDraft(h);return;
  }
  const dl=diffContent(state.published,aligned);
  const yes=await ask({title:'Bu sürüme dönülsün mü?',body:[el('ul',{class:'chg'},dl.slice(0,30).map(x=>el('li',{text:x.text}))),dl.length>30&&el('p',{class:'hint',text:`ve ${dl.length-30} değişiklik daha`}),el('p',{text:'Ekrandaki içerik bu sürümle değiştirilecek. Şu anki hali de geçmişe kaydedilir.'})],buttons:[{label:'Vazgeç',value:false},{label:'Bu sürüme dön',value:true,cls:'primary'}]});
  if(!yes)return;
  sendContent(aligned,{version:state.published.version,restore:true});
}
async function discardDraft(){
  if(!await confirmDlg('Taslak atılsın mı?','Gönderilmemiş değişiklikler silinir ve panel ekrandaki içeriğe döner.','Taslağı at','danger'))return;
  keepPrev();resetDraftFrom(state.published);clearAutosave();clearBanner('draft');
  if(!byId(state.selection.slideId))setSelection(state.draft.slides[0]?._id||null);computeLink();
  derive();rerender();pushPreview();if(ui.gecmisOpen)openGecmis();toast('Taslak atıldı');
}

/* ===== publish ===== */
function openPublish(){
  if(!state.dirty&&!state.issues.length)return;
  derive();
  const errs=state.issues.filter(x=>x.level==='error'),warns=state.issues.filter(x=>x.level==='warn');
  let ack=!warns.length;
  const go=()=>{d.close();sendContent(state.draft,{version:state.published.version})};
  const send=btn('Ekrana gönder',go,'primary',{id:'pubSend'});
  const paint=()=>{const n=state.status?.screens;send.textContent=n!=null?`Ekrana gönder (${n} ekran)`:'Ekrana gönder';send.disabled=!state.dirty||errs.length>0||!ack};
  paint();apiGet('/api/status').then(s=>{state.status=s;paint()}).catch(()=>{});
  const line=(x,pre)=>el('li',{},pre,el('span',{class:'grow',text:x.text||`${x.where?x.where+': ':''}${x.msg}`}),
    x.fix&&btn(x.fix.label,()=>{d.close();edit(()=>x.fix.run(),null,{structure:true});openPublish()},'small'),
    x.path&&btn(x.level?'Düzelt':'Git',()=>{d.close();goPath(x.path)},'small'));
  const body=el('div',{},
    el('div',{class:'drawer-h',text:`Değişiklikler (${state.changes.length})`}),
    state.changes.length?el('ul',{class:'chg'},state.changes.map(x=>line(x))):el('p',{class:'hint',style:'margin-bottom:14px',text:'Değişiklik yok.'}),
    errs.length>0&&[el('div',{class:'drawer-h',style:'color:var(--err)'},ic('error'),`Hatalar (${errs.length})`),el('ul',{class:'chg'},errs.map(x=>line(x)))],
    warns.length>0&&[el('div',{class:'drawer-h',style:'color:var(--warn)'},ic('warn'),`Uyarılar (${warns.length})`),el('ul',{class:'chg'},warns.map(x=>line(x))),
      el('div',{class:'f'},el('label',{class:'rowline',style:'cursor:pointer;font-weight:600'},el('input',{type:'checkbox',id:'pubAck',on:{change:e=>{ack=e.target.checked;paint()}}}),'Uyarıları gördüm'))]);
  const d=dialog({title:'Ekrana gönder',cls:'drawer',body,foot:[btn('Vazgeç',()=>d.close()),send]});
}
async function sendContent(c,{version,force,restore}){
  if(state.saving)return;state.saving=true;
  const body=serialize(c),snapC=structuredClone(c);
  let r,j={};
  try{
    r=await apiRaw('/api/content',{method:'PUT',headers:{'Content-Type':'application/json','If-Match':String(version)},body});
    j=await r.json().catch(()=>({}));
  }catch(e){state.saving=false;
    const t=banner('net','err','Bağlantı yok, taslak bu bilgisayarda saklandı',[{label:'Tekrar dene',fn:()=>{clearBanner('net');sendContent(c,{version,force,restore})}}]);return}
  state.saving=false;
  if(r.ok){
    clearBanner('net');clearBanner('ext');clearBanner('draft');
    snapC.version=j.version;setPublished(snapC);
    if(restore){resetDraftFrom(snapC);if(!byId(state.selection.slideId))setSelection(state.draft.slides[0]?._id||null)}else state.draft.version=j.version;
    state.dirty=serialize(state.draft)!==state.baseline;
    if(!state.dirty)clearAutosave();else scheduleAutosave();
    derive();rerender();pushPreview();
    if(ui.gecmisOpen)openGecmis();
    toast(j.screens>0?`Gönderildi · ${j.screens} ekran güncellendi`:'Gönderildi, ama şu an bağlı ekran yok');
    return;
  }
  if(r.status===409)return onConflict(c,j,{restore});
  if(r.status===400)return ask({title:'İçerik reddedildi',text:`İçerik reddedildi: ${j.error||''}${j.path?` (${j.path})`:''}`,buttons:[{label:'Tamam',value:1,cls:'primary'}]});
  if(r.status===401)return sessionExpired();
  if(r.status===413)return ask({title:'İçerik çok büyük',text:'İçerik çok büyük',buttons:[{label:'Tamam',value:1,cls:'primary'}]});
  if(r.status===403)return ask({title:'İzin verilmedi',text:j.error||'Sunucu bu isteği reddetti.',buttons:[{label:'Tamam',value:1,cls:'primary'}]});
  banner('net','err','Bağlantı yok, taslak bu bilgisayarda saklandı',[{label:'Tekrar dene',fn:()=>{clearBanner('net');sendContent(c,{version,force,restore})}}]);
}
async function fetchContent(){const r=await apiRaw('/api/content',{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);return normalizeLoaded(await r.json())}
async function showDiff(remote){
  const a=withIdsFrom(remote);const dl=diffContent(a,state.draft);
  await ask({title:'Farklar: ekrandaki hal ile taslağınız',body:dl.length?el('ul',{class:'chg'},dl.map(x=>el('li',{text:x.text}))):el('p',{text:'Fark yok.'}),buttons:[{label:'Kapat',value:1,cls:'primary'}]});
}
function takeRemote(remote){
  keepPrev();alignIds(remote,state.published);setPublished(remote);resetDraftFrom(remote);clearAutosave();clearBanner('ext');clearBanner('draft');
  const s=state.selection;if(!byId(s.slideId))setSelection(state.draft.slides[0]?._id||null);computeLink();
  derive();rerender();pushPreview();
}
function adoptRemote(remote){ /* taslağı koru ama taban sürümü yeni yap */
  alignIds(remote,state.published);setPublished(remote);state.draft.version=remote.version;state.dirty=serialize(state.draft)!==state.baseline;scheduleAutosave();derive();
}
async function onConflict(c,j,{restore}){
  const time=j.version?fmtClock(+j.version):'';
  for(;;){
    const r=await ask({title:`Başka biri ${time}'de gönderdi.`,text:'Sizin taslağınız bu arada ekrana giden içerikle çakışıyor.',buttons:[{label:'Farkları göster',value:'diff'},{label:'Onların sürümünü yükle',value:'take'},{label:'Yine de benimkini gönder',value:'force',cls:'danger'}]});
    if(!r)return;
    let remote;try{remote=await fetchContent()}catch(e){toast('İçerik alınamadı',{err:true});return}
    if(r==='diff'){await showDiff(remote);continue}
    if(r==='take'){takeRemote(remote);toast('Ekrandaki sürüm yüklendi, taslağınız yedeklendi');return}
    if(r==='force'){if(!await confirmDlg('Emin misiniz?','Ekrandaki son içerik sizin taslağınızla değiştirilecek. O sürüm geçmişte kalır.','Evet, gönder','danger'))continue;
      if(!restore)adoptRemote(remote);return sendContent(c,{version:remote.version,force:true,restore})}
  }
}
function externalChange(remote,raw){
  banner('ext','', 'Bu arada ekrana başka bir içerik gönderilmiş.',[
    {label:'Ekrandaki son hali al',fn:()=>takeRemote(remote)},
    {label:'Benim taslağımla devam et',fn:()=>{adoptRemote(remote);clearBanner('ext')}},
    {label:'Farkları göster',fn:()=>showDiff(remote)}]);
}
let extSeen=null;
async function pollStatus(){
  try{
    if(navigator.onLine===false)throw 0;
    const r=await apiRaw('/api/status',{cache:'no-store'});if(!r.ok)throw 0;const s=await r.json();
    state.status=s;if(state.offline){state.offline=false;renderTop()}
    if(s.version!=null&&!state.saving&&String(s.version)!==String(state.published.version)&&String(s.version)!==extSeen){
      const remote=await fetchContent();
      if(String(remote.version)===String(state.published.version))return;
      if(!state.dirty){takeRemote(remote);toast('Ekrandaki içerik başka yerden güncellendi')}
      else{extSeen=String(s.version);externalChange(remote)}
    }
  }catch(e){if(!state.offline){state.offline=true;renderTop()}}
}

/* ===== boot ===== */
const REDIR={'#slides':'#/akis','#pools':'#/fotograflar','#ticker':'#/altyazi','#music':'#/muzik','#history':'#/gecmis'};
const ROUTES={akis:renderAkis,fotograflar:renderFoto,altyazi:renderAltyazi,muzik:renderMuzik,gorunum:renderGorunum,marka:renderMarka,durum:renderDurum};
function routeTimer(fn,ms){ui.timers.push(setInterval(fn,ms))}
function clearRouteTimers(){ui.timers.forEach(clearInterval);ui.timers=[]}
function parseHash(){
  let h=location.hash||'#/akis';if(REDIR[h]){h=REDIR[h];history.replaceState(null,'',h)}
  const m=h.match(/^#\/([a-z]+)(?:\/(.*))?$/);
  if(!m||!(m[1] in ROUTES||m[1]==='gecmis')){history.replaceState(null,'','#/akis');return{name:'akis',arg:null}}
  return{name:m[1],arg:m[2]||null};
}
function route(){
  if(!state.draft)return;
  const r=parseHash();
  if(r.name==='gecmis'){openGecmis();if(!ui.route){ui.back='#/akis';showRoute('akis',null)}return}
  ui.back=location.hash;
  if(ui.gecmisOpen)closeGecmis();
  showRoute(r.name,r.arg);
}
function showRoute(name,arg){
  if(ui.playing)stopPlay(true);
  clearRouteTimers();setFull(false);
  ui.route=name;ui.arg=arg;document.body.dataset.route=name;document.body.dataset.sub=arg==='dosyalar'?arg:'';
  $$('#menu a').forEach(a=>{const on=a.dataset.r===name;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  pvOverlay('');
  ROUTES[name](arg);afterRender();pushPreview();
}
function rerender(){
  if(!ui.route)return;
  if(!ui.pendingFocus){const p=document.activeElement?.dataset?.path;if(p)ui.pendingFocus=p}
  if(ui.route==='altyazi'){drawTickerCard();drawNewsCard()}
  else if(ui.route==='muzik'){const y=$('#route').scrollTop;ROUTES.muzik();$('#route').scrollTop=y}
  else ROUTES[ui.route](ui.route==='akis'?null:ui.arg);
  afterRender();
}
function afterRender(){if(ui.pendingFocus){const p=ui.pendingFocus;ui.pendingFocus=null;requestAnimationFrame(()=>pressFocus(p))}paintMsgs()}
function renderTop(){
  if(!state.draft)return;
  $('#brandName').textContent=state.draft.settings?.brand?.name||'Lobby TV';
  const pill=$('#pill'),n=state.changes.length,errs=state.issues.filter(x=>x.level==='error').length;
  let cls,icon,txt;
  if(state.offline){cls='grey';icon='offline';txt='Çevrimdışı'}
  else if(state.saveFailed){cls='red';icon='error';txt='Taslak saklanamadı'}
  else if(state.dirty){cls='amber';icon='warn';txt=`Taslak · ${n} değişiklik${state.savedAt?` · ${fmtClock(state.savedAt)}'de saklandı`:''}`}
  else{cls='green';icon='check';txt='Ekrandakiyle aynı'}
  pill.className='pill '+cls;pill.replaceChildren(ic(icon),el('span',{text:txt}));pill.title=txt;
  $('#btnUndo').disabled=!state.undo.length;$('#btnRedo').disabled=!state.redo.length;
  const send=$('#btnSend'),c=$('#sendCount');send.disabled=!state.dirty;send.classList.toggle('has-err',errs>0&&state.dirty);
  c.hidden=!state.dirty||!n;c.textContent=n;
  $('#btnHist').classList.toggle('on',ui.gecmisOpen);
  paintMenuDots();
}
function paintMenuDots(){
  const a=$('#menu a[data-r=akis] .dot');if(a){const on=state.issues.some(x=>x.level==='error');a.hidden=!on;a.title=on?'Hata var':''}
  const b=$('#menu a[data-r=durum] .dot');if(b){const now=Date.now();b.hidden=!(state.screens?.items||[]).some(x=>x.name&&now-x.seen>600000)}
}
function onKey(e){
  const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase(),inField=/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable;
  if(document.querySelector('dialog[open]'))return;
  if(mod&&(k==='s'||k==='enter')){e.preventDefault();$('#btnSend').click();return}
  if(mod&&k==='z'){e.preventDefault();e.shiftKey?redo():undo();return}
  if(mod&&k==='y'){e.preventDefault();redo();return}
  if(mod&&k==='d'&&ui.route==='akis'){e.preventDefault();const s=curSlide();if(s)dupSlide(s);return}
  if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')&&ui.route==='akis'&&!inField){e.preventDefault();const s=curSlide();if(s)moveSlide(s,e.key==='ArrowUp'?-1:1);return}
  if(e.key==='Escape'){
    if(document.body.classList.contains('dock-full')){setFull(false);return}
    if(ui.histView){stopHistPreview();return}
    if(ui.gecmisOpen){location.hash=ui.back||'#/akis';return}
  }
  if(!inField&&!mod&&!e.altKey&&k==='p'){toggleDock()}
}
function toggleDock(){const on=document.body.classList.toggle('dock-collapsed');try{localStorage.setItem(KEY_DOCK,on?'1':'0')}catch(e){}}
function bindShell(){
  $('#btnUndo').onclick=undo;$('#btnRedo').onclick=redo;$('#btnSend').onclick=openPublish;
  $('#dockBar').onclick=toggleDock;$('#pvExit').onclick=()=>setFull(false);
  try{if(localStorage.getItem(KEY_DOCK)==='1')document.body.classList.add('dock-collapsed')}catch(e){}
  addEventListener('message',onPvMessage);watchPreview();
  addEventListener('hashchange',route);addEventListener('keydown',onKey);
  addEventListener('beforeunload',e=>{if(state.uploading>0||(state.dirty&&state.saveFailed)){e.preventDefault();e.returnValue=''}});
  addEventListener('pagehide',()=>{if(autoT&&state.draft)autosave()});
  addEventListener('online',pollStatus);addEventListener('offline',pollStatus);
  addEventListener('storage',e=>{
    if(e.key!==KEY_DRAFT||!state.draft)return;
    banner('tabs','info','Panel başka bir sekmede de açık',[{label:'Tamam',fn:()=>clearBanner('tabs')}]);
    if(state.dirty||!e.newValue)return;
    try{const r=JSON.parse(e.newValue);if(String(r.baseVersion)!==String(state.published.version))return;adoptDraft(r.content)}catch(_){}
  });
}
function adoptDraft(content){
  const c=normalizeLoaded(content);alignIds(c,state.published);c.version=state.published.version;state.draft=c;state.undo=[];state.redo=[];
  state.dirty=serialize(c)!==state.baseline;
  if(!byId(state.selection.slideId))setSelection(c.slides[0]?._id||null);else computeLink();
  if(state.booted){derive();rerender();pushPreview()}
}
function draftOnLoad(){
  let raw=null;try{raw=JSON.parse(localStorage.getItem(KEY_DRAFT))}catch(e){}
  if(!raw||!raw.content)return;
  const same=serialize({...raw.content,version:0})===serialize({...state.published,version:0});
  if(same){clearAutosave();return}
  if(String(raw.baseVersion)===String(state.published.version)){
    adoptDraft(raw.content);state.savedAt=raw.savedAt||0;
    banner('draft','','Gönderilmemiş değişiklikleriniz geri yüklendi',[{label:'Taslağı at',fn:discardDraft}]);return;
  }
  ask({title:'Bu arada ekrana başka bir içerik gönderilmiş.',text:raw.savedAt?`Taslağınız ${fmtDay(raw.savedAt)} tarihinde saklandı.`:'',buttons:[
    {label:'Farkları göster',run:async()=>{const c=alignIds(normalizeLoaded(structuredClone(raw.content)),state.published);const a=state.published;const dl=diffContent(a,c);await ask({title:'Farklar: ekrandaki hal ile taslağınız',body:dl.length?el('ul',{class:'chg'},dl.map(x=>el('li',{text:x.text}))):el('p',{text:'Fark yok.'}),buttons:[{label:'Kapat',value:1,cls:'primary'}]})}},
    {label:'Benim taslağımla devam et',value:'mine'},{label:'Ekrandaki son hali al',value:'theirs',cls:'primary'}]}).then(v=>{
    if(v==='mine')adoptDraft(raw.content),derive(),rerender(),pushPreview();
    else{try{localStorage.setItem(KEY_PREV,JSON.stringify(raw))}catch(e){}clearAutosave()}
  });
}
function bootFail(){
  const kids=[el('p',{style:'margin-bottom:12px',text:'İçerik alınamadı.'}),btn('Tekrar dene',boot,'primary')];
  let raw=null;try{raw=JSON.parse(localStorage.getItem(KEY_DRAFT))}catch(e){}
  if(raw?.content)kids.push(' ',btn('Bu bilgisayardaki taslağı aç',()=>{const c=assignIds(normalizeLoaded(raw.content));c.version=raw.baseVersion;state.published=c;state.baseline='';state.draft=structuredClone(c);state.dirty=true;started()}));
  $('#route').replaceChildren(el('div',{class:'empty'},kids));
}
function started(){
  state.booted=true;derive();
  route();
  setInterval(pollStatus,15000);setInterval(pollScreens,60000);setInterval(renderTop,30000);pollScreens();pollStatus();
}
async function boot(){
  try{
    const s=await apiRaw('/api/session',{cache:'no-store'});
    if(s.status===401){sessionExpired();return}
    const c=await fetchContent();
    assignIds(c);setPublished(c);resetDraftFrom(c);
    await Promise.allSettled([loadMedia(),loadNewsData(),loadLiveData()]);
  }catch(e){bootFail();return}
  state.selection.slideId=state.draft.slides[0]?._id||null;computeLink();
  draftOnLoad();
  started();
}
bindShell();boot();

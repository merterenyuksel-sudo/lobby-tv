/* Açık galeri: beyaz zemin, siyah büyük yazı, kenara dayalı fotoğraf. Alt yazı ve saat ince çizginin altında.
   g zemin, t yazı, a koyu vurgu (haber kutusu), b açık vurgu (hava paneli) */
LOOKS.galeri=(()=>{
  const W=1920,H=1080,BAR=112;
  const kick=v=>v.kicker?`<div class="k">${esc(v.kicker)}</div>`:'';
  const h1=v=>`<div class="hd" data-fit="top"><h1>${esc(v.title)}</h1></div>`;
  const body=v=>v.body?`<div class="bd" data-fit="col"><p>${esc(v.body)}</p></div>`:'';
  const pic=(m,r,fit='con')=>`<div class="abs" style="left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px;overflow:hidden">${mediaHTML(m,fit)}</div>`;
  const list=f=>f.length?`<div class="fl" data-fit="col">${f.map(x=>`<div><span>${esc(x.l)}</span><b class="tn">${esc(x.v)}</b></div>`).join('')}</div>`:'';
  const cols=f=>f.length?`<div class="fr" data-fit="col">${f.map(x=>`<div><span>${esc(x.l)}</span><b class="tn">${esc(x.v)}</b></div>`).join('')}</div>`:'';
  const at=(x,y,w,h,inner,cls='')=>`<div class="abs in ${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${inner}</div>`;
  let bar=null;const FULL=[96,1728,1];
  const row=(v,note)=>{bar=FULL;return `<div class="top in">${h1(v)}${v.tags?.length?`<p>${v.tags.map(esc).join('<br>')}</p>`:''}</div><div class="abs in" style="left:96px;top:226px">${photoRow(v.cells,1728,note?690:710,{lab:62,cap:62})}</div>${note?`<div class="nt in">${esc(note)}</div>`:''}`};
  /* fotoğraf + yazı: dik fotoğraf boydan boya, yatık fotoğraf üst köşeye dayalı; ikisi de kırpılmaz */
  function pair(v,low,foot){
    const m=v.img,rev=v.rev;let w,h;
    if(m.ar<1.15){w=Math.min(1080,Math.round(H*m.ar));h=Math.round(w/m.ar)}else{h=foot?H-BAR-216:H-BAR;w=Math.min(1180,Math.round(h*m.ar));h=Math.round(w/m.ar)}
    const tall=m.ar<1.15,x=rev?96:w+88,R=W-w-184;bar=tall?[x,R,1]:FULL;
    return pic(m,[rev?W-w:0,0,w,h])+at(x,76,R,H-BAR-76-34,kick(v)+h1(v)+body(v)+(tall||!foot?low:''),'tx')
      +(!tall&&foot?at(rev?W-w:0,h,w,H-BAR-h,foot,'ft'):'')}
  const L={
    cover(v){bar=[96,1728,0];const h=v.img?600:0;
      return (v.img?pic(v.img,[0,0,W,h],'cov')+`<div class="lg in">${brandLogos(true)}</div>`:`<div class="abs in" style="left:96px;top:90px;display:flex;gap:60px;--lh:130px">${brandLogos(true)}</div>`)
        +at(88,h+20,1150,H-BAR-h-34,`<div class="hd" data-fit="top"><h1>${esc(v.title)}</h1></div>${body(v)}`,'cv')+`<div class="cc in"><b data-clock></b><span data-date></span></div>`},
    procedure(v){
      if(v.img)return pair(v,list(v.facts),cols(v.facts));
      bar=FULL;return at(88,76,1744,H-BAR-76-34,kick(v)+h1(v)+body(v)+cols(v.facts),'tx huge')},
    doctor(v){
      const c=`<div class="hn">${v.qr?`<div class="qr" data-qr="${esc(v.qr)}"></div>`:''}<div class="hl" data-fit="col">${v.cta?`<p>${esc(v.cta)}</p>`:''}${v.handles.map(h=>`<b>${esc(h.t)}</b>`).join('')}</div></div>`;
      if(v.img)return pair(v,v.qr||v.handles.length?c:'','');bar=FULL;return at(88,76,1744,H-BAR-76-34,kick(v)+h1(v)+body(v)+c,'tx huge')},
    case:v=>row(v,v.note),casewall:v=>row(v,T('consent')),strip:v=>row(v),
    gallery(v){bar=FULL;const g=12,n=v.pool.length,s=v.pool.reduce((k,m)=>k+m.ar,0),h=Math.round(Math.min(720,(W-g*(n-1))/s)),w=Math.round(h*s)+g*(n-1);let x=Math.round((W-w)/2);
      return v.pool.map(m=>{const cw=Math.round(h*m.ar),r=pic(m,[x,0,cw,h],'cov');x+=cw+g;return r}).join('')+at(88,h+24,1744,H-BAR-h-44,h1(v)+body(v),'gl')},
    photo(v){const t=v.title;bar=FULL;const mh=H-BAR-(t?200:0),w=Math.min(W,Math.round(mh*v.img.ar)),h=Math.round(w/v.img.ar);
      return pic(v.img,[Math.round((W-w)/2),Math.round((mh-h)/2),w,h])+(t?at(88,mh+20,1744,170,h1(v),'gl'):'')},
    video(v){const m=v.video;if(m.ar>=1.3){bar=null;return `<div class="abs" style="left:0;top:0;width:${W}px;height:${H}px;background:#000"><video class="vid con" src="${esc(m.src)}" playsinline preload="auto"></video></div>`}
      const w=Math.round(H*m.ar);bar=[w+88,W-w-184,1];return `<div class="abs" style="left:0;top:0;width:${w}px;height:${H}px"><video class="vid con" src="${esc(m.src)}" playsinline preload="auto"></video></div>`+at(w+88,76,W-w-184,H-BAR-110,v.title?kick(v)+h1(v)+body(v):`<div style="display:flex;gap:60px;--lh:130px">${brandLogos(true)}</div>`,'tx')},
    news(v){bar=FULL;const N=v.news,a=N[0],lead=N.length===1?1728:N.length===2?1080:780,cw=N.length===2?584:410;
      return `<div class="top in">${h1({title:v.title||''})}</div>`+at(96,226,lead,H-BAR-226-40,`${a.img?`<div class="ni">${mediaHTML(a.img,'cov')}</div>`:''}<div class="nl" data-fit="news"><b>${esc(a.t)}</b></div><span>${esc(a.cat)}, ${esc(a.ago)}</span>`,'ld')
        +N.slice(1).map((x,k)=>at(96+lead+64+k*(cw+64),226,cw,H-BAR-226-40,`${x.img?`<div class="ni">${mediaHTML(x.img,'cov')}</div>`:''}<div class="nl" data-fit="news"><b>${esc(x.t)}</b></div><span>${esc(x.cat)}, ${esc(x.ago)}</span>`,'nc')).join('')},
    weather(v){const x=v.wx;bar=[1096,728,1];
      return `<div class="abs" style="left:0;top:0;width:1000px;height:${H}px;background:var(--b);color:var(--on-b)"></div><div class="wt tn in">${x.now}°</div><div class="wc in" data-fit="top"><b>${esc(x.cond)}</b><span>${esc([x.city,T('feel')(x.feels)].filter(Boolean).join(' · '))}</span></div>
        <div class="wx in">${[[T('wind'),x.wind],[T('hum'),x.hum],[T('sunset'),x.sunset]].map(([k,n])=>`<div><span>${esc(k)}</span><b class="tn">${esc(n)}</b></div>`).join('')}</div>
        <div class="wd in">${x.days.map(d=>`<div><b>${esc(d.d)}</b><span class="tn">${d.lo}°</span><b class="tn">${d.hi}°</b></div>`).join('')}</div>`}};
  L.announce=L.treatment=L.procedure;
  return{
    name:{tr:'Açık galeri',en:'Bright gallery'},
    palettes:[
      {id:'zumrut',name:'Zümrüt',c:{g:'#ffffff',t:'#10120f',a:'#0f4a3a',b:'#cfe0ea'}},
      {id:'kobalt',name:'Kobalt',c:{g:'#ffffff',t:'#0e1020',a:'#1f3fbf',b:'#dfe5f7'}},
      {id:'visne',name:'Vişne',c:{g:'#ffffff',t:'#170c10',a:'#8f1d3c',b:'#f5dde0'}},
      {id:'hardal',name:'Hardal',c:{g:'#ffffff',t:'#14120c',a:'#e9b826',b:'#f3ecd6'}}],
    brand:(c,own)=>({g:'#ffffff',t:mix(own,'#0d0d0d',.9),a:own,b:mix(own,'#ffffff',.82)}),
    chrome:()=>`<div class="br"><div class="tk" data-tk></div><b class="ck" data-clock></b></div>`,
    render(v){bar=FULL;return(L[v.type]||L.procedure)(v)},
    place(v){const e=$('.br');if(!e)return;if(!v||!bar){e.style.display='none';return}
      e.style.display='';e.classList.add('mv');e.style.left=bar[0]+'px';e.style.width=bar[1]+'px';e.classList.toggle('nc2',!bar[2]);e.offsetWidth;e.classList.remove('mv')}}})();

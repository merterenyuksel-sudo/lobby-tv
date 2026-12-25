/* Tam kare: fotoğraf ekranı kaplar, yazı koyu geçişin üstünde sakin durur. Alt yazı tek satır, saat sağ üstte.
   g zemin, s zeminin açık tonu, a vurgu (sayılar, alt yazı etiketi) */
LOOKS.kare=(()=>{
  const W=1920,H=1080;
  const h1=v=>`<div class="hd" data-fit="top"><h1>${esc(v.title)}</h1></div>`;
  const kick=v=>v.kicker?`<div class="k">${esc(v.kicker)}</div>`:'';
  const body=v=>v.body?`<div class="bd" data-fit="col"><p>${esc(v.body)}</p></div>`:'';
  const facts=f=>f.length?`<div class="fc" data-fit="col">${f.map(x=>`<div><b class="tn">${esc(x.v)}</b><span>${esc(x.l)}</span></div>`).join('')}</div>`:'';
  const full=(m,cls='')=>`<div class="full">${mediaHTML(m,'cov zoom')}</div><div class="sc ${cls}"></div>`;
  const plain='<div class="full pl"></div>';
  /* fotoğraf tam boy durur, kırpılmaz; yazı tarafındaki kenarı zemine karışır */
  const sideW=m=>Math.min(W,Math.round(H*m.ar)),isTall=m=>W-sideW(m)>940;
  function side(m,rev){
    const w=sideW(m),h=Math.min(H,Math.round(w/m.ar)),x0=W-w,tall=isTall(m),a=Math.max(x0,770),b=Math.max(a+480,1250),d=rev?270:90,p=n=>(n/W*100).toFixed(1)+'%';
    return `<div class="full gr"></div><div class="abs" style="${rev?'left':'right'}:0;top:${Math.round((H-h)/2)}px;width:${w}px;height:${h}px">${mediaHTML(m,'con')}</div>${tall?'':`<div class="full" style="background:linear-gradient(${d}deg,rgb(var(--g-rgb)) ${p(a)},rgba(var(--g-rgb),.82) ${p(a+(b-a)*.28)},rgba(var(--g-rgb),.38) ${p(a+(b-a)*.62)},rgba(var(--g-rgb),0) ${p(b)})"></div>`}<div class="sc ${tall?'t1':'tp'}"></div>`}
  /* yatık fotoğraf bütün ekranı kaplar: yüzler açıkta kalsın diye yazı alta iner, solda metin sağda sayılar */
  const wide=m=>m.ar>=1.3;
  /* "yazı üstüne gelmesin" seçiliyse fotoğraf sağda çerçevesiz ve bütün durur */
  const apart=(m,rev)=>{const w=Math.min(880,Math.round(800*m.ar)),h=Math.round(w/m.ar);return `<div class="full gr"></div><div class="abs in" style="${rev?'left':'right'}:96px;top:${Math.round(150+(800-h)/2)}px;width:${w}px;height:${h}px">${mediaHTML(m,'con')}</div>`};
  const low=(v,right)=>`${full(v.img,'lw')}<div class="lo in${v.rev?' rev':''}">${kick(v)}${h1(v)}<div class="lr">${body(v)}${right}</div></div>`;
  const hand=v=>`<div class="hn">${v.qr?`<div class="qr" data-qr="${esc(v.qr)}"></div>`:''}<div class="hl" data-fit="col">${v.cta?`<p>${esc(v.cta)}</p>`:''}${handlesHTML(v)}</div></div>`;
  const row=(v,note)=>`<div class="full gr"></div><div class="top in"><div class="hd" data-fit="top"><h1>${esc(v.title)}</h1></div>${v.tags?.length?`<p>${v.tags.map(esc).join(', ')}</p>`:''}</div>
    <div class="abs in" style="left:96px;top:196px">${photoRow(v.cells,W-192,note?736:760,{lab:62,cap:60})}</div>${note?`<div class="nt in">${esc(note)}</div>`:''}`;
  const L={
    cover:v=>(v.img?full(v.img,'bt'):plain)+`<div class="lg in">${brandLogos(false)}</div><div class="co in">${kick(v)}${h1(v)}${body(v)}</div>`,
    procedure:v=>v.img&&wide(v.img)&&!v.clear?low(v,facts(v.facts)):(v.img?(v.clear&&wide(v.img)?apart:side)(v.img,v.rev):v.bg?full(v.bg,'dk'):plain)+`<div class="tx in${v.img?'':' wide'}${v.img&&v.rev?' rev':''}">${kick(v)}${h1(v)}${body(v)}${facts(v.facts)}</div>`,
    doctor:v=>v.img&&wide(v.img)?low(v,hand(v)):(v.img?side(v.img,v.rev):plain)+`<div class="tx in${v.img?'':' wide'}">${kick(v)}${h1(v)}${body(v)}${hand(v)}</div>`,
    case:v=>row(v,v.note),casewall:v=>row(v,T('consent')),strip:v=>row(v),
    gallery:v=>`<div class="cyc">${v.pool.map((m,k)=>`<div class="full c${k?'':' on'}">${mediaHTML(m,'cov zoom')}</div>`).join('')}</div><div class="sc bt"></div><div class="co in">${kick(v)}${h1(v)}${body(v)}</div>`,
    photo:v=>`<div class="full gr"></div><div class="full">${mediaHTML(v.img,'con')}</div>${v.title?`<div class="sc bt"></div><div class="co sm in">${kick(v)}${h1(v)}</div>`:'<div class="sc tp"></div>'}`,
    video:v=>`<div class="full bk"></div><video class="vid con abs" src="${esc(v.video.src)}" playsinline preload="auto" style="left:0;top:0"></video>${v.title?`<div class="sc bt"></div><div class="co sm in">${h1(v)}</div>`:''}`,
    news:v=>`<div class="full gr"></div><div class="cyc">${v.news.map((x,k)=>`<div class="full c${k?'':' on'}">${x.img?`<div class="full np">${mediaHTML(x.img,'cov')}</div>`:''}<div class="sc nw"></div><div class="k nk">${esc(x.cat)}, ${esc(x.ago)}</div><div class="nh" data-fit="news"><h1>${esc(x.t)}</h1></div><div class="nf"><span>${esc(x.src)}</span>${v.news.length>1?`<span class="tn">${k+1} / ${v.news.length}</span>`:''}</div></div>`).join('')}</div>`,
    weather(v){
      const x=v.wx,h=x.hours,t=h.map(a=>a.t),lo=Math.min(...t),hi=Math.max(...t),X=k=>96+k*(1728/Math.max(1,h.length-1)),Y=n=>326-(hi===lo?.5:(n-lo)/(hi-lo))*104;
      const P=h.map((a,k)=>[X(k),Y(a.t)]);let d=`M${P[0][0]} ${P[0][1]}`;for(let k=1;k<P.length;k++){const m=(P[k-1][0]+P[k][0])/2;d+=`C${m} ${P[k-1][1]} ${m} ${P[k][1]} ${P[k][0]} ${P[k][1]}`}
      const e=P[P.length-1],A=`M0 ${P[0][1]}L${d.slice(1)}L1920 ${e[1]}V560H0Z`,an=k=>k===0?'start':k===h.length-1?'end':'middle';
      return `<div class="full sky ${x.night?'night':x.kind}"></div><div class="wt tn in">${x.now}°</div><div class="wc in" data-fit="top"><b>${esc(x.cond)}</b><span>${esc([x.city,T('feel')(x.feels)].filter(Boolean).join(' · '))}</span></div>
        <div class="wx in"><div><span>${esc(T('wind'))}</span><b>${esc(x.wind)}</b></div><div><span>${esc(T('hum'))}</span><b>${esc(x.hum)}</b></div><div><span>${esc(T('sunset'))}</span><b>${esc(x.sunset)}</b></div></div>
        <svg class="abs in" style="left:0;bottom:0" width="1920" height="560" viewBox="0 0 1920 560"><path d="${A}" fill="rgba(10,16,24,.3)"/><path d="${d}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>${h.map((a,k)=>`<text x="${P[k][0]}" y="${P[k][1]-34}" text-anchor="${an(k)}" font-size="50" font-weight="500">${a.t}°</text><text x="${P[k][0]}" y="424" text-anchor="${an(k)}" font-size="34" opacity=".78">${esc(a.h)}</text>`).join('')}</svg>`}};
  L.announce=L.treatment=L.procedure;
  return{
    name:{tr:'Tam kare',en:'Full frame'},
    palettes:[
      {id:'kahve',name:'Kahve',c:{g:'#17130f',s:'#3d3029',a:'#f0c08c'}},
      {id:'gece',name:'Gece',c:{g:'#0e1420',s:'#25324d',a:'#a9c1ff'}},
      {id:'orman',name:'Orman',c:{g:'#0c1713',s:'#1f3d32',a:'#b5e3c4'}},
      {id:'bordo',name:'Bordo',c:{g:'#1f0c13',s:'#4b1d2d',a:'#ffb7ab'}}],
    brand(c,own){let a=own;const g=mix(own,'#0b0b0b',.88);for(let k=0;k<12&&contrast(a,g)<6;k++)a=mix(a,'#ffffff',.18);return{g,s:mix(own,'#0b0b0b',.6),a}},
    chrome:()=>`<div class="ck"><span data-temp></span><b data-clock></b></div><div class="tk" data-tk></div>`,
    render:v=>(L[v.type]||L.procedure)(v),
    place(v){const q=v?.type==='video',c=$('#chrome');c.classList.toggle('quiet',!!q);c.classList.toggle('nt2',v?.type==='weather');
      /* dik fotoğrafta alt yazı fotoğrafın üstüne taşmaz, iki satıra iner */
      const k=c.querySelector('.tk'),two=!!v?.img&&!['cover','photo','case'].includes(v.type)&&isTall(v.img),w=two?sideW(v.img):0;
      k.classList.toggle('two',two);k.style.left=two&&v.rev?w+60+'px':'';k.style.right=two&&!v.rev?w+40+'px':''},
    /* galeri ve haber: tek slaytta sırayla değişir */
    run(s,v,live){
      const c=[...s.querySelectorAll('.c')];if(c.length<2||!live)return null;let k=0;
      const id=setInterval(()=>{c[k].classList.remove('on');k=(k+1)%c.length;c[k].classList.add('on')},v.sec*1000/c.length);return()=>clearInterval(id)}}})();

/* Renk alanları: ekran düz renk bloklarına bölünür. Bloklar slayttan slayta yer ve boy değiştirir (yalnız transform).
   Beş blok: p1, p2, p3 renkler; p4 açık zemin; p5 koyu zemin. Her yerleşim ekranı boşluksuz kaplar. */
LOOKS.renk=(()=>{
  const W=1920,H=1080;
  /* renkler slayt sırasına göre döner: aynı blok her slaytta başka iş görür */
  const roles=n=>[['p1','p2','p3'],['p3','p2','p1'],['p2','p1','p3']][(n||0)%3];
  const box=(r,p,inner,cls='')=>`<div class="b ${cls}" style="left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px;color:var(--on-${p})">${inner}</div>`;
  const light=p=>inkOn(THEME.c[p])==='#15130e';
  const facts=(f,rects,ps)=>f.map((x,k)=>box(rects[k],ps[k],`<div class="fc" data-fit="col"><span>${esc(x.l)}</span><b class="tn">${esc(x.v)}</b></div>`,'in')).join('');
  const head=v=>`${v.kicker?`<div class="k">${esc(v.kicker)}</div>`:''}<div class="hd" data-fit="top"><h1>${esc(v.title)}</h1></div>`;
  const body=v=>v.body?`<div class="bd" data-fit="col"><p>${esc(v.body)}</p></div>`:'';
  const photo=(m,r,fit='con')=>`<div class="b pic in" style="left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px">${mediaHTML(m,fit)}</div>`;
  const mirror=(r,on)=>on?[W-r[0]-r[2],r[1],r[2],r[3]]:r;
  const split=(x,y,w,h,n)=>Array.from({length:n},(_,k)=>{const a=Math.round(w*k/n),b=Math.round(w*(k+1)/n);return[x+a,y,b-a,h]});
  let now=null;

  const L={
    cover(v){
      const [a,b,c]=roles(v.n),im=v.img;
      return{pl:{[a]:[0,0,1280,720],[b]:[0,720,560,360],p4:[560,720,720,360],[c]:[1280,0,640,1080]},clock:[b,[0,720,560,360]],tick:['p4',[560,720,720,360]],
        html:box([0,0,1280,720],a,`<div class="lg">${brandLogos(light(a))}</div>${head(v)}${body(v)}`,'tx big in')+(im?photo(im,[1280,0,640,1080],'cov'):box([1280,0,640,1080],c,`<div class="mid">${brandLogos(light(c))}</div>`))}},
    procedure(v){
      const [a,b,c]=roles(v.n),f=v.facts,n=f.length,im=v.img,fp=[b,c,'p5'];
      if(!im){ /* fotoğrafsız: başlık bütün üst alanı alır */
        const top=n?740:830,h=H-top,fs=split(0,top,n*400,h,n||1),x=n*400;
        const pl={[a]:[0,0,W,top],p4:[x,top,W-x,h]};f.forEach((_,k)=>pl[fp[k]]=fs[k]);
        return{pl,clock:['p4',[W-420,top,420,h],'sm'],tick:['p4',[x,top,W-420-x,h]],html:box([0,0,W,top],a,head(v)+body(v),'tx huge in')+facts(f,fs,fp)}}
      if(im.ar>=1.15){ /* yatık fotoğraf: üstte fotoğraf ve yazı, altta sayılar */
        const w=Math.min(1200,Math.round(720*im.ar)),h=Math.round(w/im.ar),bh=H-h,cw=n?Math.min(430,Math.round(1240/n)):0,x=n*cw;
        const P=mirror([0,0,w,h],v.rev),X=mirror([w,0,W-w,h],v.rev),fs=split(0,h,x,bh,n||1).map(r=>mirror(r,v.rev)).sort((p,q)=>p[0]-q[0]),K=mirror([x,h,W-x,bh],v.rev),tight=W-x<760;
        const pl={[a]:X,p4:K};f.forEach((_,k)=>pl[fp[k]]=fs[k]);
        return{pl,clock:['p4',tight?[K[0],h,K[2],bh]:[K[0]+K[2]-380,h,380,bh],tight?'tr':'sm'],tick:['p4',tight?[K[0],h+110,K[2],bh-110]:[K[0],h,K[2]-380,bh]],html:photo(im,P)+box(X,a,head(v)+body(v),'tx in')+facts(f,fs,fp)}}
      const w=Math.round(H*im.ar),R=W-w,fh=n?270:0,kh=210,th=H-fh-kh; /* dik fotoğraf: boydan boya */
      const P=mirror([0,0,w,H],v.rev),x0=v.rev?0:w,X=[x0,0,R,th],fs=split(x0,th,R,fh,n||1),pl={[a]:X,p4:[x0,H-kh,R,kh]};f.forEach((_,k)=>pl[fp[k]]=fs[k]);
      return{pl,clock:['p4',[x0+R-330,H-kh,330,kh],'sm'],tick:['p4',[x0,H-kh,R-330,kh]],html:photo(im,P)+box(X,a,head(v)+body(v),'tx in')+facts(f,fs,fp)}},
    doctor(v){
      const [a,b,c]=roles(v.n),im=v.img,w=im?Math.min(900,Math.round(H*im.ar)):0,ih=im?Math.round(w/im.ar):0,R=W-w,qr=v.qr?300:0,has=v.handles.length||v.qr,hh=has?300:0,kh=190,th=H-hh-kh;
      const pl={[a]:[w,0,R,th],p4:[w,H-kh,R,kh]};if(has)pl[b]=[w,th,R-qr,hh];if(im&&ih<H)pl[c]=[0,ih,w,H-ih];
      return{pl,clock:['p4',[W-330,H-kh,330,kh],'sm'],tick:['p4',[w,H-kh,R-330,kh]],
        html:(im?photo(im,[0,0,w,ih]):'')+box([w,0,R,th],a,head(v)+body(v),'tx in')+(has?box([w,th,R-qr,hh],b,`<div class="hn" data-fit="col">${v.cta?`<p>${esc(v.cta)}</p>`:''}${v.handles.map(h=>`<b>${esc(h.t)}</b>`).join('')}</div>`,'in'):'')+(qr?`<div class="b qrb" style="left:${W-qr}px;top:${th}px;width:${qr}px;height:${hh}px"><div class="qr" data-qr="${esc(v.qr)}"></div></div>`:'')}},
    /* önce/sonra: solda dar renk sütunu, sağda açık zeminde kırpılmamış fotoğraf */
    case(v){
      const [a,b]=roles(v.n);
      return{pl:{[a]:[0,0,480,590],[b]:[0,590,480,225],p5:[0,815,480,265],p4:[480,0,1440,1080]},clock:[b,[0,590,480,225],'sm l'],tick:['p5',[0,815,480,265],'sm'],
        html:box([0,0,480,590],a,`${head(v)}<div class="bd" data-fit="col"><p>${v.tags.map(esc).join('<br>')}</p></div>`,'tx nar in')+box([480,0,1440,1080],'p4',`<div class="st" style="left:64px;top:56px">${photoRow(v.cells,1312,900)}</div><div class="nt">${esc(v.note)}</div>`)}},
    rows(v,cap,note){
      const [a,b,c]=roles(v.n),t=210;
      return{pl:{[a]:[0,0,880,t],p5:[880,0,690,t],[b]:[1570,0,350,t],p4:[0,t,W,H-t]},clock:[b,[1570,0,350,t],'sm'],tick:['p5',[880,0,690,t],'sm'],
        html:box([0,0,880,t],a,head(v),'tx low in')+box([0,t,W,H-t],'p4',`<div class="st" style="left:64px;top:48px">${photoRow(v.cells,W-128,H-t-(note?130:96),{lab:58,cap:64,side:54})}</div>${note?`<div class="nt">${esc(note)}</div>`:''}`)}},
    casewall(v){return L.rows(v,1,T('consent'))},
    strip(v){return L.rows(v)},
    gallery(v){
      const [a,b]=roles(v.n),s=v.pool.reduce((n,m)=>n+m.ar,0),h=Math.min(870,Math.round(W/s)),t=H-h,w=Math.round(h*s),x0=Math.round((W-w)/2);let x=x0;
      const pics=v.pool.map((m,k)=>{const cw=k===v.pool.length-1?x0+w-x:Math.round(h*m.ar),r=[x,t,cw,h];x+=cw;return photo(m,r,'cov')}).join('');
      return{pl:{[a]:[0,0,1000,t],p4:[1000,0,540,t],[b]:[1540,0,380,t],p5:[0,t,W,h]},clock:[b,[1540,0,380,t],'sm'],tick:['p4',[1000,0,540,t],'sm'],html:box([0,0,1000,t],a,head(v)+(t>330?body(v):''),'tx low in')+pics}},
    /* foto ve video: gerçek oranında, kalan alan renk bloklarına kalır */
    frame(v,m,cls){
      const [a,b,c]=roles(v.n),t=v.title||v.kicker;let h=t?870:1080,w=Math.round(h*m.ar);
      const tag=r=>m.vid?`<div class="b pic" style="left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px"><video class="${cls} con" src="${esc(m.src)}" playsinline preload="auto"${cls==='vid'?'':' muted loop'}></video></div>`:photo(m,r);
      if(w>W){w=W;h=Math.round(W/m.ar)}
      const R=W-w;
      if(R>=520){ /* dik */
        h=H;w=Math.min(W-520,Math.round(H*m.ar));const Q=W-w;
        return{pl:{[a]:[w,0,Q,600],[b]:[w,600,Q,240],p4:[w,840,Q,240],p5:[0,0,w,H]},clock:[b,[w,600,Q,240],'sm l'],tick:['p4',[w,840,Q,240]],html:tag([0,0,w,H])+box([w,0,Q,600],a,t?head(v)+body(v):`<div class="mid">${brandLogos(light(a))}</div>`,'tx in')}}
      if(!t&&R<150)return{pl:{p5:[0,0,W,H]},html:tag([0,0,W,H])};
      if(!t)return{pl:{p5:[0,0,w,H],[a]:[w,0,R,330],p4:[w,330,R,750]},clock:[a,[w,0,R,330],R<380?'sm xs':'sm'],tick:['p4',[w,330,R,750],'sm'],html:tag([0,0,w,H])};
      const y=H-h;
      return{pl:{p5:[0,0,w,h],[c]:[w,0,R,h],[a]:[0,h,1000,y],p4:[1000,h,560,y],[b]:[1560,h,360,y]},clock:[b,[1560,h,360,y],'sm'],tick:['p4',[1000,h,560,y],'sm'],html:tag([0,0,w,h])+box([0,h,1000,y],a,head(v),'tx low in')}},
    photo(v){return L.frame(v,v.img,'')},
    video(v){return L.frame(v,v.video,'vid')},
    news(v){
      const [a,b,c]=roles(v.n+1),N=v.news,meta=x=>`${esc(x.cat)}, ${esc(x.ago)}`,x0=N.length>1?1460:1500,R=W-x0,side=N.slice(1),t=270,sh=side.length?(H-t)/side.length:0,sp=[c,b];
      const pl={[a]:[0,0,x0,H],p4:[x0,0,R,side.length?t:H]};side.forEach((_,k)=>pl[sp[k]]=[x0,t+sh*k,R,sh]);
      return{pl,clock:['p4',[x0,0,R,t],'sm l'],html:box([0,0,x0,H],a,`<div class="k">${meta(N[0])}<i>${esc(N[0].src)}</i></div><div class="hd nw" data-fit="news"><h1>${esc(N[0].t)}</h1></div>`,'tx in')
        +side.map((x,k)=>box([x0,t+sh*k,R,sh],sp[k],`<div class="ns" data-fit="news"><b>${esc(x.t)}</b></div><span class="nm">${meta(x)}</span>`,'tx in')).join('')}},
    weather(v){
      const x=v.wx,[a,b]=x.night?['p5','p2']:({sun:['p2','p1'],partly:['p3','p2'],cloud:['p3','p2'],fog:['p3','p2'],rain:['p3','p1'],snow:['p3','p1'],storm:['p5','p2']})[x.kind];
      const list=a==='p5'?'p3':'p5';
      return{pl:{[a]:[0,0,1200,H],p4:[1200,0,720,330],[list]:[1200,330,720,750]},clock:['p4',[1200,0,720,330]],
        html:box([0,0,1200,H],a,`${sky(x)}<div class="wt tn">${x.now}°</div><div class="wc" data-fit="top">${esc(x.cond)}<br><span>${esc([x.city,T('feel')(x.feels)].filter(Boolean).join(' · '))}</span></div>`,'in')
          +box([1200,330,720,750],list,`<div class="wd">${x.days.map(d=>`<div><span>${esc(d.d)}</span><i class="tn">${d.lo}°</i><b class="tn">${d.hi}°</b></div>`).join('')}</div>`,'in')}}};
  L.announce=L.treatment=L.procedure;

  /* hava çizimi: gerçek duruma göre */
  function sky(x){
    const C='var(--p4)',O=x.night?'var(--p2)':'var(--p1)',I='currentColor';
    const cloud=(dx,dy,s,f=C)=>`<g transform="translate(${dx} ${dy}) scale(${s})" fill="${f}"><circle cx="190" cy="150" r="150"/><circle cx="360" cy="190" r="110"/><circle cx="60" cy="210" r="90"/><rect x="60" y="190" width="300" height="110"/></g>`;
    const orb=(cx,cy,r)=>x.night?`<path d="M${cx+r*.35} ${cy-r}a${r} ${r} 0 1 0 ${r*.62} ${r*1.5}a${r*.86} ${r*.86} 0 0 1 ${-r*.62} ${-r*1.5}z" fill="${O}"/>`:`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${O}"/>`;
    const drops=(n,len)=>`<g class="fall" stroke="${I}" stroke-width="20" stroke-linecap="round">${Array.from({length:n},(_,k)=>`<path d="M${800+k%4*95-(k>3?46:0)} ${470+(k>3?120:0)}l${-len*.34} ${len}"/>`).join('')}</g>`;
    const flakes=`<g class="fall" fill="${C}">${Array.from({length:9},(_,k)=>`<circle cx="${770+k%5*88+(k>4?44:0)}" cy="${490+(k>4?105:0)}" r="${k%2?17:24}"/>`).join('')}</g>`;
    const K={sun:orb(850,330,230),partly:orb(980,240,170)+cloud(600,190,1),cloud:cloud(760,90,.85,'rgba(255,255,255,.45)')+cloud(580,190,1.1),fog:cloud(640,90,1)+`<g stroke="${I}" stroke-width="20" stroke-linecap="round"><path d="M650 480h420M730 545h400M650 610h330"/></g>`,rain:cloud(650,110,1.1)+drops(8,78),snow:cloud(650,110,1.1)+flakes,storm:cloud(640,120,1.1)+`<path d="M900 470l-90 140h80l-46 120 150-170h-84l54-90z" fill="var(--p2)"/>`+drops(3,60)};
    return `<svg class="sky" width="1200" height="1080" viewBox="0 0 1200 1080">${K[x.kind]}</svg>`}

  return{
    name:{tr:'Renk alanları',en:'Colour blocks'},
    palettes:[
      {id:'mercan',name:'Mercan',c:{p1:'#ff6a3d',p2:'#ffd64f',p3:'#a8d3f5',p4:'#f6f1e6',p5:'#15130e'}},
      {id:'deniz',name:'Deniz',c:{p1:'#2b62f0',p2:'#b9f0d3',p3:'#ffc7a8',p4:'#f3f4ee',p5:'#0d1a33'}},
      {id:'adacayi',name:'Adaçayı',c:{p1:'#1f6b52',p2:'#f2c14e',p3:'#c4dcc6',p4:'#f5f2e8',p5:'#12211b'}},
      {id:'kiraz',name:'Kiraz',c:{p1:'#d92c55',p2:'#ffb8c6',p3:'#ffe08a',p4:'#faf2ee',p5:'#2a0f18'}}],
    brand:(c,own)=>({p1:own,p2:mix(own,'#ffffff',.55),p3:mix(own,'#ffffff',.8),p4:'#f7f5f0',p5:mix(own,'#0c0c0c',.82)}),
    ground:()=>['p1','p2','p3','p4','p5'].map(p=>`<div class="pl" data-p="${p}" style="background:var(--${p})"></div>`).join(''),
    chrome:()=>`<div class="ck"><b data-clock></b><span data-date></span><i data-temp></i></div><div class="tk" data-tk></div>`,
    render(v){now=(L[v.type]||L.procedure)(v);return now.html},
    place(v){
      const g=v&&now?now:{pl:{p5:[0,0,W,H]}};
      $$('#ground .pl').forEach(e=>{const r=g.pl[e.dataset.p],big=r&&(r[2]*r[3])>9e5;
        if(r){e.style.transform=`translate(${r[0]}px,${r[1]}px) scale(${(r[2]+(r[0]+r[2]<W?1:0))/100},${(r[3]+(r[1]+r[3]<H?1:0))/100})`;e._r=r}
        else if(e._r)e.style.transform=`translate(${e._r[0]+e._r[2]/2}px,${e._r[1]+e._r[3]/2}px) scale(0,0)`;else e.style.transform='scale(0,0)'});
      const put=(el,d)=>{el.style.display=d?'':'none';if(!d)return;const [p,r,c='']=d,key=JSON.stringify(d);if(el._k!==key){el._k=key;el.classList.add('mv');el.className=el.className.replace(/ (sm|xs|l|tr)\b/g,'')+(c?' '+c:'');Object.assign(el.style,{left:r[0]+'px',top:r[1]+'px',width:r[2]+'px',height:r[3]+'px',color:`var(--on-${p})`});el.offsetWidth;el.classList.remove('mv')}};
      put($('.ck'),g.clock);put($('.tk'),g.tick)}}})();

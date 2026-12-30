(() => {
  'use strict';
  if(window.top!==window || window.__onePlayer)return;
  let mode='', output=null, artwork='', lastCover='', owner=null, lastThumb='', style, sheet, lastSent='';
  const videoCSS = [
    'html,body { background:black!important; margin:0!important; overflow:hidden!important; width:100%!important;height:100%!important }',
    'body * { visibility:hidden!important; pointer-events:none!important }',
    '[data-one-parent] { transform:none!important; translate:none!important; filter:none!important; perspective:none!important; clip-path:none!important; contain:none!important; opacity:1!important; overflow:visible!important; content-visibility:visible!important; isolation:auto!important; z-index:auto!important; transition:none!important; animation:none!important }',
    'html[data-one-parent],body[data-one-parent] { overflow:hidden!important;scrollbar-width:none!important }',
    'body video[data-one-video] { display:block!important;visibility:visible!important;position:fixed!important;inset:0!important; width:100vw!important; height:100vh!important; min-width:0!important; min-height:0!important; max-width:none!important;max-height:none!important; object-fit:contain!important; transform:none!important; margin:0!important; padding:0!important; z-index:2147483647!important; background:black!important; pointer-events:auto!important }'
  ].join('\n');
  const parents=[];
  function resetVideo(){
    output?.removeAttribute('data-one-video');
    for(const element of parents)element.removeAttribute('data-one-parent');
    parents.length=0;
    if(sheet)document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet);
    style?.remove();
    sheet=style=null;
  }
  function showVideo(media){
    resetVideo();
    for(let p=media.parentElement;p;p=p.parentElement){
      p.setAttribute('data-one-parent','');parents.push(p);
    }
    media.setAttribute('data-one-video','');
    try{
      sheet=new CSSStyleSheet();
      sheet.replaceSync(videoCSS);
      document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
    }catch{
      sheet=null;style=document.createElement('style');style.textContent=videoCSS;
      document.documentElement.append(style);
    }
  }
  function choose(videoOnly){
    const nodes=[...document.querySelectorAll(videoOnly?'video':'audio,video')];
    let score=-Infinity, choice=null;
    for(const m of nodes){
      if(!m.currentSrc && !m.srcObject && !m.readyState)continue;
      const area=m.clientWidth*m.clientHeight;
      const weight=(!m.paused&&!m.ended?1e9:0) + (!m.muted&&m.volume>0?1e7:0) +
        ((m.currentTime>0&&!m.ended)?1e6:0) + (m===output?1e5:0) + Math.min(area,999999);
      if(weight>score){choice=m;score=weight;}
    }
    return choice;
  }
  // Artwork is rasterized inside the page. Only a small JPEG can enter the browser UI.
  function thumbnail(item){
    const w=item.naturalWidth||item.videoWidth, h=item.naturalHeight||item.videoHeight;
    if(!w||!h)return '';
    try{
      const canvas=document.createElement('canvas'),size=Math.min(w,h);
      canvas.width=canvas.height=150;
      canvas.getContext('2d').drawImage(item,(w-size)/2,(h-size)/2,size,size,0,0,150,150);
      return canvas.toDataURL('image/jpeg',.82);
    }catch{return '';}
  }
  function updateArt(media,metadata,title){
    const art=metadata?.artwork||[];
    const source=art.find(a=>parseInt(a.sizes)>=144)?.src || art[0]?.src || media.poster ||
      document.querySelector('meta[property="og:image"]')?.content || '';
    const key=source+'|'+title;
    if(owner===media&&lastCover===key&&artwork)return;
    if(owner===media&&lastCover===key&&lastThumb===media.currentSrc)return;
    owner=media;lastCover=key;lastThumb=media.currentSrc;
    artwork=thumbnail(media);
    if(!source)return;
    try{
      const url=new URL(source,document.baseURI);
      if(!['https:','http:','data:','blob:'].includes(url.protocol))return;
      const image=new Image();
      image.referrerPolicy='no-referrer';
      image.crossOrigin='anonymous';
      image.onload=()=>{
        if(mode==='music'&&lastCover===key&&owner===media)artwork=thumbnail(image)||artwork;
      };
      image.src=url.href;
    }catch{}
  }
  function stop(){
    resetVideo();
    mode='';artwork=lastCover=lastSent=lastThumb='';output=owner=null;
  }
  function control(action,ratio){
    if(action==='restore'){stop();return null;}
    if(action==='pip'||action==='music'){
      if(!choose(action==='pip'))return null;
      stop();mode=action;
    }
    // Android can keep the volume slider open briefly after expanding the window.
    if(!mode&&action!=='volume')return null;
    let media=output;
    if(!media?.isConnected || media.ended || media.paused)media=choose(mode==='pip');
    if(!media)return null;
    if(mode&&output!==media){
      if(mode==='pip')showVideo(media);
      output=media;
    }
    const duration=Number.isFinite(media.duration)?media.duration:0;
    try{
      if(action==='volume'&&Number.isFinite(ratio)){
        const level=Math.max(0,Math.min(1,ratio));
        // Muting at the minimum preserves the last audible level for the speaker button.
        if(level>0)media.volume=level;
        media.muted=level===0;
      }else if(action==='mute'){
        const silent=media.muted||media.volume===0;
        if(silent&&media.volume===0)media.volume=.5;
        media.muted=!silent;
      }else if(action==='play'){
        if(media.paused||media.ended)media.play().catch(()=>{});
        else media.pause();
      } else if(action==='seek'&&duration&&Number.isFinite(ratio)){
        media.currentTime=Math.max(0,Math.min(1,ratio))*duration;
      } else if(action==='prev'||action==='next'){
        const back=action==='prev';
        const player=media.closest('.html5-video-player')||document;
        const selector=back?'.ytp-prev-button,button[aria-label="Previous track" i]':'.ytp-next-button,button[aria-label="Next track" i]';
        const button=player.querySelector(selector);
        if(button&&!button.disabled&&button.getAttribute('aria-disabled')!=='true'&&button.getClientRects().length)button.click();
        else if(media.seekable.length)media.currentTime=Math.max(media.seekable.start(0),Math.min(media.seekable.end(media.seekable.length-1),media.currentTime+(back?-10:10)));
      }
    }catch{}
    if(!mode)return null;
    const meta=navigator.mediaSession?.metadata;
    const title=(meta?.title||document.title||'Now playing').slice(0,180);
    if(mode==='music')updateArt(media,meta,title);
    const info={playing:!media.paused&&!media.ended,volume:media.volume,muted:media.muted,title,artist:(meta?.artist||location.hostname).slice(0,120),
      position:media.currentTime||0,duration,aspect:media.videoHeight?media.videoWidth/media.videoHeight:16/9};
    if(lastSent!==artwork){info.cover=artwork;lastSent=artwork;}
    return info;
  }
  window.addEventListener('pagehide',stop);
  Object.defineProperty(window,'__onePlayer',{value:control});
})();

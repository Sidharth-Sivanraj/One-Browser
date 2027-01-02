(() => {
  'use strict';
  if(window.top!==window || window.__onePlayer)return;
  let mode='', output=null, artwork='', lastCover='', owner=null, lastThumb='', style, sheet, lastSent='';
  let entering=null,needsTap=false,videoFrame=null;
  let inlineVideo=null,autoSession=0,changingTrack=null;
  // Sites can expose a playlist only through their media keys. Keep the
  // registered commands available to PiP without replacing the site's handler.
  const session=navigator.mediaSession,tracks=new Map();
  if(session?.setActionHandler)try{
    const register=session.setActionHandler;
    session.setActionHandler=function(action,handler){
      const result=register.apply(this,arguments);
      if(this===session&&(action==='nexttrack'||action==='previoustrack')){
        if(typeof handler==='function')tracks.set(action,handler);
        else tracks.delete(action);
      }
      return result;
    };
  }catch{}
  const videoCSS = [
    'html,body { background:black!important; margin:0!important; overflow:hidden!important; width:100%!important;height:100%!important }',
    'body * { visibility:hidden!important; pointer-events:none!important }',
    '[data-one-parent] { transform:none!important; translate:none!important; filter:none!important; perspective:none!important; clip-path:none!important; contain:none!important; opacity:1!important; overflow:visible!important; content-visibility:visible!important; isolation:auto!important; z-index:auto!important; transition:none!important; animation:none!important }',
    'html[data-one-parent],body[data-one-parent] { overflow:hidden!important;scrollbar-width:none!important }',
    'body video[data-one-video] { display:block!important;visibility:visible!important;position:fixed!important;inset:0!important; width:100vw!important; height:100vh!important; min-width:0!important; min-height:0!important; max-width:none!important;max-height:none!important; object-fit:contain!important; transform:none!important; margin:0!important; padding:0!important; z-index:2147483647!important; background:black!important; pointer-events:auto!important }',
    'video[data-one-video="android"]::-webkit-media-controls { display:none!important }'
  ].join('\n');
  const parents=[];
  function resetVideo(){
    videoFrame=null;
    output?.removeAttribute('data-one-video');
    for(const element of parents)element.removeAttribute('data-one-parent');
    parents.length=0;
    if(sheet)document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet);
    style?.remove();
    sheet=style=null;
  }
  // Keep YouTube's player and all its ancestors in their normal layout.
  // Android can frame the existing video without hiding or moving the player.
  function youtubeFrame(media){
    if(!/(^|\.)youtube(?:-nocookie)?\.com$/i.test(location.hostname)&&
       !media.closest?.('#movie_player.html5-video-player'))return null;
    const viewport=window.visualViewport;
    const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight;
    const rect=media.getBoundingClientRect();
    const x=rect.left-(viewport?.offsetLeft||0),y=rect.top-(viewport?.offsetTop||0);
    // A scrolled-off or clipped video still needs the usual fullscreen CSS.
    if(!width||!height||rect.width<32||rect.height<32||x< -1||y< -1||
       x+rect.width>width+1||y+rect.height>height+1)return null;
    return [x/width,y/height,(x+rect.width)/width,(y+rect.height)/height];
  }
  function showVideo(media,android){
    resetVideo();
    if(android)videoFrame=youtubeFrame(media);
    if(videoFrame){
      media.setAttribute('data-one-video','android');
      return;
    }
    for(let p=media.parentElement;p;p=p.parentElement){
      p.setAttribute('data-one-parent','');parents.push(p);
    }
    media.setAttribute('data-one-video',android?'android':'');
    try{
      sheet=new CSSStyleSheet();
      sheet.replaceSync(videoCSS);
      document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
    }catch{
      sheet=null;style=document.createElement('style');style.textContent=videoCSS;
      document.documentElement.append(style);
    }
  }
  function changeTrack(media,back){
    const action=back?'previoustrack':'nexttrack';
    const handler=tracks.get(action);
    if(handler)try{
      Promise.resolve(handler({action})).catch(()=>{});
      return true;
    }catch{}
    // Match transport controls only. A generic Next link could be a page
    // navigation, form submission or an ad.
    const player=media.closest?.('.html5-video-player,ytmusic-player-bar,.video-js,.plyr,[data-media-player]');
    const word=back?'Previous':'Next';
    const selector=[back?'.ytp-prev-button':'.ytp-next-button',
      'button[aria-label="'+word+' track" i]','button[aria-label="'+word+' video" i]',
      'button[aria-label="'+word+' song" i]','button[title="'+word+' track" i]',
      '[role="button"][aria-label="'+word+' video" i]',
      '[data-testid="control-button-'+(back?'skip-back':'skip-forward')+'"]'];
    if(!back)selector.push('button[aria-label="Play next" i]','button[aria-label="Play next video" i]');
    const scoped=selector.concat(['button[aria-label="'+word+'" i]','button[title="'+word+'" i]']);
    for(const root of [player,document]){
      if(!root)continue;
      const controls=root.querySelectorAll((root===player?scoped:selector).join(','));
      for(const button of controls){
        if(button===media||!button.getClientRects?.().length||button.disabled||
           button.closest('form,[inert],[disabled],[aria-disabled="true"],.ytp-ad-player-overlay'))continue;
        button.click();
        return true;
      }
    }
    if(/(^|\.)youtube(?:-nocookie)?\.com$/i.test(location.hostname)){
      const api=player||document.querySelector('#movie_player');
      const method=back?'previousVideo':'nextVideo';
      if(typeof api?.[method]==='function'){api[method]();return true;}
    }
    return false;
  }
  function videoKey(){
    if(!/(^|\.)youtube(?:-nocookie)?\.com$/i.test(location.hostname))return '';
    return (location.search||'').match(/[?&]v=([^&]+)/)?.[1]||location.pathname;
  }
  function autoCandidate(m){
    if(m.paused||m.ended||m.error||m.seeking||m.readyState<2||!m.videoWidth||!m.videoHeight||
       !m.isConnected||m.closest?.('.ad-showing,.ad-interrupting,.video-ads,[hidden],[inert]'))return false;
    const box=m.getBoundingClientRect();
    if(!box.width||!box.height||box.right<=0||box.bottom<=0||box.left>=window.innerWidth||box.top>=window.innerHeight)return false;
    if(m.checkVisibility)return m.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
    const style=getComputedStyle(m);
    return style.visibility==='visible'&&style.opacity!=='0';
  }
  function choose(videoOnly,automatic=false){
    const nodes=[...document.querySelectorAll(videoOnly?'video':'audio,video')];
    let score=-Infinity, choice=null;
    for(const m of nodes){
      if(!m.currentSrc && !m.srcObject && !m.readyState)continue;
      if(automatic&&!autoCandidate(m))continue;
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
    entering=changingTrack=null;needsTap=false;
    resetVideo();
    mode='';artwork=lastCover=lastSent=lastThumb='';output=owner=null;
  }
  // A system PiP button isn't a tap inside the document. If WebView needs
  // that gesture, show the next step instead of retrying playback in a loop.
  function resumeAndroid(media){
    const src=media.currentSrc,stream=media.srcObject;
    media.play().catch(error=>{
      if(error.name==='NotAllowedError'&&output===media&&media.isConnected&&media.paused&&
         media.currentSrc===src&&media.srcObject===stream)needsTap=true;
    });
  }
  // Android focus and the page's resize handlers can pause independently.
  // Only respond to pause events during the short entry window.
  window.addEventListener('pause',event=>{
    const pending=entering;
    if(!videoFrame||!pending?.pinned||pending.media!==event.target||!pending.media.paused||needsTap)return;
    const attempt=pending.attempts;
    // Several resize callbacks can arrive during one Android animation.
    // Let the burst finish before spending the last recovery attempt.
    const delay=Math.min(attempt?1000:450,Math.max(0,pending.until-Date.now()-100));
    setTimeout(()=>{
      if(entering===pending&&pending.attempts===attempt&&pending.media.paused&&!needsTap)
        control('pinned',null,true);
    },delay);
  },true);
  // On a busy device the Android PiP callback can arrive before WebView has
  // resized the document. Finish that same check after the page's resize
  // handlers, even if one of them pauses the video.
  window.addEventListener('resize',()=>{
    const pending=entering;
    if(!pending||videoFrame||mode!=='pip'||(window.innerWidth>=pending.width&&window.innerHeight>=pending.height))return;
    pending.resized=true;
    if(pending.pinned)requestAnimationFrame(()=>{
      if(entering===pending)control('pinned',null,true);
    });
  });
  function control(action,ratio,android=false){
    if(action==='cancelAuto'){if(autoSession)stop();return null;}
    if(['pause','play','resume','next','prev'].includes(action))changingTrack=null;
    if(action==='restore'){
      // Expanding the player opts this item out, even across pause/resume.
      // A different item in the same single-page app can still open in PiP.
      if(output)inlineVideo={media:output,src:output.currentSrc,stream:output.srcObject,key:videoKey(),
        session:ratio||autoSession};
      stop();return null;
    }
    const automatic=action==='autopip';
    if(automatic){
      if(!ratio||mode||document.hidden||document.fullscreenElement||document.pictureInPictureElement||
          document.getElementById('one-browser-article'))return null;
      action='pip';
    }
    let first;
    if(action==='pip'||action==='music'){
      first=choose(action==='pip',automatic);
      if(!first)return null;
      if(automatic&&inlineVideo?.session===ratio&&inlineVideo.media===first&&
         inlineVideo.src===first.currentSrc&&inlineVideo.stream===first.srcObject&&inlineVideo.key===videoKey())return null;
      inlineVideo=null;
      autoSession=automatic?ratio:0;
      stop();mode=action;
      if(android&&!first.paused&&!first.ended){
        entering={media:first,src:first.currentSrc,stream:first.srcObject,url:location.href,
          width:window.innerWidth,height:window.innerHeight,until:Date.now()+15000};
      }
    }
    // Android can keep the volume slider open briefly after expanding the window.
    if(!mode&&action!=='volume')return null;
    if(entering&&(!entering.media.isConnected||entering.media.ended||entering.media.error||
       entering.media.currentSrc!==entering.src||entering.media.srcObject!==entering.stream||
       location.href!==entering.url||Date.now()>entering.until))entering=null;
    let media=first||entering?.media||output;
    if(!entering&&(!media?.isConnected||media.ended||media.paused))media=choose(mode==='pip');
    // Android sends one 'pinned' event after PiP entry. Never force playback
    // from a recurring state poll or after a transport action from the user.
    const recover=action==='pinned'&&entering&&media.paused&&!document.hidden&&!media.seeking&&!needsTap;
    if(action==='pinned'&&entering&&videoFrame&&(recover||!media.paused)){
      if(!entering.pinned){
        entering.until=Math.min(entering.until,Date.now()+3000);
        entering.attempts=0;
        entering.pinned=true;
      }
      if(recover&&++entering.attempts>=2)entering=null;
    }else if(action==='pinned'&&entering&&mode==='pip'&&!media.paused&&!entering.resized){
      entering.pinned=true;
    }else if(action!=='state'&&action!=='pip'&&action!=='music')entering=null;
    if(!media)return null;
    if(mode&&output!==media){
      needsTap=false;
      if(mode==='pip')showVideo(media,android);
      output=media;
    }
    const duration=Number.isFinite(media.duration)?media.duration:0;
    let noNext=false;
    try{
      if(action==='volume'&&Number.isFinite(ratio)){
        const level=Math.max(0,Math.min(1,ratio));
        const unmuting=android&&level>0&&media.muted&&!media.paused&&!media.ended;
        // Muting at the minimum preserves the last audible level for the speaker button.
        if(level>0)media.volume=level;
        media.muted=level===0;
        // WebView can synchronously pause muted autoplay on an external unmute.
        if(unmuting&&media.paused)resumeAndroid(media);
      }else if(action==='mute'){
        const silent=media.muted||media.volume===0;
        if(silent&&media.volume===0)media.volume=.5;
        media.muted=!silent;
      }else if(recover||action==='resume'){
        if(media.paused||media.ended)resumeAndroid(media);
      }else if(action==='pause'){
        media.pause();
      }else if(action==='play'){
        if(media.paused||media.ended)media.play().catch(()=>{});
        else media.pause();
      } else if(action==='seek'&&duration&&Number.isFinite(ratio)){
        media.currentTime=Math.max(0,Math.min(1,ratio))*duration;
      }else if(action==='afterTrack'&&changingTrack){
        // A system Next tap can switch the source asynchronously. Only
        // resume the new item, once, and never override a later Pause.
        const prior=changingTrack;
        if(Date.now()>prior.until)changingTrack=null;
        else if(prior.media!==media||prior.src!==media.currentSrc||prior.stream!==media.srcObject||prior.key!==videoKey()){
          changingTrack=null;
          if(media.paused&&!media.ended&&!media.error&&media.isConnected&&!document.hidden)resumeAndroid(media);
        }
      } else if(action==='prev'||action==='next'){
        const back=action==='prev';
        const prior={media,src:media.currentSrc,stream:media.srcObject,key:videoKey(),until:Date.now()+3500};
        if(!changeTrack(media,back)){
          if(back&&media.seekable?.length)media.currentTime=Math.max(media.seekable.start(0),media.currentTime-10);
          else if(!back)noNext=true;
        }else if(android)changingTrack=prior;
      }
    }catch{if(action==='next')noNext=true;}
    if(!mode)return null;
    const meta=navigator.mediaSession?.metadata;
    const title=(meta?.title||document.title||'Now playing').slice(0,180);
    if(mode==='music')updateArt(media,meta,title);
    const info={playing:!media.paused&&!media.ended,volume:media.volume,muted:media.muted,title,artist:(meta?.artist||location.hostname).slice(0,120),
      position:media.currentTime||0,duration,aspect:media.videoHeight?media.videoWidth/media.videoHeight:16/9};
    if(info.playing)needsTap=false;
    if(noNext)info.noNext=true;
    if(videoFrame)info.frame=videoFrame;
    if(needsTap)info.needsTap=true;
    if(lastSent!==artwork){info.cover=artwork;lastSent=artwork;}
    return info;
  }
  window.addEventListener('pagehide',stop);
  Object.defineProperty(window,'__onePlayer',{value:control});
})();

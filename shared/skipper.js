(() => {
  'use strict';
  const initial=/*oneSkipMask*/7;
  if(window.__oneSkipConfig){window.__oneSkipConfig(initial);return;}
  const site=name=>location.hostname===name||location.hostname.endsWith('.'+name);
  const youtube=site('youtube.com')||site('youtube-nocookie.com'),twitch=site('twitch.tv');
  const AD=1, INTRO=2, SPONSOR=4;
  const ytAd='.html5-video-player.ad-showing,.html5-video-player.ad-interrupting,#movie_player.ad-showing,.ad-showing#player';
  const ytSkip=['.ytp-skip-ad-button','.ytp-ad-skip-button-modern','.ytp-ad-skip-button',
    '.ytp-ad-skip-button-slot button','.ytp-skip-ad-button__text','.ytp-ad-skip-button-container button',
    'ytm-skip-ad-button-renderer button','.ytp-ad-skip-button-modest','.ytp-ad-skip-button-modern-container button',
    '.ytp-skip-ad-button-modern','.ytp-ad-skip-button-text','.ytp-ad-skip-button-slot [role="button"]',
    '.ytp-ad-skip-button-container [role="button"]','yt-skip-ad-button-view-model button',
    'button[aria-label^="Skip ad" i]','button[aria-label^="Skip commercial" i]'].join(',');
  const ytPlayer='#movie_player,.html5-video-player,ytd-player,ytm-player,#player-container-inner,#player';
  const ytSurface=ytPlayer+',.ytp-ad-player-overlay,.ytp-ad-player-overlay-layout';
  const ytButtons='button,[role="button"],[tabindex="0"]:not(#movie_player):not(.html5-video-player),yt-button-view-model,[class*="skip-button" i]';
  const ytMarker='.ytp-ad-player-overlay,.ytp-ad-player-overlay-layout,.ytp-ad-text,.ytp-ad-badge,.ytp-ad-preview-container,.ytp-ad-simple-ad-badge,.ytp-ad-player-overlay-ad-info-container,[aria-label="Sponsored" i]';
  const skipOnly=/^skip(?:\s*[»›⏭]+)?$/i;
  const playerSelector='#movie_player,.html5-video-player,ytm-player,.video-player,[data-a-target="video-player"],.video-js,.jwplayer,.plyr,.shaka-video-container,[data-video-player],[data-player],.player,[class~="video-container"]';
  const adControls=['.video-js.vjs-ad-playing .vjs-skip-button','.jwplayer.jw-flag-ads .jw-skip.jw-skippable',
    '.ima-ad-container .ima-ad-skip-button','.shaka-skip-ad-button','.vjs-skip-ads','.vjs-ad-skip-button',
    'button[data-action="skip-ad"]','button[data-testid="skip-ad"]','.ad-player .skip-ad','.ad-showing .skip-ad'].join(',');
  const adText=/^skip (?:this )?(?:ads?|advertisements?|commercials?)(?:\s*[»›⏭]+)?$/i;
  const skipText=/^skip (intro(?:duction)?|opening(?: credits)?|recap|previously on|sponsor(?:ed)?(?: segment| section| message|ship)?|paid promotion|ad read)$/i;
  const namedChapter=/^(?:intro(?:duction)?|opening(?: credits)?|recap|previously on|sponsor(?:ed)?(?: segment| section| message|ship| break)?|paid (?:promotion|partnership)|ad read|advertisement)(?:\s*[-–—:|].*|\s+by .*)?$/i;
  const clean=s=>String(s||'').replace(/[\u200b-\u200f\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
  const category=name=>/recap|previously on/i.test(name)?'recap':/intro|opening/i.test(name)?'intro':'sponsored segment';
  const flag=kind=>kind==='sponsored segment'?SPONSOR:INTRO;
  const label=b=>clean(b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent);
  let mask=0,timer,queued,watching,overlay,question,held,notice,chapterCache;
  let lastClick=0,lastButton,lastContent='',lastSeek='',lastNotice=0,repeatAfter=1200;
  const answers=new WeakMap();
  const seenMedia=new WeakMap();
  // Only touch explicit ad lists on a playable YouTube video. Leave formats,
  // chapters, access checks and all other site responses alone.
  function removeVideoAds(response){
    if(!(mask&AD)||!response?.videoDetails?.videoId||response.playabilityStatus?.status!=='OK')return;
    for(const key of ['adPlacements','adSlots','playerAds']){
      try{if(Array.isArray(response[key])&&response[key].length)response[key]=[];}catch{}
    }
  }
  function prepareYouTube(){
    const key='ytInitialPlayerResponse';
    try{
      const existing=Object.getOwnPropertyDescriptor(window,key);
      if(existing)removeVideoAds(existing.value);
      else if(mask&AD){
        // Return the property to normal as soon as the page supplies its initial data.
        Object.defineProperty(window,key,{configurable:true,enumerable:true,set(value){
          Object.defineProperty(window,key,{configurable:true,enumerable:true,writable:true,value});
          removeVideoAds(value);
        }});
      }
    }catch{}
    document.addEventListener('yt-page-data-fetched',event=>{
      removeVideoAds(event.detail?.pageData?.playerResponse);
    },true);
    document.addEventListener('ended',event=>{
      const media=event.target;
      if(!(mask&AD)||media.tagName!=='VIDEO'||!media.closest(ytAd))return;
      // The end card can be created after the video ends, in a different wrapper.
      // Reacquire the player and forget the previous ad's button debounce.
      lastButton=null;
      attachQuick();
      schedule();
    },true);
  }
  function usable(button){
    if(!button||button.disabled||button.closest('a[href],form,[inert],[aria-hidden="true"],[aria-disabled="true"],[disabled]'))return false;
    if(!button.getClientRects().length)return false;
    const style=getComputedStyle(button);
    return (style.visibility!=='hidden'||document.querySelector('video[data-one-video]'))&&style.opacity!=='0'&&style.display!=='none';
  }
  function hide(){
    clearTimeout(notice);
    overlay?.remove();overlay=question=null;
  }
  function box(media){
    hide();
    const root=document.fullscreenElement||document.documentElement;
    if(!root||root.tagName==='VIDEO')return null;
    overlay=document.createElement('div');
    overlay.setAttribute('data-one-skip-ui','');
    const r=media?.getBoundingClientRect?.();
    const b=r&&r.height>120&&r.bottom>150&&r.top<innerHeight ? Math.max(16,innerHeight-Math.min(r.bottom,innerHeight)+46) : 22;
    const x=r&&r.width>300 ? Math.max(12,Math.min(innerWidth-318,innerWidth-r.right+16)) : 12;
    overlay.style.cssText='all:initial!important;position:fixed!important;z-index:2147483647!important;bottom:'+Math.min(b,Math.max(8,innerHeight-125))+'px!important;right:'+x+'px!important;display:block!important;visibility:visible!important';
    const shadow=overlay.attachShadow({mode:'closed'});
    const card=document.createElement('div');
    card.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:10px;box-sizing:border-box;max-width:calc(100vw - 24px);background:#191924f7;border:1px solid #ffffff30;box-shadow:0 6px 25px #0004;color:white;padding:11px 14px;border-radius:17px;font:600 14px/1.35 system-ui,sans-serif;color-scheme:dark';
    shadow.append(card);root.append(overlay);
    return card;
  }
  function announce(media){
    if(!(mask&AD)||Date.now()-lastNotice<1000||document.hidden||question)return;
    lastNotice=Date.now();
    const card=box(media);
    if(!card)return;
    card.textContent='✓  Ad skipped';card.style.color='#87f2d4';
    card.setAttribute('role','status');overlay.style.pointerEvents='none';
    notice=setTimeout(hide,1300);
  }
  function ask(media,kind,key,valid,skip,end){
    if(!(mask&flag(kind))||question?.key===key&&question.media===media||answers.get(media)===key)return;
    if(document.hidden||media.hasAttribute?.('data-one-video')||!valid())return;
    const card=box(media);
    if(!card)return;
    card.style.flexDirection='column';card.style.alignItems='stretch';card.style.width='296px';
    card.setAttribute('role','group');card.setAttribute('aria-label','Auto-skipper');
    const line=document.createElement('div');
    line.textContent='Skip '+(kind==='sponsored segment'?'this ':'')+kind+'?';
    if(end){
      const seconds=Math.floor(end%60);
      const time=document.createElement('span');
      time.textContent='To '+Math.floor(end/60)+':'+String(seconds).padStart(2,'0');
      time.style.cssText='float:right;color:#bdb4d4;font-size:12px;font-weight:500';
      line.append(time);
    }
    const actions=document.createElement('div');
    actions.style.cssText='display:flex;gap:8px';
    question={media,key,valid};
    answers.set(media,key);
    for(const yes of [false,true]){
      const button=document.createElement('button');
      button.type='button';button.textContent=yes?'Skip':'Keep watching';
      button.style.cssText='border:0;border-radius:10px;cursor:pointer;min-height:36px;padding:7px 10px;font:600 13px system-ui;flex:1 0 auto;'+
        (yes?'color:#201a34;background:#ccbaff':'color:#f2efff;background:#ffffff14');
      button.addEventListener('click',event=>{
        event.stopPropagation();
        if(question?.key!==key||question.media!==media)return;
        hide();
        if(yes&&(mask&flag(kind))&&valid())skip();
      });
      actions.append(button);
    }
    card.append(line,actions);
    // No timeout or navigation ever grants consent.
    notice=setTimeout(hide,12000);
  }
  function automatic(button,media){
    if(!(mask&AD)||!usable(button))return false;
    for(const text of [label(button),clean(button.textContent)]){
      if(skipText.test(text)||/^(learn more|visit site|shop now|skip to .+|skip in \d+)/i.test(text))return false;
    }
    const now=Date.now();
    const same=button===lastButton;
    if(same&&now-lastClick<repeatAfter)return true;
    // A new button sometimes gets its handler just after it becomes visible.
    repeatAfter=youtube&&!same?100:1200;
    lastButton=button;lastClick=now;
    if(question)hide();
    button.click();
    if(repeatAfter===100)setTimeout(()=>{
      if(button!==lastButton||!(mask&AD))return;
      if(!button.isConnected||!usable(button)){lastButton=null;return;}
      const player=button.closest(ytPlayer);
      if(player)youtubeSkipControl(player,player.matches(ytAd));
    },110);
    setTimeout(()=>{
      if(!button.isConnected||!usable(button))announce(media);
    },350);
    return true;
  }
  function inSkipCorner(button){
    // Measure against the actual player even in theater mode or after a resize.
    // Only click the button itself, never arbitrary coordinates or the video.
    const area=button.closest(ytPlayer)?.getBoundingClientRect();
    if(!area||area.width<120||area.height<65)return false;
    const rect=button.getBoundingClientRect();
    if(rect.width<=0||rect.height<=0||rect.width>area.width*.5||rect.height>area.height*.5)return false;
    const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
    const dx=(x-area.left)/area.width,dy=(y-area.top)/area.height;
    if(dx<.62||dx>1||dy<.58||dy>1)return false;
    const top=document.elementFromPoint(x,y);
    return top===button||!!top&&button.contains(top);
  }
  function youtubeSkipControl(player,marked){
    const media=player.querySelector('video');
    for(const node of player.querySelectorAll(ytSkip)){
      const button=node.closest('button,[role="button"]')||node.querySelector?.('button,[role="button"]')||node;
      if(automatic(button,media))return true;
    }
    // Some full-card ads render outside the video node, without an ad-showing class.
    // Accept a plain Skip in the lower right, or elsewhere with ad evidence.
    for(const candidate of player.querySelectorAll(ytButtons)){
      const button=candidate.closest('button,[role="button"]')||candidate.querySelector?.('button,[role="button"]')||candidate;
      // Avoid forcing layout for every ordinary player button on every mutation.
      const text=clean(button.textContent);
      const name=label(button);
      if(skipText.test(name)||skipText.test(text))continue;
      if(!skipOnly.test(name)&&!skipOnly.test(text)&&!adText.test(name)&&!adText.test(text))continue;
      if(!usable(button))continue;
      const corner=skipOnly.test(name)&&(!text||skipOnly.test(text))&&inSkipCorner(button);
      const isAd=corner||marked||adText.test(name)||adText.test(text)||button.closest('.ytp-ad-skip-button-slot,.ytp-ad-player-overlay')||
        [...player.querySelectorAll(ytMarker)].some(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden')||
        /(?:^|\n)\s*Sponsored(?:\s*[·•ⓘ])?(?:\s*$|\s*\n)/i.test(player.innerText||'');
      if(isAd&&automatic(button,media))return true;
    }
    return false;
  }
  // Catch changes in the player before the next paint. Keep title, chapter and
  // page scans on their usual timer, away from the high-frequency player events.
  let quickRoot,quickFrame;
  function addedControl(change,selector){
    for(const node of change.addedNodes){
      if(node.nodeType===1&&(node.matches(selector)||node.querySelector(selector)))return true;
    }
    return false;
  }
  function checkQuick(){
    if((mask&AD)&&quickRoot?.isConnected)youtubeSkipControl(quickRoot,quickRoot.matches(ytAd));
  }
  const quick=youtube?new MutationObserver(records=>{
    if(!(mask&AD))return;
    if(!quickRoot){
      if(records.some(change=>addedControl(change,ytPlayer)))attachQuick();
      return;
    }
    if(!quickRoot.isConnected){attachQuick();return;}
    for(const change of records){
      const el=change.target.nodeType===3?change.target.parentElement:change.target;
      if(!el||!quickRoot.contains(el))continue;
      if(!el.closest(ytButtons)){
        if(change.type==='characterData')continue;
        if(change.type==='childList'&&!addedControl(change,ytButtons))continue;
        if(change.type==='attributes'&&!el.querySelector(ytButtons))continue;
      }
      checkQuick();
      break;
    }
  }):null;
  // An opacity transition can make a control clickable without another DOM mutation.
  if(youtube)for(const event of ['transitionstart','animationstart','transitionend','animationend']){
    document.addEventListener(event,e=>{
      if(!quickRoot?.contains(e.target)||quickFrame||!e.target.closest(ytButtons))return;
      quickFrame=requestAnimationFrame(()=>{quickFrame=0;checkQuick();});
    },true);
  }
  function attachQuick(){
    if(!quick)return;
    quick.disconnect();quickRoot=null;
    if(!(mask&AD))return;
    const root=document.querySelector(ytPlayer);
    if(!root){
      quick.observe(document,{childList:true,subtree:true});
      return;
    }
    quickRoot=root;
    quick.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:['disabled','aria-disabled','aria-hidden','hidden','class','style','aria-label','title','inert']});
    // Reattach if single-page navigation replaces the player or its parent.
    for(let p=root.parentNode;p;p=p.parentNode)quick.observe(p,{childList:true});
    checkQuick();
  }
  function youtubeBreak(){
    const player=document.querySelector(ytAd);
    if(mask&AD){
      if(player){
        watch(player);
        if(youtubeSkipControl(player,true))return true;
      }
      let previous;
      for(const surface of document.querySelectorAll(ytSurface)){
        // YouTube often nests five player wrappers around the same controls.
        if(surface===player||previous?.contains(surface)||player?.contains?.(surface))continue;
        previous=surface;
        if(!player&&!watching)watch(surface);
        if(youtubeSkipControl(surface,false))return true;
      }
    }
    if(!player){
      const normal=document.querySelector('video.html5-main-video');
      if(normal?.currentSrc&&normal.currentTime>0)lastContent=normal.currentSrc;
      lastSeek='';
      return false;
    }
    if(!(mask&AD))return true;
    const video=player.querySelector('video');
    // A button can replace the ad with the main video before ad-showing clears.
    if(Date.now()-lastClick<1800)return true;
    if(player.classList.contains('ad-showing')&&video&&video.currentSrc&&video.currentSrc!==lastContent&&
       video.currentSrc!==lastSeek&&video.duration>0&&video.duration<600&&video.seekable.length&&
       !video.paused&&!video.ended&&!video.seeking){
      try{
        // A seek to exactly duration can leave a replay frame while the player
        // waits for the last playback updates. Let the media clock finish normally.
        const tail=video.duration-.3,range=video.seekable.length-1;
        if(tail>video.currentTime+.1&&video.seekable.start(range)<=tail&&video.seekable.end(range)>=video.duration-.25){
          const source=video.currentSrc;
          video.currentTime=tail;
          lastSeek=source;
        }
      }catch{}
    }
    return true;
  }
  function restoreBreak(){
    if(!held)return;
    held.video.muted=held.muted;
    held.video.style.setProperty('opacity',held.opacity,held.priority);
    held=null;
  }
  function twitchBreak(){
    const button=document.querySelector('button[data-a-target="video-ad-skip-button"]');
    const marker=document.querySelector('[data-a-target="video-ad-label"],[data-a-target="video-ad-countdown"],[data-test-selector="ad-countdown"],[data-test-selector="ad-pod-countdown"]');
    const video=marker?.getClientRects().length&&marker.closest('[data-a-target="video-player"],.video-player')?.querySelector('video');
    if(held&&held.video!==video)restoreBreak();
    if(button&&automatic(button,video))return true;
    if(!video||!(mask&AD))return !!video;
    if(!held){
      held={video,muted:video.muted,opacity:video.style.opacity,priority:video.style.getPropertyPriority('opacity')};
      video.muted=true;video.style.setProperty('opacity','0','important');
    }
    return true;
  }
  function clock(s){
    if(!/^\d{1,3}:\d\d(?::\d\d)?$/.test(s))return NaN;
    return s.split(':').reduce((time,part)=>time*60+Number(part),0);
  }
  function markers(media){
    const now=Date.now();
    const source=media.currentSrc+'|'+location.pathname+location.search;
    if(chapterCache?.source===source&&chapterCache.media===media&&now-chapterCache.at<3000)return chapterCache.items;
    const items=[];
    const add=(start,title,end)=>{
      if(Number.isFinite(start)&&start>=0&&title)items.push({start,title:clean(title),end});
    };
    const chapters=navigator.mediaSession?.metadata?.chapterInfo;
    if(chapters)for(const ch of chapters)add(ch.startTime,ch.title);
    for(const tr of media.textTracks||[]){
      if(tr.kind!=='chapters')continue;
      if(tr.mode==='disabled')tr.mode='hidden';
      for(const cue of tr.cues||[])add(cue.startTime,cue.text,cue.endTime);
    }
    if(youtube){
      for(const row of document.querySelectorAll('ytd-macro-markers-list-item-renderer,ytm-macro-markers-list-item-renderer')){
        const time=row.querySelector('#time,.time,[class*="time"]');
        const title=row.querySelector('#details h4,#title,h4,[class*="title"]');
        if(time&&title)add(clock(clean(time.textContent)),title.textContent);
      }
      const description=document.querySelector('ytd-watch-metadata #description-inline-expander,ytm-expandable-video-description-body-renderer,#description-inline-expander');
      for(const line of (description?.innerText||'').split('\n').slice(0,400)){
        const match=line.match(/^\s*(\d{1,3}:\d\d(?::\d\d)?)\s*[-–—:|]?\s+(.+)$/);
        if(match)add(clock(match[1]),match[2]);
      }
    }
    items.sort((a,b)=>a.start-b.start);
    for(let i=0;i<items.length;i++){
      const item=items[i];
      if(!Number.isFinite(item.end))item.end=items.slice(i+1).find(n=>n.start>item.start)?.start;
    }
    chapterCache={media,source,at:now,items};
    return items;
  }
  function segments(media,container){
    const src=media.currentSrc,where=location.href;
    const same=()=>media.isConnected&&media.currentSrc===src&&where===location.href&&!media.ended;
    let id=seenMedia.get(media);
    if(!id||id.where!==where||id.src!==src){
      id={where,src};seenMedia.set(media,id);answers.delete(media);
    }
    for(const b of container.querySelectorAll('button,[role="button"]')){
      const text=label(b);
      if(adText.test(text)&&automatic(b,media))return;
      const m=skipText.exec(text);
      if(!m||!usable(b))continue;
      const kind=category(m[1]);
      const valid=()=>same()&&b.isConnected&&usable(b)&&label(b)===text;
      ask(media,kind,'button:'+kind,valid,()=>b.click());
      return;
    }
    if(!(mask&(INTRO|SPONSOR))||media.paused||!Number.isFinite(media.duration))return;
    for(const item of markers(media)){
      const {start,end,title}=item;
      if(!namedChapter.test(title)||!(end>start&&end<=media.duration)||media.currentTime<start||media.currentTime>=end-.25)continue;
      const valid=()=>same()&&media.currentTime>=start&&media.currentTime<end-.25&&end<=media.duration&&
        !(youtube&&document.querySelector(ytAd));
      ask(media,category(title),'chapter:'+start+':'+end,valid,()=>{media.currentTime=end;},end);
      return;
    }
  }
  function watch(container){
    if(watching===container)return;
    changes.disconnect();watching=container;
    if(container&&container!==document.body)changes.observe(container,{childList:true,subtree:true,attributes:true,
      attributeFilter:['disabled','hidden','aria-disabled','aria-label']});
  }
  function scan(){
    if(!mask)return;
    if(watching?.isConnected===false)watch(null);
    if(question&&!question.valid())hide();
    if((youtube&&youtubeBreak())||(twitch&&twitchBreak())){
      if(question)hide();
      return;
    }
    const videos=[...document.querySelectorAll('video,audio')];
    const media=videos.find(el=>!el.paused&&!el.ended&&!el.muted)||videos.find(el=>!el.paused&&!el.ended)||videos[0];
    if(!media)return;
    const container=media.closest(playerSelector)||media.parentElement;
    if(!container)return;
    watch(container);
    if(mask&AD){
      for(const el of container.querySelectorAll(adControls))if(automatic(el,media))return;
    }
    segments(media,container);
  }
  function schedule(){
    if(!mask||queued)return;
    queued=setTimeout(()=>{queued=null;scan();},120);
  }
  const changes=new MutationObserver(schedule);
  function start(){
    if(!timer&&mask)timer=setInterval(scan,850);
    schedule();
  }
  function configure(next){
    if(!Number.isInteger(next)||next<0||next>7)return;
    mask=next;
    hide();restoreBreak();chapterCache=null;
    attachQuick();
    if(!mask){
      clearInterval(timer);timer=null;changes.disconnect();watching=null;
    }else if(youtube||twitch||document.querySelector('video,audio'))start();
  }
  Object.defineProperty(window,'__oneSkipConfig',{value:configure});
  for(const event of ['loadedmetadata','playing','loadeddata','durationchange','seeked'])document.addEventListener(event,start,true);
  document.addEventListener('yt-navigate-finish',()=>{chapterCache=null;hide();attachQuick();start();});
  document.addEventListener('DOMContentLoaded',()=>{if(document.querySelector('video,audio'))start();},{once:true});
  window.addEventListener('pagehide',()=>{hide();restoreBreak();watch(null);quick?.disconnect();quickRoot=lastButton=null;clearInterval(timer);timer=null;clearTimeout(queued);queued=null;});
  window.addEventListener('pageshow',()=>{if(!quickRoot)attachQuick();if(youtube||twitch||document.querySelector('video,audio'))start();});
  configure(initial);
  if(youtube)prepareYouTube();
})();

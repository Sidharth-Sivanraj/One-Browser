import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = ['filter','skipper'].map(name=>readFileSync('shared/'+name+'.js','utf8')).join('\n');
const mediaScript=readFileSync('shared/media.js','utf8');
test('audio-only island supports metadata, seek, skip, pause, resume and restore',()=>{
  const audio={currentSrc:'blob:local',isConnected:true,duration:200,currentTime:20,volume:1,paused:false,
    clientWidth:0,clientHeight:0,closest:()=>null,removeAttribute(){},seekable:{length:1,start:()=>0,end:()=>200},
    pause(){this.paused=true;},async play(){this.paused=false;}};
  const window={addEventListener(){}};window.top=window;
  const document={querySelector:()=>null,querySelectorAll:s=>s.includes('audio')?[audio]:[]};
  const navigator={mediaSession:{metadata:{title:'Alpine dusk',artist:'Sample'}}};
  vm.runInNewContext(mediaScript,{window,document,navigator,location:{hostname:'player.test'}});
  const run=window.__onePlayer;
  assert.equal(run('pip'),null);
  assert.equal(run('music').title,'Alpine dusk');
  assert.equal(run('state').artist,'Sample');
  assert.equal(run('volume',.37).volume,.37);
  assert.equal(run('mute').muted,true);
  assert.equal(run('mute').muted,false);
  assert.equal(audio.volume,.37);
  assert.equal(run('volume',-5).muted,true);
  assert.equal(run('mute').volume,.37);
  assert.equal(run('volume',2).volume,1);
  audio.volume=.24;audio.muted=true;
  assert.equal(run('state').volume,.24);
  assert.equal(run('volume',.2).muted,false);
  assert.equal(run('seek',.5).position,100);
  assert.equal(run('next').noNext,true);
  assert.equal(run('state').position,100);
  assert.equal(run('prev').position,90);
  assert.equal(run('play').playing,false);
  assert.equal(run('play').playing,true);
  run('restore');
  assert.equal(run('state'),null);
  assert.equal(audio.paused,false);
});
function page(hostname,query=()=>null,all=()=>[]) {
  const listeners={},timers=[],style={};
  const document={createElement:()=>style,documentElement:{append(){}},querySelectorAll:all,
    querySelector:query,addEventListener:(event,cb)=>listeners[event]=cb};
  const window={addEventListener:(event,cb)=>listeners[event]=cb};
  window.top=window;
  vm.runInNewContext(script,{document,window,URL,location:{hostname},getComputedStyle:()=>({visibility:'visible'}),clearTimeout(){},clearInterval(){},setTimeout:()=>1,
    setInterval:cb=>timers.push(cb),MutationObserver:class{observe(){}disconnect(){}}});
  return {window,document,listeners,timers,style};
}
test('ad platforms, interstitial scripts and fallback banners are covered without hiding test results',()=>{
  const paths=new RegExp(readFileSync('shared/paths.txt','utf8').trim(),'i');
  for(const url of ['/wp-content/plugins/interstitial-ads/js/interads.js','/popunder.min.js','/adsbygoogle.js'])assert.ok(paths.test(url));
  const domains=new Set(['domains','extra-domains'].flatMap(f=>readFileSync('shared/'+f+'.txt','utf8').split(/\r?\n/)));
  for(const domain of ['googlesyndication.com','amazon-adsystem.com','cdn.bannersnack.com','12ezo5v60.com','fvcwqkkqmuv.com','ybs2ffs7v.com','steadfastsystem.com'])assert.ok(domains.has(domain),domain);
  const {style}=page('canyoublockit.com');
  for(const selector of ['#interads','.ad_widget','ins.adsbygoogle','#AlternateMessage'])assert.ok(style.textContent.includes(selector));
  assert.ok(!style.textContent.includes('myAdblockMessage'));
});
test('popups, tracking parameters and new-tab links',()=>{
  const {window,listeners,style}=page('example.com');
  assert.equal(window.open('https://example.org'),null);
  assert.match(style.textContent,/ad-banner/);
  const link={tagName:'A',href:'https://example.org/?q=123&utm_source=ad&gclid=track',target:'_blank',removeAttribute(){}};
  listeners.click({composedPath:()=>[link],isTrusted:true});
  assert.equal(link.target,'_self');
  assert.equal(link.href,'https://example.org/?q=123');
});
test('YouTube auto-skip never seeks the content loaded by the button click',()=>{
  let clicks=0,ad=false;
  const video={currentSrc:'blob:fake-ad',duration:15,currentTime:0,seekable:{length:1,end:()=>15}};
  const button={click(){clicks++;ad=false;video.currentSrc='blob:main';},getClientRects:()=>[{}],getAttribute:()=>null,closest:()=>null};
  const player={classList:{contains:()=>ad},querySelector:()=>video,querySelectorAll:()=>[button]};
  const {timers}=page('www.youtube.com',selector=>ad&&selector.includes('ad-showing')?player:null);
  timers[0]();
  assert.equal(video.currentTime,0);
  ad=true;timers[0]();
  assert.equal(clicks,1);
  assert.equal(video.currentTime,0);
  assert.equal(page('youtube.com.example.org').timers.length,0);
});
test('YouTube advances only a playing, seekable, distinct ad and leaves a natural ending',()=>{
  const video={currentSrc:'blob:main',duration:15,currentTime:3,seekable:{length:1,start:()=>0,end:()=>15}};
  let ad=false;
  const player={classList:{contains:()=>ad},querySelector:()=>video,querySelectorAll:()=>[]};
  const {timers}=page('m.youtube.com',s=>s==='video.html5-main-video'?video:ad&&s.includes('ad-showing')?player:null);
  timers[0]();ad=true;timers[0]();
  assert.equal(video.currentTime,3);
  video.currentSrc='blob:fake-ad';video.paused=true;timers[0]();
  assert.equal(video.currentTime,3);
  video.paused=false;video.seekable.end=()=>8;timers[0]();
  assert.equal(video.currentTime,3);
  video.seekable.end=()=>15;timers[0]();
  assert.equal(video.currentTime,14.7);
  video.currentTime=14.8;timers[0]();
  assert.equal(video.currentTime,14.8);
});
test('Only explicit ad lists are removed from playable YouTube responses and the off switch is respected',()=>{
  const sample=()=>({videoDetails:{videoId:'sample'},playabilityStatus:{status:'OK'},
    streamingData:{formats:[1]},chapters:['Sponsor'],adPlacements:[1],adSlots:[2],playerAds:[3]});
  const f=page('www.youtube.com'),first=sample();
  f.window.ytInitialPlayerResponse=first;
  assert.equal(f.window.ytInitialPlayerResponse,first);
  assert.equal(first.adPlacements.length+first.adSlots.length+first.playerAds.length,0);
  assert.deepEqual(first.streamingData,{formats:[1]});assert.deepEqual(first.chapters,['Sponsor']);
  const deliver=playerResponse=>f.listeners['yt-page-data-fetched']({detail:{pageData:{playerResponse}}});
  const blocked=sample();blocked.playabilityStatus.status='UNPLAYABLE';deliver(blocked);
  assert.deepEqual(blocked.adSlots,[2]);
  const next=sample();deliver(next);assert.equal(next.adSlots.length,0);
  f.window.__oneSkipConfig(6);const off=sample();deliver(off);assert.deepEqual(off.playerAds,[3]);
  const other=page('example.com').window;assert.equal('ytInitialPlayerResponse' in other,false);
});
function card(hostname='www.youtube.com'){
  const clicks=[];
  function control(textContent){
    return {textContent,closest:()=>null,getAttribute:()=>null,getClientRects:()=>[{}],
      click(){clicks.push(this.textContent);}};
  }
  const skip=control('Skip'),learn=control('Learn more'),intro=control('Skip intro');
  const inner={querySelectorAll(){throw Error('scanned nested wrappers twice');}};
  const root={innerText:'Learn more\nSkip\nSponsored ⓘ',contains:n=>n===inner,querySelector:()=>null,
    querySelectorAll:s=>s.startsWith('button,')?[learn,intro,skip]:[]};
  const {window,document,timers}=page(hostname,()=>null,s=>s.includes('ytd-player')?[root,inner]:[]);
  return {clicks,root,skip,window,document,tick:timers[0]};
}
function corner(x,y,width){
  const f=card();
  const area={left:50,top:140,width,height:width*9/16};
  f.root.innerText='Skip';
  f.root.getBoundingClientRect=()=>area;
  f.skip.closest=s=>s.includes('#movie_player')?f.root:null;
  f.skip.getBoundingClientRect=()=>({width:72,height:34,left:50+x*width-36,top:140+y*area.height-17});
  f.skip.contains=()=>false;
  f.document.elementFromPoint=()=>f.skip;
  return f;
}
test('Plain YouTube Skip in the lower-right corner needs no label or ad class at different sizes',()=>{
  for(const width of [320,910,1920]){
    const f=corner(.85,.82,width);
    f.tick();f.tick();assert.deepEqual(f.clicks,['Skip']);
  }
});
test('Corner rule rejects off-target, covered, unrelated and disabled controls',()=>{
  for(const [x,y] of [[.3,.85],[.9,.2],[1.1,.8],[.45,.45]]){
    const f=corner(x,y,910);f.tick();assert.deepEqual(f.clicks,[]);
  }
  const covered=corner(.92,.82,910);covered.document.elementFromPoint=()=>({});
  covered.tick();assert.deepEqual(covered.clicks,[]);
  const off=corner(.92,.82,910);off.window.__oneSkipConfig(6);
  off.tick();assert.deepEqual(off.clicks,[]);
  for(const name of ['Skip intro','Skip recap','Skip sponsored segment','Learn more','Next']){
    const f=corner(.92,.82,910);f.skip.getAttribute=()=>name;
    f.tick();assert.deepEqual(f.clicks,[]);
  }
  const disabled=corner(.92,.82,910);disabled.skip.disabled=true;
  disabled.tick();assert.deepEqual(disabled.clicks,[]);
});
test('YouTube card needs a visible active Skip button and a sponsored label in the player',()=>{
  const f=card();
  f.skip.disabled=true;f.tick();assert.deepEqual(f.clicks,[]);
  f.skip.disabled=false;
  f.skip.getClientRects=()=>[];f.tick();assert.deepEqual(f.clicks,[]);
  f.skip.getClientRects=()=>[{}];f.tick();f.tick();
  assert.deepEqual(f.clicks,['Skip']);
});
test('Plain Skip never runs outside the ad context, when turned off or on a consent button',()=>{
  for(const text of ['Skip intro','Skip sponsor','Skip recap','Learn more','Skip to next video']){
    const f=card();f.skip.textContent=text;f.tick();assert.deepEqual(f.clicks,[]);
  }
  const f=card('m.youtube.com');
  f.root.innerText='Skip\nRegular playback';f.tick();assert.deepEqual(f.clicks,[]);
  f.window.__oneSkipConfig(6);
  f.root.innerText='Sponsored\nSkip';f.tick();assert.deepEqual(f.clicks,[]);
  f.window.__oneSkipConfig(7);f.tick();assert.deepEqual(f.clicks,['Skip']);
  assert.equal(card('notyoutube.com').tick,undefined);
});
test('Twitch restores the original volume state and opacity after a labeled break',()=>{
  const video={muted:false,style:{opacity:'0.8',setProperty(k,v){this[k]=v},getPropertyPriority(){return ''}}};
  let ad=true;
  const label={getClientRects:()=>[{}],closest:()=>({querySelector:()=>video})};
  const {timers}=page('www.twitch.tv',s=>ad&&s.includes('video-ad-label')?label:null);
  timers[0]();
  assert.equal(video.muted,true);assert.equal(video.style.opacity,'0');
  ad=false;timers[0]();
  assert.equal(video.muted,false);assert.equal(video.style.opacity,'0.8');
});
test('blocklist contains ad hosts and does not block core streaming or search destinations',()=>{
  const list=new Set(['domains.txt','extra-domains.txt'].flatMap(f=>readFileSync('shared/'+f,'utf8').split(/\r?\n/)));
  const denied=h=>h.split('.').some((_,i)=>list.has(h.split('.').slice(i).join('.')));
  for(const host of ['googleads.g.doubleclick.net','ads.youtube.com','ads.reddit.com','ads.amazon-adsystem.com'])assert.ok(denied(host),host);
  for(const host of ['www.youtube.com','m.youtube.com','i.ytimg.com','www.twitch.tv','gql.twitch.tv','usher.ttvnw.net','www.google.com','duckduckgo.com','www.wikipedia.org','www.reddit.com','github.com'])assert.ok(!denied(host),host);
  const path=new RegExp(readFileSync('shared/paths.txt','utf8').trim(),'i');
  for(const p of ['/adserver/out.js','/pagead/js/adsbygoogle.js','/api/stats/ads'])assert.ok(path.test(p),p);
  for(const p of ['/watch','/news/about-advertising','/search','/embed/video'])assert.ok(!path.test(p),p);
});

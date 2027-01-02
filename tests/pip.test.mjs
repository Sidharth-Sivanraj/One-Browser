import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const mediaScript=readFileSync('shared/media.js','utf8');
function player(mode,paused=false,android=true,options={}){
  let time=0;
  const hostname=options.host||'player.test';
  const location={href:'https://'+hostname+'/item',hostname};
  const events={};
  const window={innerWidth:400,innerHeight:820,visualViewport:options.viewport,addEventListener:(name,fn)=>events[name]=fn};
  let frame,delayed,due;
  window.top=window;
  const media={currentSrc:'blob:initial',currentTime:13,duration:40,volume:.7,muted:false,paused,
    isConnected:true,clientHeight:200,clientWidth:375,plays:0,
    async play(){this.plays++;this.paused=false;},pause(){this.paused=true;},
    getBoundingClientRect:()=>options.rect||{left:0,top:82,width:400,height:225},
    setAttribute(){},removeAttribute(){}};
  const document={getElementById:()=>null,querySelectorAll:q=>q.endsWith('video')&&media.isConnected?[media]:[],querySelector:()=>null,adoptedStyleSheets:[]};
  vm.runInNewContext(mediaScript,{window,document,location,navigator:{mediaSession:options.session},Date:{now:()=>time},
    requestAnimationFrame:fn=>frame=fn,setTimeout:(fn,ms)=>{delayed=fn;due=time+ms;},
    CSSStyleSheet:class{replaceSync(){}}});
  const send=(action,value=null)=>window.__onePlayer(action,value,android);
  send(mode);
  return {media,send,location,document,events,advance(ms){time+=ms;},expire(){time+=16000;},
    latePause(){media.pause();events.pause({target:media});},flush(){delayed?.();delayed=null;},
    runTo(ms){
      if(delayed&&due<=ms){time=due;this.flush();}
      time=ms;
    },
    shrink(){window.innerHeight=160;events.resize();},paint(){frame?.();frame=null;}};
}

const youtube={host:'m.youtube.com'};
test('Next in Android PiP recovers a paused replacement once and respects a later Pause',()=>{
  for(const mode of ['pip','music']){
    const session={setActionHandler(){}};
    const p=player(mode,false,true,{session});
    session.setActionHandler('nexttrack',()=>{p.media.srcObject={};p.media.pause()});
    p.send('next');p.send('afterTrack');
    assert.equal(p.media.plays,1);
    p.media.pause();p.send('afterTrack');assert.equal(p.media.plays,1);
    p.send('next');p.send('pause');p.send('afterTrack');assert.equal(p.media.plays,1);
  }
});
for(const android of [true,false]){
  test('auto PiP is opt-in, ignores hidden/ad players and respects expand, Android='+android,()=>{
    const p=player('state',false,android,youtube);
    Object.assign(p.media,{readyState:3,videoWidth:400,videoHeight:225,checkVisibility:()=>true});
    p.location.search='?v=first';
    assert.equal(p.send('autopip',0),null);
    for(const [obj,flag] of [[p.document,'hidden'],[p.document,'fullscreenElement'],[p.media,'paused'],[p.media,'ended']]){
      obj[flag]=true;assert.equal(p.send('autopip',1),null);obj[flag]=false;
    }
    p.media.closest=()=>({});assert.equal(p.send('autopip',1),null);
    p.media.closest=()=>null;assert.ok(p.send('autopip',1)?.playing);
    assert.equal(p.send('autopip',1),null);
    p.send('restore',1);
    assert.equal(p.send('autopip',1),null);
    p.location.search='?v=second';
    assert.ok(p.send('autopip',1)?.playing);
    p.send('restore',1);assert.ok(p.send('autopip',2)?.playing);
    p.send('cancelAuto');assert.ok(p.send('autopip',2)?.playing);
  });
  for(const mode of ['pip','music'])test(mode+' Next prefers the registered action, then an enabled media control, Android='+android,()=>{
    const session={setActionHandler(){},metadata:{title:'Example',artist:'Demo'}};
    const p=player(mode,false,android,{session});
    let handlers=0,clicks=0;
    const button={getClientRects:()=>[{}],closest:()=>null,click:()=>clicks++};
    p.document.querySelectorAll=q=>q.includes('Next video')?[button]:[p.media];
    session.setActionHandler('nexttrack',({action})=>{assert.equal(action,'nexttrack');handlers++});
    p.send('next');assert.equal(handlers,1);assert.equal(clicks,0);
    session.setActionHandler('nexttrack',null);p.send('next');assert.equal(clicks,1);
    button.disabled=true;assert.ok(p.send('next').noNext);assert.equal(clicks,1);
    assert.equal(p.media.currentTime,13);
  });
}
test('Android frames the visible YouTube video without hiding the player or changing page layout',()=>{
  const p=player('pip',false,true,youtube);
  assert.deepEqual([...p.send('state').frame],[0,.1,1,307/820]);
  assert.equal(p.document.adoptedStyleSheets.length,0);
  const zoom=player('pip',false,true,{host:'www.youtube.com',
    viewport:{width:320,height:600,offsetLeft:22,offsetTop:45},
    rect:{left:54,top:105,width:256,height:144}});
  assert.deepEqual([...zoom.send('state').frame],[.1,.1,.9,.34]);
  for(const other of [
    player('music',false,true,youtube),player('pip',false,false,youtube),
    player('pip',false,true,{host:'notyoutube.com'}),
    player('pip',false,true,{...youtube,rect:{left:0,top:-100,width:400,height:225}})
  ])assert.equal(other.send('state').frame,undefined);
});
test('separate focus and layout pauses can both recover during YouTube entry without looping or seeking',()=>{
  const p=player('pip',false,true,youtube);
  p.send('pinned');p.advance(1700);
  p.latePause();p.flush();
  assert.equal(p.media.plays,1);
  assert.equal(p.media.currentTime,13);
  p.advance(650);p.latePause();p.flush();
  assert.equal(p.media.plays,2);
  assert.equal(p.media.paused,false);
  p.latePause();p.flush();
  assert.equal(p.media.paused,true);
  assert.equal(p.media.plays,2);
});
test('an Android pause after the first YouTube recovery prevents a second resume',()=>{
  const p=player('pip',false,true,youtube);
  p.media.pause();p.send('pinned');
  assert.equal(p.media.plays,1);
  p.shrink();p.latePause();p.send('pause');p.flush();
  assert.equal(p.media.paused,true);
  assert.equal(p.media.plays,1);
});
test('a burst of delayed site pauses during one PiP animation settles before recovery ends',()=>{
  const p=player('pip',false,true,youtube);
  p.runTo(1200);p.send('pinned');
  // Page entry followed by two resize notifications, recorded on the emulator.
  for(const at of [1714,1988,2799]){
    p.runTo(at);
    if(!p.media.paused)p.latePause();
  }
  p.runTo(4200);
  assert.equal(p.media.paused,false);
  assert.ok(p.media.plays<=2);
  p.latePause();p.runTo(6200);
  assert.equal(p.media.paused,true);
});
test('YouTube recovery ignores unrelated events, user controls, expiry and changed sources',()=>{
  for(const cancel of [
    p=>p.send('pause'),p=>p.send('restore'),p=>p.events.pagehide(),p=>p.advance(3500),
    p=>p.media.currentSrc='blob:another',p=>p.media.ended=true,p=>p.document.hidden=true
  ]){
    const p=player('pip',false,true,youtube);
    p.send('pinned');p.latePause();cancel(p);p.flush();
    assert.equal(p.media.plays,0);
  }
  const p=player('pip',false,true,youtube);
  p.send('pinned');p.media.pause();p.events.pause({target:{}});p.flush();
  assert.equal(p.media.plays,0);
});

test('video waits for a slow viewport resize even if the Android callback arrives first',()=>{
  for(const resizeFirst of [true,false]){
    const p=player('pip');
    p.advance(5500);
    if(!resizeFirst)p.send('pinned');
    p.shrink();
    p.media.pause();
    p.paint();
    if(resizeFirst)p.send('pinned');
    assert.equal(p.media.paused,false);
    assert.equal(p.media.plays,1);
    p.media.pause();p.shrink();p.paint();
    assert.equal(p.media.paused,true);
  }
});
test('a delayed resize cannot override Pause, navigation, expansion or expiry',()=>{
  for(const cancel of [p=>p.send('pause'),p=>p.events.pagehide(),p=>p.send('restore'),p=>p.expire()]){
    const p=player('pip');
    p.send('pinned');p.shrink();p.media.pause();
    cancel(p);p.paint();
    assert.equal(p.media.plays,0);
  }
});

for(const mode of ['pip','music']){
  test(mode+' recovers one entry pause and never resumes from polling',()=>{
    const {media,send}=player(mode);
    media.pause();
    assert.equal(send('state').playing,false);
    assert.equal(send('pinned').playing,true);
    assert.equal(media.plays,1);
    assert.equal(media.currentTime,13);
    media.pause();
    for(const action of ['state','pinned','state'])assert.equal(send(action).playing,false);
    assert.equal(media.plays,1);
  });
  test(mode+' respects an initial or explicit pause and duplicate Android actions',()=>{
    const stopped=player(mode,true);
    assert.equal(stopped.send('pinned').playing,false);
    const {send,media}=player(mode);
    for(const action of ['pause','pause','pinned','state'])assert.equal(send(action).playing,false);
    assert.equal(media.plays,0);
    for(const action of ['resume','resume'])assert.equal(send(action).playing,true);
    assert.equal(media.plays,1);
  });
  test(mode+' unmuting restores a playing stream but leaves a manual pause alone',()=>{
    for(const paused of [false,true]){
      const p=player(mode,paused);
      p.send('pinned');
      let muted=true;
      Object.defineProperty(p.media,'muted',{
        get(){return muted;},
        set(value){muted=value;if(!value)p.media.pause();}
      });
      const status=p.send('volume',.35);
      assert.equal(status.volume,.35);
      assert.equal(status.muted,false);
      assert.equal(status.playing,!paused);
      assert.equal(p.media.plays,paused?0:1);
    }
  });
  test(mode+' shows a tap hint when WebView denies Play and does not retry',async()=>{
    const {media,send}=player(mode,true);
    media.play=async()=>{
      media.plays++;
      throw Object.assign(new Error('Tap required'),{name:'NotAllowedError'});
    };
    send('resume');
    await Promise.resolve();
    assert.equal(send('state').needsTap,true);
    assert.equal(send('state').needsTap,true);
    assert.equal(media.plays,1);
    media.paused=false;
    assert.equal(send('state').needsTap,undefined);
  });
  test(mode+' cancels stale recovery on media changes, navigation, hidden pages or exit',()=>{
    for(const interrupt of [
      p=>p.media.currentSrc='blob:replacement',p=>p.media.srcObject={},p=>p.media.ended=true,
      p=>p.media.error={},p=>p.media.seeking=true,p=>p.document.hidden=true,
      p=>p.media.isConnected=false,p=>p.location.href+='2',p=>p.events.pagehide(),
      p=>p.send('restore'),p=>p.expire()
    ]){
      const p=player(mode);
      p.media.pause();interrupt(p);p.send('pinned');
      assert.equal(p.media.plays,0);
    }
  });
  test(mode+' does not enable Android recovery for Windows',()=>{
    const {media,send}=player(mode,false,false);
    media.pause();
    assert.equal(send('pinned').playing,false);
    assert.equal(send('play').playing,true);
    assert.equal(send('play').playing,false);
  });
}

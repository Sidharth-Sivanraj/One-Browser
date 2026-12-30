import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const shell=readFileSync('shared/first-video.js','utf8');
const probe=readFileSync('shared/video-check.js','utf8');
const watch='https://www.youtube.com/watch?v=firsttest01';
function session(){
  const timers=new Map(),calls=[];
  const ui={URL,setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);}};
  vm.runInNewContext(shell,ui);
  const state=ui.firstVideoRecovery((id,url)=>calls.push([id,url]));
  return {state,calls,timers,key:ui.youtubeVideoKey,
    page:(url,loading=false,id=1)=>state.observe({id,url,loading}),
    tick(){for(const fn of [...timers.keys()]){timers.delete(fn);fn();}}};
}

test('only top-level YouTube video addresses can use the session check',()=>{
  const {key}=session();
  for(const url of [watch,watch+'&list=A&t=40','https://m.youtube.com/shorts/firsttest01',
    'https://youtube.com/live/firsttest01','https://music.youtube.com/watch?v=firsttest01'])
    assert.equal(key(url),'firsttest01');
  for(const url of ['https://youtube.com/','https://youtube.com/watch?v=','https://youtube.com/results?v=a',
    'https://www.youtube.com.invalid/watch?v=a','https://youtube.com@other.test/watch?v=a',
    'https://other.test@youtube.com/watch?v=a','https://10.0.2.2/watch?v=firsttest01',
    'https://youtube.com/embed/abc','file://youtube.com/watch?v=a','about:blank'])
    assert.equal(key(url),'');
});

test('in-page navigation checks the latest exact URL once across tabs and reloads',()=>{
  const {page,state,calls,timers,tick}=session();
  page('https://www.youtube.com/');
  page(watch);
  const timer=[...timers.keys()][0];
  page(watch+'&list=A&t=40s');
  page(watch,true,2);
  assert.equal(timers.size,1);
  assert.equal(timers.get(timer),2500);
  tick();
  page(watch,true);page(watch);page(watch+'B',false,2);tick();
  assert.deepEqual(calls,[[1,watch+'&list=A&t=40s']]);
  state.reset();
  page(watch,true,3);page(watch,false,3);tick();
  assert.deepEqual(calls.at(-1),[3,watch]);
});

test('direct links have a load deadline and a single post-load grace period',()=>{
  const {page,timers,calls,tick}=session();
  page(watch,true);page(watch,true);
  assert.deepEqual([...timers.values()],[6000]);
  page(watch);
  assert.deepEqual([...timers.values()],[2500]);
  tick();
  assert.deepEqual(calls,[[1,watch]]);
  const stuck=session();
  stuck.page(watch,true);stuck.tick();stuck.page(watch);stuck.tick();
  assert.deepEqual(stuck.calls,[[1,watch]]);
});

test('YouTube theme navigation and URL cleanup keep the first player eligible',()=>{
  const {page,calls,tick,timers}=session();
  page(watch,true);page(watch);
  page(watch+'&themeRefresh=1',true);page(watch+'&themeRefresh=1');
  page(watch);
  assert.equal(timers.size,1);
  tick();
  page(watch,true);page(watch);tick();
  assert.deepEqual(calls,[[1,watch]]);
});

test('leaving a video, manual actions and existing blank-page retries cancel recovery',()=>{
  for(const interrupt of [
    s=>s.page(watch+'B'),s=>s.page('https://example.org/'),s=>s.state.cancel(1),
    s=>s.page(watch,true)
  ]){
    const s=session();
    s.page(watch);
    interrupt(s);
    s.page(watch);s.tick();
    assert.deepEqual(s.calls,[]);
  }
});

function stalled(media,opts={}){
  const video=media&&{played:{length:0},paused:true,currentTime:0,readyState:0,...media};
  const player={querySelector:()=>video,matches:()=>!!opts.ad};
  const document={
    hidden:!!opts.hidden,activeElement:{matches:()=>!!opts.typing},
    querySelector:s=>s.includes('#movie_player')?player:video,
    querySelectorAll:s=>opts.visible&&s.includes(opts.visible)?[{getClientRects:()=>[{}]}]:[]
  };
  const window={ytInitialPlayerResponse:{playabilityStatus:{status:opts.status}}};
  return vm.runInNewContext(probe,{window,document});
}
test('recover a missing player, no frames, a stalled start or an explicit playback error',()=>{
  for(const video of [null,{}, {readyState:1}, {paused:false,readyState:4}, {error:{code:3},readyState:3}])
    assert.equal(stalled(video),true);
  assert.equal(stalled({readyState:3},{visible:'.ytp-error-content'}),true);
});
test('respect playing, paused, ended, cued, restricted and background players',()=>{
  for(const video of [{paused:false,readyState:4,currentTime:1},{played:{length:1}},{ended:true},{readyState:2}])
    assert.equal(stalled(video),false);
  for(const opts of [{ad:true},{visible:'.ytp-large-play-button'},{visible:'[role="dialog"]'},
    {status:'LOGIN_REQUIRED'},{status:'LIVE_STREAM_OFFLINE'},{hidden:true},{typing:true}])
    assert.equal(stalled({},opts),false);
});

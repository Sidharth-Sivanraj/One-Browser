import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = readFileSync('shared/skipper.js','utf8');
function fixture(){
  let scan, dismiss, popped;
  const controls=[];
  function el(tag){
    return {tagName:tag.toUpperCase(),style:{},setAttribute(){},append(){},
      addEventListener(event,fn){if(event==='click')this.press=()=>fn({stopPropagation(){}});},
      attachShadow(){popped=this;return el('div');},
      remove(){popped=null;}};
  }
  const parent={querySelectorAll:()=>[]};
  const media={currentTime:1, duration:200, currentSrc:'blob:test', isConnected:true,
    paused:false, muted:false,closest:()=>parent, hasAttribute:()=>false,
    textTracks:[{kind:'chapters',mode:'hidden',cues:[
      {startTime:0,endTime:10,text:'Intro'},
      {startTime:10,endTime:20,text:'Recap'},
      {startTime:20,endTime:30,text:'Sponsored by Example'},
      {startTime:30,endTime:200,text:'News about sponsorships'}
    ]}]};
  const document={documentElement:el('html'),addEventListener(){},
    createElement(tag){const node=el(tag);if(tag==='button')controls.push(node);return node;},
    querySelector:()=>media,querySelectorAll:()=>[media]};
  const window={addEventListener(){}};
  vm.runInNewContext(script,{window,document,location:{hostname:'example.org',href:'https://example.org/watch',pathname:'/watch',search:''},
    navigator:{},innerHeight:500,innerWidth:900,MutationObserver:class{observe(){}disconnect(){}},
    setInterval(fn){scan=fn;return 1;},clearInterval(){},
    setTimeout(fn,ms){if(ms===12000)dismiss=fn;return 2;},clearTimeout(){}});
  return {media,controls,scan,shown:()=>!!popped,timeout:()=>dismiss(),set:window.__oneSkipConfig};
}
test('chapters only seek on Skip and never when ignored or declined',()=>{
  const f=fixture();
  f.scan();assert.equal(f.shown(),true);assert.equal(f.media.currentTime,1);
  f.controls[0].press();f.scan();assert.equal(f.shown(),false);assert.equal(f.media.currentTime,1);
  f.media.currentTime=12;f.scan();assert.equal(f.shown(),true);
  f.timeout();f.scan();assert.equal(f.shown(),false);assert.equal(f.media.currentTime,12);
  f.media.currentTime=21;f.scan();assert.equal(f.shown(),true);assert.equal(f.media.currentTime,21);
  f.controls.at(-1).press();assert.equal(f.media.currentTime,30);
  f.scan();assert.equal(f.shown(),false);
});
test('a previous prompt cannot seek a later chapter or a new video',()=>{
  const f=fixture();
  f.scan();f.media.currentTime=15;f.controls.at(-1).press();assert.equal(f.media.currentTime,15);
  f.scan();f.media.currentSrc='blob:another';f.controls.at(-1).press();assert.equal(f.media.currentTime,15);
});
test('intro and sponsor preferences operate independently',()=>{
  const f=fixture();
  f.set(5);f.scan();assert.equal(f.shown(),false);
  f.media.currentTime=24;f.scan();assert.equal(f.shown(),true);
  f.set(1);f.scan();assert.equal(f.shown(),false);assert.equal(f.media.currentTime,24);
});

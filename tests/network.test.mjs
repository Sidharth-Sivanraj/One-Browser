import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function create(){
  const calls=[];
  const ui={mobile:false,prefs:{},routes:[],route:'',tabs:[],extensions:[],pendingRoute:null,firstVideo:{reset(){}},
    send:(op,args)=>calls.push([op,args]),dialog(){},note(){},newTab(){},receive(){},save(){},
    visit:url=>calls.push(['visit',url])};
  vm.createContext(ui);
  vm.runInContext(readFileSync('shared/network.js','utf8')+
    '\nnetworkSettings=()=>{};launchAddress="https://example.org/";',ui);
  return {ui,calls,locked:()=>vm.runInContext('networkLock',ui)};
}
test('network options are disabled by default and exclude unsafe route strings',()=>{
  const {ui,calls}=create();
  assert.equal(ui.routeLabel(),'Off');
  assert.deepEqual(calls,[]);
  assert.equal(ui.networkList('HTTPS://EXAMPLE.ORG:8443\nhttps://example.org:8443',true).length,1);
  for(const value of ['http://name:secret@example.org:80','https://example.org:0','https://x:65536','http://x:80/path'])
    assert.throws(()=>ui.networkList(value,true));
  for(const value of ['-disconnect','office"','test;exit',"test'"])assert.throws(()=>ui.networkList(value,false));
});
test('startup with a VPN waits for a different verified IPv4, cycling profiles when an IP repeats',()=>{
  const {ui,calls,locked}=create();
  const settings={vpn:true,profiles:['North','West','East'],last:'West',pool:[],tag:'a'.repeat(64)};
  ui.startNetwork(settings,[],true);
  assert.equal(locked(),true);
  const first=calls[0][1].profile;
  assert.notEqual(first,'West');
  ui.finishNetwork({tag:settings.tag});
  assert.equal(calls.length,2);
  assert.equal(calls[1][0],'network');
  assert.notEqual(calls[1][1].profile,first);
  assert.notEqual(calls[1][1].profile,'West');
  assert.equal(locked(),true);
  ui.finishNetwork({tag:'b'.repeat(64)});
  assert.equal(locked(),false);
  assert.equal(ui.prefs.network.tag,'b'.repeat(64));
  assert.deepEqual(calls.slice(-2).map(c=>c[0]),['networkReady','visit']);
});
test('same, missing and failed exit checks cannot release a queued web address',()=>{
  for(const response of [{tag:'a'.repeat(64)},{tag:''},{error:'VPN unavailable'}]){
    const {ui,calls,locked}=create();
    const n={rotate:true,pool:['http://localhost:8888'],tag:'a'.repeat(64)};
    ui.startNetwork(n,n.pool,true);
    ui.finishNetwork(response);
    assert.equal(locked(),true);
    assert.equal(calls.some(([op])=>op==='visit'||op==='networkReady'),false);
  }
});
test('Ethernet opt-in does not request an IP check and turning it off requests restoration',()=>{
  const {ui,calls}=create();
  ui.startNetwork({mac:true,profiles:[],pool:[]},[],true);
  assert.equal(calls[0][1].mac,true);
  assert.equal(calls[0][1].verify,false);
  ui.finishNetwork({});
  ui.startNetwork({mac:false,profiles:[],pool:[]},[],false);
  assert.equal(calls.at(-1)[1].restore,true);
  ui.finishNetwork({});
  assert.equal(ui.prefs.network,undefined);
});

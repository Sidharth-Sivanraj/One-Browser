// Use only a debug build of One Browser on the test emulator, with its
// WebView developer endpoint forwarded to a temporary local port.
import {setTimeout as wait} from 'node:timers/promises';
const port=Number(process.argv[2]);
const root='https://canyoublockit.com/';
const endpoint='http://127.0.0.1:'+port+'/json/list';
async function target(){
  const pages=await (await fetch(endpoint)).json();
  const tab=pages.find(t=>t.url.startsWith(root));
  if(!tab)throw new Error('Open the Can You Block It test in the debug browser first');
  const socket=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
  return {socket,run:expression=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('WebView timeout')),9000);
    socket.onmessage=e=>{
      const msg=JSON.parse(e.data);
      if(msg.id!==1)return;
      clearTimeout(timeout);
      if(msg.error||msg.result.exceptionDetails)reject(new Error('Page unavailable'));
      else resolve(msg.result.result.value);
    };
    socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));
  })};
}
function inspect(){
  const visible=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
  return {title:document.title,body:document.body.innerText.length,ready:document.readyState,
    ads:visible('ins.adsbygoogle,iframe[src*="adsystem"],iframe[src*="bannersnack"],#interads,#AlternateMessage img,.an-advert-banner,.ad_widget,.adBanner').length,
    frames:visible('iframe').map(x=>x.src.slice(0,54)),popupBlocked:window.open('about:blank')===null,
    push:window.Notification?.permission||'unsupported',
    overlays:visible('body>*').filter(x=>getComputedStyle(x).position==='fixed'&&x.offsetHeight>150).map(x=>x.id||x.className)
  };
}
for(const path of ['testing','extreme-test','web-banners','native-ads','pop-under-ads','push-notification-ads','content-blockers','adblock-detector','alternate-content']){
  if(process.argv[3]&&path!==process.argv[3])continue;
  const url=root+(['testing','extreme-test'].includes(path)?'':'advanced-adblocker-test/')+path+'/';
  const page=await target();
  await page.run('location.href='+JSON.stringify(url));
  page.socket.close();
  await wait(3600);
  const current=await target();
  try{
    for(let i=0;i<30&&!(await current.run('document.readyState==="complete"'));i++)await wait(500);
    await wait(path==='content-blockers'||path==='testing'?7300:4400);
    const actual=await current.run('location.href');
    if(actual!==url)throw new Error('Unexpected page at '+path+' ('+new URL(actual).pathname+')');
    const info=await current.run('('+inspect+')()');
    console.log(path,JSON.stringify(info));
    if(!info.body||info.ads||info.overlays.length||!info.popupBlocked||info.push==='granted')process.exitCode=1;
  }finally{current.socket.close()}
}

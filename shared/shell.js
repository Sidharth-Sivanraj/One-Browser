'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults = [
 ['YouTube','https://www.youtube.com/'],['Twitch','https://www.twitch.tv/'],
 ['Reddit','https://www.reddit.com/'],['Wikipedia','https://www.wikipedia.org/'],['GitHub','https://github.com/']
];
const engines = { DuckDuckGo:'https://duckduckgo.com/?q=', Google:'https://www.google.com/search?q=', Bing:'https://www.bing.com/search?q=', Brave:'https://search.brave.com/search?q=', Ecosia:'https://www.ecosia.org/search?q=' };
let prefs = {engine:'DuckDuckGo',theme:'dusk',links:defaults,skipMask:7,bookmarks:[],autoPip:false};
let autoPipSession=1;
let nextId = 0, tabs = [], active, mobile = false, mini = '', blocked = 0, panel = '', noticeTimer;
let routes = [], route = '', extensions = [], pendingRoute = null;
const host = window.OneHost;
const firstVideo=firstVideoRecovery((id,url)=>{
  if(active?.id===id&&active.url===url&&!active.error&&!mini&&!panel&&!networkLock)
    send('checkVideo',{id,url});
});
function send(op, data={}) {
  const message = JSON.stringify({op,id:active?.id || 0,...data});
  if (host) host.post(message);
  else window.chrome?.webview?.postMessage(message);
}
function save() { send('prefs',{value:JSON.stringify(prefs)}); }
function note(s) {
  $('notice').textContent=s;
  $('notice').hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=> $('notice').hidden=true,2700);
}
function resolveAddress(raw, search=true, engine=prefs.engine) {
  let s = raw.trim();
  if(!s) return '';
  if(/^[a-z][a-z\d+.-]*:/i.test(s) && !/^https?:\/\//i.test(s) && !/^[\w.-]+:\d+(?:\/|$)/.test(s)) return '';
  if(!/^https?:\/\//i.test(s)) {
    if(/^(?:localhost|(?:[^\s/?#@:]+\.)+[^\s/?#@:]+|\[[\da-f:]+\])(?::\d+)?(?:[/?#]|$)/i.test(s)) s = 'https://'+s;
    else return search ? engines[engine]+encodeURIComponent(s) : '';
  }
  try {
    const u=new URL(s);
    if (u.username || u.password || !/^https?:$/.test(u.protocol)) return '';
    for (const key of [...u.searchParams.keys()])
      if (/^(utm_.+|fbclid|gclid|msclkid|dclid|mc_cid|mc_eid|ttclid|twclid)$/i.test(key)) u.searchParams.delete(key);
    return u.href;
  } catch { return ''; }
}
function place() {
  if(mini)return;
  const top = Math.round(document.querySelector('header').offsetHeight * devicePixelRatio);
  // Keep the Android player visible behind the menu used to enter PiP.
  const menuOverlay=mobile&&panel==='menu';
  send('show',{id:(!panel||menuOverlay) && active?.url && !active.error ? active.id : 0,top,menuOverlay,
    autoPip:prefs.autoPip&&!panel?autoPipSession:0});
}
function renderLinks(){
  document.body.dataset.theme=prefs.theme;
  $('links').innerHTML=prefs.links.map(([n,u],i)=>{
    const art = defaults.some(([a,b])=>n===a&&u===b) && brands[n] ? '<svg viewBox="0 0 32 32">'+brands[n]+'</svg>' : esc(n[0].toUpperCase());
    return '<button class="tile" data-act="link" data-i="'+i+'" title="'+esc(u)+'"><b>'+art+'</b><span>'+esc(n)+'</span></button>';
  }).join('')+'<button class="tile" data-act="add"><b>'+icon('plus')+'</b><span>Add site</span></button>';
}
function render() {
  const t=active;
  drawStar();
  $('tabs').innerHTML=tabs.map(tab=>'<div class="tab '+(tab===t?'active':'')+'" data-act="select" data-i="'+tab.id+'">'+(tab.url?icon('globe'):mark)+'<span>'+esc(tab.title||tab.url||'New tab')+'</span><button title="Close tab" data-act="close" data-i="'+tab.id+'">'+icon('x')+'</button></div>').join('');
  $('tabCount').textContent=tabs.length;
  if(document.activeElement!==$('address')) $('address').value=t.url;
  $('scheme').innerHTML=icon(t.url?(t.url.startsWith('https:')?'lock':'alert'):'search');
  const tool = name=>document.querySelector('#toolbar [data-act="'+name+'"]');
  tool('back').disabled=!t.url;
  tool('forward').disabled=!t.forward;
  tool('reload').innerHTML=icon(t.loading?'x':'reload');
  tool('reload').title=t.loading?'Stop loading':'Reload';
  document.body.classList.toggle('browsing',!!t.url);
  document.body.classList.toggle('loading',!!t.loading);
  $('start').hidden=!!t.url;
  document.querySelector('footer').hidden=!!t.url;
}
function switchTo(t){
  if(!t) return;
  if(active&&active!==t)firstVideo.cancel(active.id);
  document.activeElement.blur();
  active=t;
  $('once').value=prefs.engine;
  $('query').value='';
  render();
  dismiss();
  document.querySelector('.tab.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  if(t.error) showError();
}
function newTab() {
  const t={id:++nextId,url:'',title:''};
  tabs.push(t);
  switchTo(t);
}
function closeTab(i) {
  const k=tabs.findIndex(t=>t.id===i);
  if(k<0) return;
  send('dispose',{id:i});
  const [old]=tabs.splice(k,1);
  if(!tabs.length) newTab();
  else if(old===active) switchTo(tabs[Math.min(k,tabs.length-1)]);
  else render();
}
function visit(raw,engine=prefs.engine) {
  if(networkLock){if(!networkBusy)networkSettings();return;}
  const url=resolveAddress(raw,true,engine);
  if(!url) {note('Enter a valid web address or search.'); return;}
  firstVideo.cancel(active.id);
  document.activeElement.blur();
  $('once').value=prefs.engine;
  Object.assign(active,{url,title:'',loading:true,error:''});
  dismiss();
  render();
  send('visit',{url});
  place();
}
function row(op,sym,label,right='',i=''){
  return '<button class="row" data-act="'+op+'" data-i="'+i+'">'+icon(sym)+'<span>'+esc(label)+'</span><small>'+esc(right)+'</small></button>';
}
function dialog(name,sym,title,content) {
  panel=name;
  $('sheet').innerHTML='<h2 id="heading">'+icon(sym)+esc(title)+'<button data-act="dismiss" title="Close">'+icon('x')+'</button></h2>'+content+'<output></output>';
  $('sheet').scrollTop=0;
  $('shade').hidden=false;
  document.body.classList.add('dialog');
  document.querySelector('header').inert=true;
  document.querySelector('main').inert=true;
  place();
}
function dismiss(){
  panel='';
  $('shade').hidden=true;
  document.body.classList.remove('dialog');
  document.querySelector('header').inert=false;
  document.querySelector('main').inert=false;
  place();
}
function showError() {
  dialog('error','alert','Page unavailable','<p>'+esc(active.error)+'</p><p>'+esc(active.url)+'</p>'+row('retry','reload','Try again')+row('back','back','Go back')+row('home','home','Home'));
}
function setEngine(engine){
  if(!Object.hasOwn(engines,engine))return;
  prefs.engine=engine;
  $('once').value=engine;
  $('address').placeholder=mobile?'Search with '+engine:'Search '+engine+' or enter URL';
}
function engineSettings(){
  dialog('engines','search','Default search engine',
    '<p>Use this engine for the address bar and new tabs. Choose another engine in the new tab search box for a single search.</p>'+
    Object.keys(engines).map((name,i)=>row('chooseEngine',name===prefs.engine?'check':'search',name,name===prefs.engine?'Default':'',i)).join(''));
}
function drawStar(){
  const star=$('star');
  const saved=prefs.bookmarks.some(([,url])=>url===active.url);
  star.hidden=!active.url;
  $('capture').hidden=!active.url||!!active.error;
  star.classList.toggle('saved',saved);
  star.title=saved?'Edit bookmark':'Bookmark this page';
  star.setAttribute('aria-label',star.title);
}
function bookmarks(){
  dialog('bookmarks','saved','Bookmarks',
    (active.url?row('bookmark','star',$('star').title):'')+
    (prefs.bookmarks.length?'<input type="search" id="findSaved" aria-label="Search bookmarks" placeholder="Search bookmarks" autocomplete="off"><div id="savedList"></div>':
      '<p>Tap the star in the address bar to save a page here. Bookmarks stay on this device.</p>'));
  if(!$('findSaved'))return;
  const filter=()=>{
    const q=$('findSaved').value.toLowerCase().trim();
    $('savedList').innerHTML=prefs.bookmarks.map(([name,url],i)=>!name.toLowerCase().includes(q)&&!url.toLowerCase().includes(q)?'':
      '<div class="saved-item"><button data-act="openBookmark" data-i="'+i+'" title="'+esc(url)+'"><span>'+esc(name)+'</span><small>'+esc(url)+'</small></button>'+
      '<button data-act="editBookmark" data-i="'+i+'" title="Edit bookmark" aria-label="Edit '+esc(name)+'">'+icon('edit')+'</button></div>').join('')||'<p>No matching bookmarks</p>';
  };
  $('findSaved').oninput=filter;
  filter();
}
function editBookmark(i){
  const [name,url]=prefs.bookmarks[i]||[active.title||new URL(active.url).hostname,active.url];
  const back=panel==='bookmarks'?'bookmarks':'dismiss';
  dialog('bookmark','star',i<0?'Add bookmark':'Edit bookmark',
    '<label>Name<input id="bookmarkName" maxlength="240" value="'+esc(name.slice(0,240))+'"></label>'+
    '<label>Web address<input type="url" id="bookmarkUrl" value="'+esc(url)+'" autocomplete="off" spellcheck="false"></label>'+
    (i<0?'':row('removeBookmark','trash','Delete bookmark','',i))+
    '<button class="primary" data-act="saveBookmark" data-i="'+i+'">Save bookmark</button>');
  $('sheet').dataset.back=back;
  if(!mobile){$('bookmarkName').focus();$('bookmarkName').select();}
}
function finishBookmark(){
  save();drawStar();
  if($('sheet').dataset.back==='bookmarks')bookmarks();else dismiss();
}
function customize(){
  const field=(key,name,choices)=>'<label>'+name+'<select id="'+key+'">'+Object.entries(choices).map(([k,v])=>'<option value="'+k+'" '+(prefs[key]===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
  dialog('customize','tune','Customize',field('theme','Wallpaper',{dusk:'Alpine dusk',night:'Nightfall',plain:'Midnight solid'})+
    field('engine','Default search engine',Object.fromEntries(Object.keys(engines).map(k=>[k,k])))+'<hr><label>Shortcuts</label>'+
    prefs.links.map(([n],i)=>row('edit','edit',n,'Edit',i)).join('')+row('add','plus','Add site'));
  $('engine').onchange=()=>{setEngine($('engine').value);save();};
  $('theme').onchange=()=>{prefs.theme=$('theme').value;save();renderLinks();};
}
function edit(i){
  const [name='',url='']=prefs.links[i]||[];
  dialog('edit','globe',name?'Edit shortcut':'Add a site',
    '<label>Name<input id="siteName" maxlength="24" placeholder="Site name" value="'+esc(name)+'"></label>'+
    '<label>Web address<input id="siteUrl" placeholder="https://example.com" type="url" value="'+esc(url||active.url)+'"></label>'+
    (name?row('removeSite','trash','Remove shortcut','',''+i):'')+'<button class="primary" data-act="saveSite" data-i="'+i+'">Save shortcut</button>');
  $('siteName').focus();
}
function showExtensions(){
  dialog('extensions','piece','Extensions',
    '<p>'+(mobile?'Import a ZIP of a Chrome extension with static content scripts and styles. Chrome APIs and background workers are unavailable.':'Select manifest.json from an unpacked Chromium extension. WebView2 supports a subset of Chrome APIs.')+' Only load trusted code. Extensions can read and change pages. They last until the session ends.</p>'+
    extensions.map((ext,i)=>row('removeExtension','trash',ext.name,'Remove',i)).join('')+
    '<button class="primary" data-act="install">'+(mobile?'Import ZIP':'Load unpacked')+'</button>');
}
function syncSkipper(){
  const button=document.querySelector('#toolbar [data-act=skipper]');
  button.classList.toggle('skipping',!!(prefs.skipMask&1));
  button.title='Auto-skipper · Video ads '+(prefs.skipMask&1?'on':'off');
  send('skipOptions',{mask:prefs.skipMask});
}
function skipper(){
  const setting=(bit,title,mode)=>{
    const enabled=!!(prefs.skipMask&bit);
    return '<button class="row skip-setting" role="switch" aria-checked="'+enabled+'" data-act="skipSetting" data-i="'+bit+'"><span>'+title+'</span><strong>'+(enabled?mode:'Off')+'</strong><i></i></button>';
  };
  dialog('skipper','skip','Auto-skipper',
    '<p>Video ads skip as soon as a player allows it.</p>'+
    setting(1,'Video ads','Auto')+'<hr>'+
    setting(2,'Intros &amp; recaps','Ask me')+setting(4,'Sponsored segments','Ask me')+
    '<p>When a player labels a segment or provides chapter times, choose Skip or Keep watching. Playback continues if you ignore the prompt.</p>'+
    '<button class="primary" data-act="dismiss">Done</button>');
}
function menu(){
  dialog('menu','menu','One Browser',row('new','plus','New tab',mobile?'':'Ctrl+T')+row('home','home','Home')+
    row('bookmarks','saved','Bookmarks',String(prefs.bookmarks.length))+
    (active.url?row('back','back','Back')+(active.forward?row('forward','forward','Forward'):'')+row('reload','reload',active.loading?'Stop loading':'Reload')+row('reader','book','Reader mode')+row('add','plus','Add site shortcut'):'')+
    row('pip','float','Picture-in-picture')+row('music','music','Music mode')+
    '<button class="row skip-setting auto-pip" role="switch" aria-checked="'+prefs.autoPip+'" data-act="autoPip">'+
    icon('float')+'<span>Auto PiP for videos</span><strong>'+(prefs.autoPip?'On':'Off')+'</strong><i></i></button>'+
    row('skipper','skip','Auto-skipper',prefs.skipMask&1?'Ads on':'Ads off')+row('extensions','piece','Extensions')+
    '<hr>'+row('routes','globe','VPN & network',routeLabel())+row('protect','shield','Privacy protection',blocked+' blocked')+
    row('engines','search','Search engine',prefs.engine)+row('customize','tune','Customize')+row('clear','trash','Clear browsing data')+(mobile?row('quit','x','Close browser'):''));
}
function doAction(op,i){
  if(networkBusy&&op!=='quit')return;
  if(networkLock&&!['routes','rotate','setupVpn','setupOpenVpn','forgetVpn','wifiSettings','quit'].includes(op)){
    if(op==='dismiss')note('Apply your network settings to resume browsing.');
    return;
  }
  if(['home','reload','back','forward','pip','music','reader'].includes(op))firstVideo.cancel(active.id);
  switch(op) {
    case 'dismiss': if(panel==='error') doAction('home'); else dismiss(); break;
    case 'menu': menu();break;
    case 'autoPip':
      prefs.autoPip=!prefs.autoPip;
      if(prefs.autoPip)autoPipSession++;
      save();dismiss();
      note(prefs.autoPip?'Playing videos will open in PiP':'Auto PiP off');
      break;
    case 'engines':engineSettings();break;
    case 'chooseEngine':setEngine(Object.keys(engines)[i]);save();dismiss();break;
    case 'bookmarks':bookmarks();break;
    case 'bookmark':
      if(!active.url)bookmarks();
      else editBookmark(prefs.bookmarks.findIndex(([,url])=>url===active.url));
      break;
    case 'editBookmark':editBookmark(i);break;
    case 'openBookmark':visit(prefs.bookmarks[i][1]);break;
    case 'removeBookmark':prefs.bookmarks.splice(i,1);finishBookmark();break;
    case 'saveBookmark':{
      const name=$('bookmarkName').value.trim(),url=resolveAddress($('bookmarkUrl').value,false);
      if(!name||!url){document.querySelector('output').textContent='Enter a name and a valid web address.';break;}
      if(prefs.bookmarks.some((item,k)=>k!==i&&item[1]===url)){
        document.querySelector('output').textContent='This page is already bookmarked.';break;
      }
      if(i<0)prefs.bookmarks.unshift([name,url]);else prefs.bookmarks[i]=[name,url];
      finishBookmark();break;
    }
    case 'skipper':skipper();break;
    case 'skipSetting':
      prefs.skipMask^=i;save();syncSkipper();skipper();
      document.querySelector('.skip-setting[data-i="'+i+'"]').focus();
      break;
    case 'new': newTab();break;
    case 'home': send('dispose');Object.assign(active,{url:'',title:'',loading:false,error:'',back:false,forward:false});switchTo(active);break;
    case 'select': switchTo(tabs.find(t=>t.id===i));break;
    case 'close': {const reopen=panel==='tabs';closeTab(i);if(reopen&&tabs.length>1)doAction('tabs');else if(reopen)dismiss();break;}
    case 'tabs': dialog('tabs','tabs','Tabs',tabs.map(t=>'<div class="row '+(t===active?'active':'')+'"><button class="ellipsis" style="display:block;flex:1" data-act="select" data-i="'+t.id+'">'+esc(t.title||t.url||'New tab')+'</button><button title="Close" data-act="close" data-i="'+t.id+'">'+icon('x')+'</button></div>').join('')+row('new','plus','New tab'));break;
    case 'link': visit(prefs.links[i][1]);break;
    case 'retry': visit(active.url);break;
    case 'address': dismiss();$('address').focus();$('address').select();break;
    case 'back': if(!active.back)doAction('home');else {active.error='';dismiss();send('back');}break;
    case 'reload': if(active.url){dismiss();send(active.loading?'stop':'reload');}break;
    case 'capture':
      if(active.url&&!active.error&&!panel&&!mini)send('capture');
      break;
    case 'pip':case 'music':
      dismiss();
      if(active.url)send(op);
      else note('Open a page and start playback first.');
      break;
    case 'prev':case 'next':case 'play':case 'mute':send('media',{value:op});break;
    case 'forward':case 'reader':
      dismiss(); if(!active.url && op==='reader') note('Open an article to use reader mode.');else send(op);break;
    case 'customize': customize();break;
    case 'add': if(prefs.links.length>=8) {note('Edit or remove a shortcut in Customize first.');break;}edit(prefs.links.length);break;
    case 'edit':edit(i);break;
    case 'saveSite': {
      const u=resolveAddress($('siteUrl').value,false), n=$('siteName').value.trim();
      if(!u||!n){document.querySelector('output').textContent='Enter a name and a valid web address.';break;}
      prefs.links[i]=[n,u];save();renderLinks();dismiss();break;
    }
    case 'removeSite':prefs.links.splice(i,1);save();renderLinks();customize();break;
    case 'protect':
      dialog('protect','shield','Privacy protection','<p>One Browser blocked '+blocked+' network requests, popups or redirects this session. This count excludes hidden page elements.</p>'+
      ['Ad and tracker filtering','Popups and unwanted tabs blocked','Automatic cross-site redirects blocked','Clear site data on exit'].map(s=>'<div class="row">'+icon('check')+esc(s)+'</div>').join('')+
      '<hr><p>First-party cookies work during this session. Some in-stream ads and first-party tracking may remain.</p>'+row('routes','globe','VPN & network',routeLabel())+row('clear','trash','Clear browsing data'));break;
    case 'clear':
      dialog('clear','trash','Clear browsing data?','<p>This closes all tabs and removes session extensions, cookies, cached files and site storage. Your bookmarks, shortcuts and settings stay.</p><button class="primary" data-act="wipe">Clear and start fresh</button>');break;
    case 'routes':networkSettings();break;
    case 'rotate':applyNetwork();break;
    case 'stopOpenVpn':switchOpenVpn(false);break;
    case 'wipe':send('wipe',{proxy:route});break;
    case 'extensions':showExtensions();send(op);break;
    case 'removeExtension':send(op,{value:extensions[i].id});break;
    default: send(op);
  }
}
function miniState(mode){
  if(mode)firstVideo.cancel(active.id);
  clearTimeout(playerNoticeTimer);
  $('transportNote').hidden=true;
  cancelAnimationFrame(volumeFrame);volumeFrame=volumeHold=0;
  mini=mode;
  document.body.dataset.mini=mini;
  $('mini').classList.remove('native-controls');
  $('mini').hidden=!mini;
  $('art').style.backgroundImage='';
  $('art').classList.remove('loaded');
  if(!mini){render();place();}
}
const timeline=$('timeline');
function progress(value){
  if(!timeline.matches(':active'))timeline.value=value;
  timeline.style.setProperty('--progress',(timeline.value/10)+'%');
}
timeline.oninput=()=>progress(timeline.value);
timeline.onchange=()=>send('media',{value:'seek',ratio:Number(timeline.value)/1000});
const volume=$('volume'),speaker=$('speaker');
let volumeFrame=0,volumeHold=0;
function drawVolume(level){
  volume.value=level;
  volume.title=level+'%';
  volume.setAttribute('aria-valuetext',volume.title);
  volume.style.setProperty('--level',volume.title);
  const glyph=level===0?'silent':level<50?'quiet':'volume';
  if(speaker.dataset.icon!==glyph){speaker.innerHTML=icon(glyph);speaker.dataset.icon=glyph;}
  speaker.title=level===0?'Unmute':'Mute';
  speaker.setAttribute('aria-label',speaker.title);
}
volume.oninput=()=>{
  volumeHold=performance.now()+350;
  drawVolume(Number(volume.value));
  if(!volumeFrame)volumeFrame=requestAnimationFrame(()=>{
    volumeFrame=0;
    if(mini)send('media',{value:'volume',ratio:Number(volume.value)/100});
  });
};
let playerNoticeTimer;
function nowPlaying(info){
  if(!mini || !info)return;
  if(!mobile&&info.noNext){
    const message=$('transportNote');
    message.hidden=false;
    clearTimeout(playerNoticeTimer);
    playerNoticeTimer=setTimeout(()=>message.hidden=true,1800);
  }
  if(Number.isFinite(info.volume)&&!volume.matches(':active')&&performance.now()>=volumeHold){
    drawVolume(info.muted?0:Math.round(100*Math.max(0,Math.min(1,info.volume))));
  }
  $('trackName').textContent=info.title;
  $('artist').textContent=info.artist;
  $('transport').querySelector('[data-act=play]').innerHTML=icon(info.playing?'pause':'play');
  $('mini').classList.toggle('playing',!!info.playing);
  $('mini').classList.toggle('needs-tap',!!info.needsTap);
  if(typeof info.cover==='string'){
    const valid=/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(info.cover)&&info.cover.length<95000;
    $('art').style.backgroundImage=valid?'url('+info.cover+')':'';
    $('art').classList.toggle('loaded',valid);
  }
  timeline.disabled=!(info.duration>0);
  progress(info.duration>0?Math.round(1000*info.position/info.duration):0);
}
function receive(msg){
  const t=tabs.find(t=>t.id===msg.id);
  switch(msg.type){
    case 'init':
      mobile=!!msg.mobile;
      document.body.classList.toggle('mobile',mobile);
      try {const p=JSON.parse(msg.prefs);if(p&&Object.hasOwn(engines,p.engine)&&Array.isArray(p.links)) prefs=p;} catch {}
      if(!Array.isArray(prefs.bookmarks))prefs.bookmarks=[];
      prefs.autoPip=prefs.autoPip===true;
      setEngine(prefs.engine);
      if(!Number.isInteger(prefs.skipMask)||prefs.skipMask<0||prefs.skipMask>7)prefs.skipMask=7;
      syncSkipper();renderLinks();render();place();
      androidProfile=!!msg.vpnReady;
      if(options().vpn||options().mac||options().rotate){
        launchAddress=msg.url||'';
        startNetwork(options(),options().pool,true);
      }else if(msg.url)visit(msg.url);
      else if(!mobile)send('prepare');
      break;
    case 'external': if(networkLock){launchAddress=msg.url;break;}if(active.url)newTab();visit(msg.url);break;
    case 'networkResult':finishNetwork(msg);break;
    case 'openVpnPrepared':switchOpenVpn(true);break;
    case 'openVpnLost':openVpnLost();break;
    case 'vpnProfile':
      androidProfile=!!msg.ready;
      if(panel==='routes'){networkSettings();$('vpnOn').checked=androidProfile;$('vpnOn').onchange();}
      if(msg.error)note(msg.error);
      break;
    case 'page':
      if(!t) return;
      if(t===active)firstVideo.observe(msg);
      if(!t.error&&['url','title','back','forward','loading'].every(key=>t[key]===msg[key]))return;
      Object.assign(t,msg);
      if(t.loading && t.error){
        t.error='';
        if(t===active && panel==='error')dismiss();
      }
      render();break;
    case 'fail':
      if(!t)return;
      firstVideo.cancel(t.id);
      t.loading=false;t.error=msg.value;render();if(t===active)showError();break;
    case 'blocked':
      blocked=msg.value;$('counter').textContent=blocked?blocked+' blocked':'Protection active';break;
    case 'mini':miniState(msg.mode);nowPlaying(msg.info);break;
    case 'pipPanel':$('mini').classList.toggle('native-controls',!!msg.value);break;
    case 'media':nowPlaying(msg.info);break;
    case 'note':note(msg.value);break;
    case 'key':
      if(mini){if(msg.value==='escape')send('restore');break;}
      if(msg.value==='systemBack'){
        if(panel)doAction('dismiss');else if(active.url)doAction('back');else if(tabs.length>1)closeTab(active.id);else send('quit');
      } else if(msg.value==='escape'){if(panel)doAction('dismiss');else $('address').blur();}
      else doAction(msg.value,active.id);
      break;
    case 'extensions':extensions=msg.items;if(panel==='extensions')showExtensions();break;
    case 'clean':
      firstVideo.reset();
      tabs=[];extensions=[];newTab();receive({type:'blocked',value:0});note(msg.error||'Browsing data cleared');break;
  }
}
window.receive=receive;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
$('logo').innerHTML=mark;
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');
  if(el) doAction(el.dataset.act,Number(el.dataset.i));
  else if(e.target===$('shade'))doAction('dismiss');
});
document.addEventListener('keydown',e=>{
  if(mini){
    if(e.key==='Tab'||(e.target.matches('input[type=range],button')&&e.key!=='Escape'))return;
    if(e.key==='Escape')send('restore');
    if(e.key===' '&&e.target.tagName!=='BUTTON')doAction('play');
    e.preventDefault();return;
  }
  const action=(e.ctrlKey&&({l:'address',t:'new',w:'close',r:'reload',d:'bookmark',o:e.shiftKey?'bookmarks':''})[e.key.toLowerCase()])||({Escape:'escape',F5:'reload'})[e.key];
  if(action){e.preventDefault();receive({type:'key',value:action});}
  else if(e.key==='Enter'&&panel==='edit') doAction('saveSite',+$('sheet').querySelector('[data-act=saveSite]').dataset.i);
  else if(e.key==='Enter'&&panel==='bookmark'&&e.target.tagName==='INPUT')doAction('saveBookmark',+$('sheet').querySelector('[data-act=saveBookmark]').dataset.i);
});
$('address').onfocus=()=> $('address').select();
$('address').onblur=()=> $('address').value=active.url;
for(const name of Object.keys(engines))$('once').add(new Option(name,name));
$('search').onsubmit=e=>{e.preventDefault();visit($('query').value,$('once').value);};
$('location').onsubmit=e=>{e.preventDefault();visit($('address').value);};
window.addEventListener('resize',place);
renderLinks();newTab();send('ready');

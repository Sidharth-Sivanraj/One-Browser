// The trusted shell never sends a launch URL to a page until the selected network is ready.
let networkLock=false,networkBusy=false,launchAddress='',networkMessage='',lastCheck='',androidProfile=false;
let openVpnActive=false;
function options(){
  return prefs.network||{vpn:false,mac:false,profiles:[],pool:[],rotate:false};
}
function routeLabel(){
  if(networkLock)return 'Paused';
  if(openVpnActive)return 'OpenVPN';
  if(options().vpn)return 'VPN on';
  if(route)return 'Proxy';
  return options().mac?'MAC on':'Off';
}
function networkList(text,proxies){
  const rows=text.split(proxies?/\s+/:/\r?\n/).map(v=>v.trim()).filter(Boolean);
  const out=[];
  for(let value of rows){
    if(proxies){
      if(!/^https?:\/\/[a-z\d][\w.-]*:\d{1,5}$/i.test(value)||+value.split(':').pop()>65535||+value.split(':').pop()<1)
        throw Error('Use http://host:port or https://host:port without credentials.');
      value=value.toLowerCase().replace(/:\d+$/,s=>':'+Number(s.slice(1)));
    }else if(!/^[\p{L}\p{N}][\p{L}\p{N} ._()\-]{0,127}$/u.test(value))
      throw Error('Enter Windows VPN profile names, one per line. Use letters, numbers, spaces, dots, dashes, parentheses or underscores.');
    if(!out.includes(value))out.push(value);
  }
  if(out.length>100)throw Error('Use up to 100 entries.');
  return out;
}
function chooseRoute(list,last){
  const other=list.filter(v=>v!==last);
  return other.length?other[Math.floor(Math.random()*other.length)]:list[0]||'';
}
function networkSettings(){
  const n=options();
  if(openVpnActive){
    dialog('routes','globe','VPN & network',
      '<p id="netStatus">OpenVPN connected · Browser only</p>'+
      '<p>Web traffic uses your profile for this session. Closing the browser disconnects it. Disconnecting closes all tabs and clears site data.</p>'+
      '<button class="primary" data-act="stopOpenVpn">Disconnect OpenVPN</button>');
    return;
  }
  const toggle=(id,label,on)=>'<label class="net-option"><span>'+label+'</span><input id="'+id+'" type="checkbox" role="switch" '+(on?'checked':'')+'></label>';
  dialog('routes','globe','VPN & network',
    '<p id="netStatus" role="status">'+esc(networkMessage||lastCheck||('Current route · '+(route||'System network')))+'</p>'+
    '<details id="openVpn"><summary>Built-in OpenVPN · Browser only</summary>'+
    '<p>For Proton VPN, sign in at account.protonvpn.com in your usual browser. Under Downloads, get a current .ovpn file for a single server. Find your OpenVPN credentials under Account. Use a trusted profile only.</p>'+
    '<p>This session uses a local proxy for web traffic. Other apps and some real-time connections are outside the tunnel. Connecting closes tabs, clears site data and checks the exit using ipify. Your login is kept in memory for this session.</p>'+
    (n.vpn||n.rotate||n.mac||route?'<p>Turn off launch options and clear proxies, then apply before connecting.</p>':
      '<button class="primary" data-act="setupOpenVpn">Import .ovpn and connect</button>')+'</details>'+
    toggle('vpnOn','VPN on launch',n.vpn)+
    '<div id="vpnConfig">'+(mobile?
      '<p>'+ (androidProfile?'An IKEv2 profile is saved by Android.':'Add a provider’s IKEv2 account. Android stores your VPN credentials.')+'</p>'+
      row('setupVpn','tune',androidProfile?'Update VPN profile':'Set up VPN profile')+(androidProfile?row('forgetVpn','trash','Remove VPN profile'):''):
      '<label>Windows VPN profiles, one per line<textarea id="profiles" rows="2" autocomplete="off" placeholder="Enter a saved VPN name">'+esc(n.profiles.join('\n'))+'</textarea></label>'+
      row('setupVpn','tune','Open Windows VPN settings'))+
      '<p>Requires a VPN provider. '+(mobile?'Choose a provider with rotating exits. ':'A different saved profile is preferred on launch. ')+
      'The VPN affects the device. Close the browser or switch off to disconnect a VPN started here.</p></div>'+
    (mobile?row('wifiSettings','tune','Wi-Fi MAC privacy','Android settings'):
      '<hr>'+toggle('macOn','Rotate Ethernet MAC on launch',n.mac)+
      '<p>Requires administrator approval and a supported wired adapter. Briefly disconnects all apps. Switch off and apply to restore the adapter default.</p>')+
    '<details id="proxySection" '+(!n.vpn&&(routes.length||n.pool.length)?'open':'')+'><summary>Proxy routes</summary>'+
      '<label>Trusted proxies, one per line<textarea id="pool" rows="3" placeholder="https://proxy.example.com:8443" spellcheck="false" autocomplete="off">'+esc((n.rotate?n.pool:routes).join('\n'))+'</textarea></label>'+
      toggle('autoRoute','Save and rotate proxies on launch',n.rotate)+
      '<p>Leave empty to use the system network. A single endpoint must provide its own rotating exits.</p></details>'+
    '<p id="ipNotice">Before browsing, ipify checks the public IPv4 through the chosen route. Only a hash of the last result is saved locally. A repeated or unavailable address pauses browsing.</p>'+
    '<p>Applying closes tabs and clears session data.</p>'+
    '<button class="primary" data-act="rotate">'+(networkLock?'Retry or apply changes':'Apply and restart session')+'</button>'+
    (networkLock?row('quit','x','Close browser'):''));
  const update=()=>{
    const vpn=$('vpnOn').checked;
    $('vpnConfig').hidden=!vpn;
    $('proxySection').hidden=vpn;
    $('ipNotice').hidden=!vpn&&!$('autoRoute').checked;
  };
  $('vpnOn').onchange=$('autoRoute').onchange=update;
  update();
}
function applyNetwork(){
  try{
    const vpn=$('vpnOn').checked,mac=!mobile&&$('macOn').checked;
    const profiles=vpn&&!mobile?networkList($('profiles').value,false):[];
    const pool=vpn?[]:networkList($('pool').value,true);
    const rotate=!vpn&&$('autoRoute').checked;
    if(vpn&&mobile&&!androidProfile)throw Error('Set up your VPN profile first.');
    if(vpn&&!mobile&&!profiles.length)throw Error('Add a saved Windows VPN name first.');
    if(rotate&&!pool.length)throw Error('Enter a rotating proxy or a list of proxies first.');
    const previous=options();
    const next={vpn,mac,profiles,rotate,pool:rotate?pool:[],last:previous.last||'',tag:previous.tag||''};
    startNetwork(next,pool,false);
  }catch(err){document.querySelector('#sheet output').textContent=err.message;}
}
function startNetwork(n,pool,startup){
  if(networkBusy)return;
  networkLock=networkBusy=true;
  networkMessage='';
  const verify=!!(n.vpn||n.rotate||n.openvpn);
  // Persist explicit opt-in before starting so a failed check cannot be bypassed by restarting.
  const restore=!!options().mac&&!n.mac;
  if(!n.openvpn&&(verify||n.mac)&&!restore){
    prefs.network=n;save();
  }
  pendingRoute={n,pool,verify,remaining:[...(n.vpn?n.profiles:pool)],tried:0};
  dialog('connecting','globe','Preparing network','<p>Waiting for '+(n.mac?'Ethernet approval and ':'')+(verify?'a public IP check':'the network change')+'…</p>');
  tryRoute(startup,restore);
}
function tryRoute(startup,restore){
  const {n,remaining,verify}=pendingRoute;
  const selected=chooseRoute(remaining,n.last||route);
  const profile=n.vpn?selected:'',proxy=n.vpn?'':selected;
  Object.assign(pendingRoute,{profile,proxy,remaining:remaining.filter(v=>v!==selected)});
  pendingRoute.tried++;
  send('network',{startup,profile,proxy,verify,vpn:n.vpn,mac:n.mac,restore,openvpn:!!n.openvpn});
}
function switchOpenVpn(connect){
  startNetwork({vpn:false,mac:false,profiles:[],pool:[],rotate:false,openvpn:connect},[],false);
}
function openVpnLost(){
  if(!openVpnActive||networkBusy)return;
  openVpnActive=false;networkLock=true;
  networkMessage='OpenVPN disconnected. Browsing paused. Reconnect or apply system settings.';
  networkSettings();
}
function finishNetwork(msg){
  if(!pendingRoute)return;
  const {n,pool,profile,proxy,verify}=pendingRoute;
  let error=msg.error;
  if(!error&&verify){
    if(!/^[a-f0-9]{64}$/i.test(msg.tag||''))error='Could not verify the public IPv4. Check the connection and retry.';
    else if(n.tag===msg.tag)error='The public IPv4 is unchanged. Choose a different exit and retry.';
    if(error&&pendingRoute.remaining.length&&pendingRoute.tried<3){
      tryRoute(false,false);return;
    }
  }
  networkBusy=false;pendingRoute=null;
  openVpnActive=false;
  if(error){
    networkMessage='Browsing paused. '+error;
    if(profile||proxy)n.last=profile||proxy;
    if(!n.openvpn&&(verify||n.mac)&&!(options().mac&&!n.mac)){prefs.network=n;save();}
    networkSettings();return;
  }
  lastCheck=verify?(n.tag?'Public IPv4 changed at the last check.':'First IPv4 check complete. Future launches require a different address.'):'';
  n.tag=verify?msg.tag:'';
  n.last=profile||proxy;
  if(n.openvpn){
    openVpnActive=true;
    lastCheck='OpenVPN connected · Browser only';
  }else if(verify||n.mac){if(!verify)n.last='';prefs.network=n;}else delete prefs.network;
  networkMessage='';routes=pool;route=proxy;
  save();send('networkReady');networkLock=false;
  firstVideo.reset();
  tabs=[];extensions=[];newTab();receive({type:'blocked',value:0});
  note(lastCheck||(n.mac?'Ethernet MAC rotated.':'Network settings applied.'));
  const url=launchAddress;launchAddress='';
  if(url)visit(url);else if(!mobile)send('prepare');
}

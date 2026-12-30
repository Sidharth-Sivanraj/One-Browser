// This state lives in the browser UI, shared across tabs and independent of site storage.
function youtubeVideoKey(address){
  try {
    const url=new URL(address);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||
       !['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(url.hostname))return '';
    const key=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:shorts|live)\/([\w-]+)\/?$/)?.[1];
    return key&&/^[\w-]+$/.test(key)?key:'';
  } catch {return '';}
}

function firstVideoRecovery(check){
  let pending=null,used=false;
  function cancel(id){
    if(!pending||pending.id!==id)return;
    clearTimeout(pending.timer);
    pending=null;
  }
  function reset(){
    if(pending)cancel(pending.id);
    used=false;
  }
  function observe({id,url,loading}){
    if(used&&pending?.id!==id)return;
    const key=youtubeVideoKey(url);
    if(pending&&key!==pending.key){cancel(id);return;}
    if(!key)return;
    if(!pending){
      used=true;
      pending={id,key};
    }
    // YouTube may navigate to a theme-specific URL for the same video.
    // Reloading the identical address (including a blank-page retry) counts as a refresh.
    if(pending.loading===false&&loading&&pending.url===url){cancel(id);return;}
    pending.url=url;
    // Title and history notifications must not extend the deadline.
    if(pending.loading===loading)return;
    pending.loading=loading;
    clearTimeout(pending.timer);
    pending.timer=setTimeout(()=>{
      const address=pending.url;
      pending=null;
      check(id,address);
    },loading?6000:2500);
  }
  return {observe,cancel,reset};
}

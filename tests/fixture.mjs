import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
const article='<article><h1>The evening lake</h1><div class="ad-banner">Ad should be invisible</div><p>The mountains were glowing in the last light of the day. Long shadows fell across the lake and the water turned from pink to dark blue.</p></article>';
const first = new Set();
const server=createServer((req,res)=>{
  if(req.url==='/playlist'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
    res.end(readFileSync(new URL('playlist.html',import.meta.url)));return;
  }
  if(req.url==='/first-video'||req.url.startsWith('/watch?')){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
    res.end(readFileSync(new URL('first-video.html',import.meta.url)));return;
  }
  if(req.url==='/ad-handoff'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
    res.end(readFileSync(new URL('ad-handoff.html',import.meta.url)));return;
  }
  if(req.url==='/skip-corner'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
    res.end(readFileSync(new URL('skip-corner.html',import.meta.url)));return;
  }
  if(req.url==='/simulate-youtube.js'){
    const bundled=readFileSync(new URL('../.build/assets/filter.js',import.meta.url),'utf8');
    res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});
    res.end(bundled.replaceAll('location.hostname',"'www.youtube.com'").replaceAll('__oneSkipConfig','__oneCornerTest'));return;
  }
  if(req.url==='/skipper'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
    res.end(readFileSync(new URL('skipper.html',import.meta.url)));return;
  }
  if(req.url==='/player'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
    res.end(readFileSync(new URL('player.html',import.meta.url)));return;
  }
  if(req.url==='/art.jpg'){res.writeHead(200,{'Content-Type':'image/jpeg'});res.end(readFileSync(new URL('../shared/lake.jpg',import.meta.url)));return;}
  if(req.url==='/empty-first'||req.url==='/drop-first'){
    if(!first.has(req.url)){
      first.add(req.url);
      if(req.url==='/drop-first'){req.socket.destroy();return;}
      res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
      res.end('<!DOCTYPE html><body></body>');return;
    }
    res.end('<title>Recovered</title><p>Loaded on retry</p>');return;
  }
  if(req.url==='http://route-check.invalid/check'){res.writeHead(200,{'Content-Type':'text/plain'});res.end('203.0.113.17');return;}
  if(req.url==='http://route-check.invalid/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<title>Local proxy OK</title>');return;}
  if(req.url==='/hop') {res.writeHead(302,{Location:'http://localhost:41872/landing'});res.end();return;}
  res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
  res.end('<!DOCTYPE html><title>Local test</title><meta name="viewport" content="width=device-width,initial-scale=1">'+article+
   '<script>window.open("https://example.org");fetch("/adserver/script").then(r=>document.body.dataset.status=r.status).catch(()=>document.body.dataset.status="blocked");if(location.hostname!=="localhost")setTimeout(()=>location.assign("http://localhost:41872/landing"),600)</script>');
});
server.listen(41872,'127.0.0.1',()=>console.log('Fixture ready'));

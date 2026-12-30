import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs';
const read = f => readFileSync('shared/'+f,'utf8');
const out = '.build/assets/';
mkdirSync(out,{recursive:true});
const css=read('shell.css').replace('LAKE',readFileSync('shared/lake.jpg').toString('base64'));
const code = ['icons.js','network.js','first-video.js','shell.js'].map(read).join('\n');
new Function(code);
const html=read('shell.html').replace('/*INLINE*/',()=>css).replace('/*CODE*/',()=>code);
if(Buffer.byteLength(html,'utf16le')>2000000) throw Error('Shell exceeds WebView2 limit');
writeFileSync(out+'shell.html',html);
for (const f of ['filter.js','reader.js','empty.js','video-check.js','paths.txt','domains.txt','extra-domains.txt','blocklist-license.txt']) {
  if(f.endsWith('.js')) new Function(read(f));
  if(f==='filter.js'){
    new Function(read('media.js'));
    new Function(read('skipper.js'));
    writeFileSync(out+f,[read(f),read('skipper.js'),read('media.js')].join('\n'));
  } else copyFileSync('shared/'+f,out+f);
}

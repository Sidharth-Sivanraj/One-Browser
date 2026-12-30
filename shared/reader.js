(() => {
  const current = document.getElementById('one-browser-article');
  if (current) { current.remove(); return 'closed'; }
  const ignore = 'header nav,nav,footer,aside,form,script,style,button,[aria-hidden="true"],[hidden],.comments,.related,.advertisement,.ads,.ad';
  const visible = el => !el.closest(ignore) && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  const collect = root => [...root.querySelectorAll('h2,h3,p,pre,li,blockquote,figcaption')]
    .filter(el => visible(el) && !el.querySelector('p,li,pre,blockquote'))
    .map(el => [el.localName, el.innerText.trim()]).filter(([,text]) => text);
  if (!document.body) return 'empty';
  const candidates = [...document.querySelectorAll('article,[itemprop="articleBody"],main,[role="main"],.post-content,.entry-content')].slice(0,40);
  const score = el => [...el.querySelectorAll('p')].reduce((sum,p) => sum + (visible(p) ? p.textContent.length : 0), 0);
  const ranked = candidates.map(el => [el,score(el)]).sort((a,b) => b[1]-a[1]);
  const root = ranked.find(([el,n]) => n >= ranked[0][1]*0.7 && el.matches('article,[itemprop="articleBody"],.post-content,.entry-content'))?.[0] || ranked[0]?.[0] || document.body;
  let blocks = collect(root);
  if (blocks.map(b => b[1]).join(' ').length < 90) {
    blocks = root.innerText.trim().split(/\n+/).filter(s => s.length > 20).map(s => ['p',s]);
    if (blocks.map(b => b[1]).join(' ').length < 90) return 'empty';
  }
  const title = (root.querySelector('h1') || document.querySelector('h1'))?.innerText || document.title;
  const holder = document.createElement('div');
  holder.id = 'one-browser-article';
  holder.style.cssText = 'all:initial!important;display:block!important;position:fixed!important;inset:0!important;z-index:2147483647!important';
  const shadow = holder.attachShadow({mode:'closed'});
  shadow.innerHTML = '<style>' +
    '*{box-sizing:border-box}section{height:100%;overflow:auto;overscroll-behavior:contain;background:var(--bg);color:var(--ink);font:20px/1.8 Georgia,serif;overflow-wrap:anywhere;color-scheme:light}' +
    'nav{position:sticky;top:0;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:12px;background:inherit;border-bottom:1px solid #8885;font:14px system-ui}' +
    'button{padding:8px 12px;color:inherit;background:#8882;border:0;border-radius:9px;cursor:pointer;font:inherit}button:hover{background:#8884}label{display:flex;align-items:center;gap:8px}input{width:100px;accent-color:#9a70df}' +
    'article{max-width:39em;margin:auto;padding:2em 6% 6em;box-sizing:content-box}h1,h2,h3{line-height:1.24;letter-spacing:-.025em}h1{font-size:2em;margin:.45em 0 1em}small{font:14px system-ui;opacity:.72}pre{white-space:pre-wrap;font-size:.88em}blockquote{border-left:3px solid #a989cd;padding-left:1em;margin-left:0}figcaption{font-style:italic;font-size:.9em}' +
    '@media(max-height:215px){nav,small{display:none}article{padding:8px 12px;font-size:13px;line-height:1.45}h1{font-size:1.15em;margin:0 0 6px}p{margin:0 0 9px}}' +
    '</style><section tabindex="0"><nav><button id="less" aria-label="Smaller text">A−</button><button id="more" aria-label="Larger text">A+</button><label>Warmth<input type="range" min="0" max="100" value="30"></label><button id="theme">Dark mode</button><button id="exit">Close ×</button></nav><article></article></section>';
  const section = shadow.querySelector('section'), article = shadow.querySelector('article');
  const add = (tag,text) => {
    const item = document.createElement(tag);
    item.textContent = text;
    article.append(item);
  };
  add('small', location.hostname + '  ·  ' + Math.ceil(blocks.map(b=>b[1]).join(' ').split(/\s+/).length / 225) + ' min read');
  add('h1', title);
  blocks.forEach(([tag,text]) => add(tag,text));
  let size = 20, dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const warmth = shadow.querySelector('input'), theme = shadow.getElementById('theme');
  const paint = () => {
    const t = warmth.value / 100;
    section.style.setProperty('--bg',dark ? 'rgb('+(23+t*22)+',24,'+(30-t*12)+')' : 'rgb(255,'+(255-t*25)+','+(255-t*70)+')');
    section.style.setProperty('--ink',dark ? '#ede4d6' : '#262129');
    theme.textContent = dark ? 'Light mode' : 'Dark mode';
    section.style.fontSize = size + 'px';
  };
  theme.onclick = () => { dark = !dark; paint(); };
  warmth.oninput = paint;
  shadow.getElementById('less').onclick = () => { size = Math.max(14,size-2); paint(); };
  shadow.getElementById('more').onclick = () => { size = Math.min(36,size+2); paint(); };
  shadow.getElementById('exit').onclick = () => holder.remove();
  section.onkeydown = e => { if (e.key === 'Escape') holder.remove(); };
  document.documentElement.append(holder);
  paint();
  section.focus();
  return 'opened';
})()

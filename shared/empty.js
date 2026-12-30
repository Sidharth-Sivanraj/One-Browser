(() => {
  if (document.readyState !== 'complete' || document.contentType !== 'text/html' || !document.body) return false;
  if (document.querySelector('iframe,video,audio,img,svg,canvas,object,embed,input,textarea,button,[role="application"]') || document.body.innerText.trim()) return false;
  // Custom elements can paint an entire page inside their shadow tree.
  return ![...document.body.children].some(el => el.shadowRoot || el.localName.includes('-') || el.offsetHeight > 0);
})()

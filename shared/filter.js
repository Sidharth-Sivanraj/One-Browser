(() => {
  'use strict';
  if (window.__oneShield) return;
  Object.defineProperty(window, '__oneShield', {value: true});
  const host = location.hostname;
  const site = name => host === name || host.endsWith('.' + name);
  const youtube = site('youtube.com') || site('youtube-nocookie.com');
  const twitch = site('twitch.tv');
  const css = [
    'ins.adsbygoogle', '.adsbygoogle', '[data-ad-client]', '[data-ad-slot]',
    '[data-ad-unit]', '[data-ad-unit-id]', '[data-advertisement]', '[data-google-query-id]',
    '[id^="div-gpt-ad"]', '[id^="google_ads_iframe"]', '[id^="ad-container-"]',
    '[id^="ad-slot-"]', '[id^="taboola-"]', '[id^="outbrain_widget"]',
    'iframe[src*="doubleclick.net/"]', 'iframe[src*="googlesyndication.com/"]',
    'iframe[title="Advertisement" i]', '[aria-label="Advertisement" i]',
    '.ad', '.ads', '.advert', '.advertisement', '.advertisements', '.advertorial',
    '.ad-container', '.ad-wrapper', '.ad-banner', '.ad-slot', '.ad-unit', '.ad-box',
    '.ad-placement', '.ad-placeholder', '.ad-label', '.ads-container', '.adblock-container',
    '.banner-ad', '.display-ad', '.native-ad', '.sponsored-post', '.sponsored-content',
    '.outbrain', '.OUTBRAIN', '.taboola', '.trc_rbox', '#ad-banner', '#ad-container',
    '#ads', '#ad_popup', '.ad-popup', '.popup-ad', '.popup-ads', '.sticky-ad',
    '#interads', '#ad_banner', '.adBanner', '.ad_widget', '.an-advert-banner',
    'iframe[src*=".amazon-adsystem.com/"]', 'iframe[src*=".bannersnack.com/"]',
    'ins[data-ad-format]', '.code-block:has(>ins.adsbygoogle)', '.interstitial-ad',
    '[data-ad-type="native"]', '[data-ad-format="autorelaxed"]',
    '#AlternateMessage a[href*="ref=as_li_"]', 'a[href*="ref=as_li_"]:has(>img:only-child)'
  ];
  if(site('canyoublockit.com')){
    // Target the fallback banner and the ad overlay. Keep instructions,
    // examples and the site's own test results intact.
    css.push('#AlternateMessage:has(a[href*="amazon."])','#interads-bar',
      'img[src*="/2021/04/Custom-Image.jpg"]','.an-sponsored');
  }
  if (youtube) css.push('ytd-ad-slot-renderer','ytm-ad-slot-renderer','ytd-display-ad-renderer',
    'ytd-promoted-video-renderer','ytm-promoted-sparkles-web-renderer','ytm-promoted-video-renderer',
    'ytd-promoted-sparkles-web-renderer','ytd-in-feed-ad-layout-renderer','ytd-banner-promo-renderer',
    'ytd-player-legacy-desktop-watch-ads-renderer','ytd-companion-slot-renderer',
    'ytd-action-companion-ad-renderer','#masthead-ad','#player-ads','.ytp-ad-overlay-container',
    '.ytp-ad-image-overlay','.ytp-ad-text-overlay','ytd-rich-item-renderer:has(ytd-ad-slot-renderer)');
  if (twitch) css.push('[data-a-target="video-ad-overlay"]',
    '[data-test-selector="ad-banner-default-text"]','.stream-display-ad','.channel-skins-content',
    '[data-a-target="stream-display-ad"]','[data-test-selector="display-ads"]');
  if (site('google.com')) css.push('#tads','#tadsb','[data-text-ad]');
  if (site('reddit.com')) css.push('shreddit-ad-post','.promotedlink');
  if (site('duckduckgo.com')) css.push('[data-testid="ad"]','.result--ad');
  if (site('timesofindia.indiatimes.com')) {
    css.push('[id^="div-gpt-"]','.adsbox','.ad1','.ad_wdgt','[data-adunit]','.timespoint-ad','.adslot');
    if (location.pathname==='/defaultinterstitial.cms' && window===window.top) {
      document.addEventListener('DOMContentLoaded',()=>{
        try {
          const dest=new URL(location.href).searchParams.get('b');
          if(!dest?.startsWith('/'))return;
          const target=new URL(dest,location.origin);
          if(target.origin!==location.origin||target.pathname===location.pathname||target.username||target.password)return;
          // The interstitial sets its own seen flag. Limit our shortcut to once per 30s to avoid a loop.
          const key='one-interstitial-at',now=Date.now();
          if(now-Number(sessionStorage.getItem(key)||0)<30000)return;
          sessionStorage.setItem(key,String(now));
          location.replace(target.href);
        }catch{}
      },{once:true});
    }
  }
  const style = document.createElement('style');
  // Separate rules keep an unsupported selector from disabling the entire list.
  style.textContent = css.map(s=>s+'{display:none!important;visibility:hidden!important;height:0!important;}').join('\n');
  const mount = () => {
    if (!document.documentElement) return;
    try {
      const rules=new CSSStyleSheet();
      rules.replaceSync(style.textContent);
      document.adoptedStyleSheets=[...document.adoptedStyleSheets,rules];
    } catch { (document.head || document.documentElement).append(style); }
    observer.disconnect();
  };
  const observer = new MutationObserver(mount);
  observer.observe(document, {childList:true});
  mount();

  try { Object.defineProperty(window, 'open', {value: () => null, writable:false, configurable:false}); } catch {}
  // Keep intentional clicks in this tab. A script-created window never receives a handle.
  document.addEventListener('click', event => {
    const link = event.composedPath().find(el => el.tagName === 'A' && el.href);
    if (!link) return;
    link.removeAttribute('ping');
    if (!event.isTrusted) return;
    if (link.target && !/^_(self|parent|top)$/i.test(link.target)) link.target = '_self';
    try {
      let url = new URL(link.href);
      if (site('duckduckgo.com') && url.pathname === '/l/' && url.searchParams.has('uddg'))
        url = new URL(url.searchParams.get('uddg'));
      if (!/^https?:$/.test(url.protocol)) return;
      for (const key of [...url.searchParams.keys()])
        if (/^(utm_.+|fbclid|gclid|msclkid|dclid|mc_cid|mc_eid|ttclid|twclid)$/i.test(key))
          url.searchParams.delete(key);
      if (url.href !== link.href) link.href = url.href;
    } catch {}
  }, true);
  document.addEventListener('submit', e => {
    if (e.target.target === '_blank') e.target.target = '_self';
  }, true);
})();

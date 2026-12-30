// Run once in the current top-level page. A fully rendered watch page can
// still have an empty player, so the generic blank-page test is insufficient.
(() => {
  if(document.hidden || document.fullscreenElement || document.pictureInPictureElement ||
     document.activeElement?.matches('input,textarea,[contenteditable="true"],[role="textbox"]'))return false;
  const visible=selector=>Array.from(document.querySelectorAll(selector)).some(el=>el.getClientRects().length);
  if(visible('dialog[open],[role="dialog"],ytd-consent-bump-v2-lightbox,ytm-consent-bump-v2-renderer'))return false;
  const player=document.querySelector('ytd-reel-video-renderer[is-active] #movie_player, #movie_player, #player .html5-video-player');
  if(player?.matches('.ad-showing,.ad-interrupting'))return false;
  const video=player?.querySelector('video.html5-main-video,video') ||
              document.querySelector('#player video, #player-container video, video.html5-main-video');
  if(video?.played.length || video?.ended || (video?.currentTime>0 && video.readyState>=2))return false;
  const status=window.ytInitialPlayerResponse?.playabilityStatus?.status;
  if(['LOGIN_REQUIRED','AGE_CHECK_REQUIRED','LIVE_STREAM_OFFLINE','UNPLAYABLE','CONTENT_CHECK_REQUIRED'].includes(status))return false;
  if(video?.error || visible('.ytp-error-content,.ytp-error-display'))return true;
  if(visible('.ytp-large-play-button,.ytp-cued-thumbnail-overlay,ytm-player-control-overlay-renderer .icon-play'))return false;
  if(!video || video.readyState<2)return true;
  // A cued, paused player may be waiting for a tap, especially on Android.
  return !video.paused && video.currentTime===0;
})()

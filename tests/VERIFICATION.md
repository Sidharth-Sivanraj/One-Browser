# Build verification

## 1.5.0 on Windows and Android

The Windows WebView2 test host and an Android API 37 emulator visited the [Can You Block It](https://canyoublockit.com/) Simple, eXtreme, Web Banners, Native Ads, Pop-Under Ads, Push Notification Ads, Content Blockers, Adblock Detector and Alternate Content pages. Android's Alternate Content page had a DNS failure on its first run and loaded on retry.

| Check | Windows x64 | Android emulator |
| --- | --- | --- |
| Test pages loaded | 9 of 9 | 9 of 9 |
| Pages with visible matched ad elements | 0 | 0 |
| Pages with a large fixed overlay detected | 0 | 0 |
| Scripted popup returned no window | 9 of 9 | 9 of 9 |
| Web notifications | Permission ungranted | API unavailable |

These are observations from the browser's own DOM checks. They do not certify a score, exercise every interactive trigger or establish what other visitors will see. The tests leave the site's detection messages and explanations visible. Ad availability and placement can vary.

The silent local playlist checked automatic video PiP, Next in both players, expansion and the camera button. Windows saved a PNG in its isolated test folder. Android saved the visible page without the toolbar in Pictures. An Android update over 1.4.3 installed successfully. On the emulator, Next advanced playback in both players after a tap on the page. A fresh muted autoplay session could change items and then require a tap to start playback again. The ARM64 APK was packaged and signature-checked. Hardware testing on a OnePlus 8 remains outstanding.

All 54 browser tests and three Go tests passed. The local VPN tests covered profile and certificate-name requirements, rejection of file references, DNS failure without a direct connection, HTTP forwarding and CONNECT tunneling. Both packaged helpers rejected a dummy invalid profile. The Windows isolated network test verified a repeated exit pauses browsing. No real VPN credentials, live Proton VPN connection or device adapter changes were used.

## Android YouTube video PiP in 1.4.3

On the API 37 emulator, the silent `/player#pip-youtube` fixture paused twice during entry on 1.4.2 and remained paused. On 1.4.3 it recorded zero pauses on entry. The playback clock advanced in the floating window and continued after expansion. Double-tapping to enlarge the window kept the video in frame. The same page also kept playing in Music mode.

The test page simulates a delayed reaction to a hidden player or a small viewport. For a fully visible YouTube video, Android now clips and scales the original WebView to the video bounds. Offscreen videos use the previous layout. Android can still require a tap on the page before accepting Play on a previously autoplayed video. With that tap, manual Pause and Play both worked in the floating player.

For a framed video that was already playing, the browser can resume up to twice in the three seconds following the Android PiP entry check. This covers separate pauses from focus and layout changes. An explicit Pause cancels recovery. The automatic check never runs from the recurring player status poll.

The stricter `/player#pip-youtube-late` test forced two pauses. The signed build resumed twice, showed a moving clock in PiP and continued playing after expansion. All 44 Node tests passed, including a replay of the resize timings recorded on the emulator. The APK installed over 1.4.2, passed v2 and v3 signature verification and matched the nine bundled assets.

The emulator tests used a local simulated player. A OnePlus 8 user separately confirmed that YouTube video PiP worked with the signed 1.4.3 update.

## Android picture-in-picture in 1.4.2

The `/player#pip-resize` fixture plays a silent canvas stream, displays elapsed time and counts pauses. It deliberately pauses once if the webpage shrinks to a PiP-sized height. In 1.4.1 both floating modes stayed paused in this test. In 1.4.2 the video resumed after the resize and music mode kept the page at its original dimensions, avoiding that pause. The test reported one pause for video and zero for music after raising the player from mute to 5% and returning to the page. Both playback clocks advanced.

Manual Pause and Play were tested through the Android system controls. An explicit Play or unmute command temporarily permits playback on the active WebView for the duration of that command. The normal gesture requirement returns on completion, on navigation or after a 500 ms fallback timeout. The automatic entry check does not change this policy.

WebView can deny Play on a stream that started automatically while muted, was unmuted and then paused. In this case, both modes show a prompt to expand the window and tap Play on the webpage. The browser does not repeatedly try to restart playback.

All 39 Node tests passed, including cases where the viewport shrinks before or after Android reports the PiP transition, and when a user pauses during a delayed resize. The Android build installed over 1.4.1 in an API 37 emulator. The APK passed v2 and v3 signature checks and contained the nine expected shared assets. These checks cover a simulated site and player state. A physical OnePlus 8, live streaming services and audible playback were not tested. The Windows release remains 1.4.1.

## First YouTube video in 1.4.1

- The Windows test build and a separate Android emulator test build recognized the local fixture as a video site. Starting on `/first-video`, the test changed the address with the History API and left a video without a source. The browser reloaded the watch page exactly once, preserving the playlist and timestamp. The new document played a silent canvas stream and opened a second stalled video. The second video loaded once and stayed put. In a fresh session, a healthy first video played through the check without a reload.
- The Windows integration test uses `ONE_CHECK_FIRST=1` with `node tests/fixture.mjs`. The Android check used a debug copy with `10.0.2.2` added to the test shell's video hosts. The release packages exclude that test address.
- With `ONE_CHECK_WATCH=1` the isolated Windows test opened a real YouTube watch page with media requests deliberately blocked. YouTube navigated through its theme update. The player reported zero frames and the browser issued one reload. The test observed the reloaded document for more than seven seconds without another reload. This exercised YouTube's page layout. Actual playback recovery on the user's connection remains unverified.
- All 25 Node tests passed, including cancellation, tab and session scope, in-page navigation, theme updates, URL preservation and player state. The local ad handoff test clicked Skip once on both platforms. Android 1.4.1 installed over 1.4 and passed APK v2 and v3 signature checks. Both release archives contained the same nine verified browser assets. Each Windows folder matched the ZIP.

## Ad transition and network controls in 1.4

- A synthetic playable response with three explicit ad entries retained its video format and had zero ad entries after filtering. A separate 14-second silent track simulated the fallback for ads that had already started. Version 1.3.1 jumped to 14.000 seconds. Version 1.4 advanced to 13.700 seconds and let the media element end naturally. The test inserted a delayed, initially disabled end card. The enabled Skip control was clicked once in 0.9 ms on Windows and 1.9 ms on the Android emulator. Both returned to normal playback without clicking Sign up. These timings exclude the wait for the control. A live YouTube ad was not reproduced.
- Use `ONE_CHECK_HANDOFF=1` with the Windows test build and local fixture, or visit `http://10.0.2.2:41872/ad-handoff` in the emulator.
- With `ONE_CHECK_NETWORK=1`, the Windows test used a local proxy and a fixed test IPv4. It accepted the first result and blocked the next identical result, including a pending navigation. It then disabled rotation and returned to normal browsing. VPN dialing and Ethernet modification are disabled in the Windows test binary. The Windows Ethernet helper passed read-only inspection. The Android IKEv2 setup form opened and cancelled without provisioning a profile.
- No real VPN, external IP-check request or physical MAC change was used in these checks. Actual VPN login, public exit rotation and Ethernet driver behavior after a change remain unverified. Android 1.4 installed over 1.3.1 and passed APK v2 and v3 signature checks. Both release packages matched the eight expected shared assets.
- All 18 Node tests passed, including startup gating, selection of another VPN profile, handling missing or repeated public IPs, Ethernet opt-in, selective player response filtering and the 0.3-second playback tail.

## Lower-right Skip control in 1.3.1

The local fixture uses the bundled YouTube detector on a simulated player without ad labels or ad classes. On Windows 1.3 missed all five controls. In 1.3.1 the first four were clicked before the next animation frame on both platforms. The last control deliberately registered its handler 45 ms late. The detector retried it. Neither test clicked an unrelated control.

| Control | Windows | Android emulator |
| --- | ---: | ---: |
| Enabled in place | 1.2 ms | 2.3 ms |
| Revealed by CSS | 0.6 ms | 1.3 ms |
| Inserted into player | 1.4 ms | 1.2 ms |
| Label changed to Skip | 0.6 ms | 1.2 ms |
| Late click handler | 105.4 ms | 108.0 ms |

These individual measurements start when the test reveals the control. They exclude server countdowns and playback startup. No live YouTube ad was used. Run the Windows test build with `ONE_CHECK_CORNER=1` and the local fixture running. On the Android emulator open `http://10.0.2.2:41872/skip-corner`. The signed APK installed over 1.3. Both release archives contained the verified shared assets.

## Changes checked in 1.3

- The Windows test simulated the screenshot's plain **Skip** card inside a YouTube player, with a **Sponsored** badge, no ad-showing class and a **Learn more** button. The action count stayed unchanged while Skip was disabled. The browser clicked Skip once when enabled. No other control was clicked. The test used a local page and the YouTube branch of the bundled script.
- The Windows player reported 64% volume in video PiP and 37% in music mode. Muting and unmuting preserved 37%. Video controls fit the minimum window. The music layout scaled to 600 × 142 pixels and restoring the browser returned its zoom to 100%.
- The signed Android build installed over 1.2. On the emulator, double-tapping changed both floating window sizes. The speaker action revealed volume controls in both modes. Both expanded sliders responded to dragging. The APK passed v2 and v3 signature verification.
- Android paused a muted autoplay sample when it was unmuted without a prior playback gesture. Starting it in the page before entering PiP allowed volume adjustment during playback. The fixture uses a silent canvas stream and verifies player state, not audible output.
- The Windows test set Google as the default and routed a single query to Bing, then checked that the next query used Google and a typed domain stayed a URL. These routing tests intercepted the output locally. The bookmark test saved, searched, renamed, reopened and deleted a bookmark. It confirmed that clearing session data preserved bookmarks and the default engine. On Android, a local bookmark and the selected engine remained after reinstalling the update.
- On Windows the test waited 900 ms after the home screen became ready and then opened the same local player. Three runs before startup changes took 669, 691 and 684 ms from requesting the page to navigation completion. Three final runs took 566, 488 and 376 ms. The median fell from 684 to 488 ms. These results measure first navigation on this machine and exclude application launch and internet latency.

With the local fixture running, use the Windows test executable with one environment option at a time. `ONE_CHECK_STARTUP=1` measures the first navigation, `ONE_CHECK_SAVED=1` exercises preferences, and `ONE_CHECK_SKIPS=1` checks ad controls. Without an option it checks the browser and both PiP modes. Test preferences are isolated from the release profile.

## Auto-skipper

On Windows, the local silent test player exposed a delayed ad button. The browser clicked it automatically. Intro, recap and sponsor buttons displayed prompts without any automatic click. Toggling video ad skipping off and on stopped and restarted skipping without reloading the tab.

The signed Android 1.2 APK installed over 1.1 on the emulator. The same player confirmed an automatic ad skip, a declined intro skip and a confirmed sponsor skip. Turning off automatic skipping survived an app restart and re-enabling it skipped the waiting ad.

For the Windows test, run the local fixture and launch the test build with `ONE_CHECK_SKIPS=1`. On Android, use the emulator host address `http://10.0.2.2:41872/skipper`.

## First-load checks in 1.1

Fresh visits to the YouTube, Twitch and Times of India homepages succeeded on Windows and the Android emulator without a manual reload. The Windows test logged superseded network requests for YouTube's theme refresh and the Times of India interstitial. The final documents loaded successfully. A local empty first response also recovered on Windows.

## Windows x64

The native WebView2 test app loaded a local article with a popup, an ad request, a banner and an automatic redirect. The test page remained on the original host. Both the page-driven cross-site redirect and a server-driven cross-site redirect were blocked. The ad request returned HTTP 403, and the banner's computed display was none.

The reader opened and closed, the window enabled always-on-top mode and the extension API accepted and removed a minimal unpacked Manifest V3 extension. The test set a cookie, cleared the session, confirmed zero open tabs and read an empty cookie string from the same origin after reopening it. A local HTTP proxy served a test hostname through the browser's route picker.

A silent canvas stream in a video element filled the PiP viewport. Surrounding page content disappeared and returned on restore. The floating music player displayed the sample title and artwork and successfully paused and resumed playback.

## Android

The signed release APK passed apksigner verification with v2 and v3 signatures. The emulator accepted 1.1 as an update over 1.0. A video-only window and the music island were exercised with the local silent player. The Android system pause and expand actions worked, returning to the same page.

## Filter unit tests

The 1.3.1 suite had thirteen passing Node tests. They cover player-relative Skip positioning, covered and disabled buttons, audio-only controls, volume and mute state, popup and tracking link cleanup, simulated YouTube and Twitch ad behavior, domain and path checks, chapter prompts, stale choices, timeouts and separate preferences.

## Limits of verification

Homepage checks used live sites. Playback tests used a silent local stream and simulated ad states. They did not establish removal of live ads on YouTube, Twitch or every streaming platform. No external proxy service, actual public IP rotation, Android extension archive or physical Android device was tested.

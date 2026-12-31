# One Browser

**A lightweight browser for Windows x64 and Android.** One Browser uses Microsoft WebView2 on Windows and Android System WebView on Android. Reusing the device’s web engine keeps the downloads small. Memory use depends on your tabs and the media you play.

| Platform | Download | Setup |
| --- | --- | --- |
| Windows x64 | [Windows 1.4.1 ZIP · 1.62 MB](https://github.com/Sidharth-Sivanraj/One-Browser/releases/download/v1.4.3/OneBrowser-Windows-x64.zip) | [Set up on Windows](#windows-setup) · [Add to desktop, Start or taskbar](#add-one-browser-to-windows) |
| Android 8 or newer | [Android 1.4.3 APK · 1.39 MB](https://github.com/Sidharth-Sivanraj/One-Browser/releases/download/v1.4.3/OneBrowser-Android.apk) | [Install on Android](#android-setup) |

**Android 1.4.3** fixes a pause when YouTube videos enter picture-in-picture and improves playback in Music mode. If you already have One Browser on Android, open the APK and tap **Update**. Windows users can keep their current 1.4.1 installation.

[Release notes](https://github.com/Sidharth-Sivanraj/One-Browser/releases/tag/v1.4.3) · [SHA-256 checksums](https://github.com/Sidharth-Sivanraj/One-Browser/releases/download/v1.4.3/SHA256SUMS.txt) · [Verify your download](docs/BUILD.md#verify-a-download)

<p align="center">
  <img src="docs/images/windows.png" width="74%" alt="Windows home screen with site shortcuts, bookmarks and the search engine picker">
  <img src="docs/images/android.png" width="21%" alt="Android home screen with Google selected">
</p>

[Windows setup](#windows-setup) · [Android setup](#android-setup) · [Features](#features-at-a-glance) · [Search and bookmarks](#search-tabs-and-bookmarks) · [Reader](#reader-mode) · [Floating players](#video-and-music-players) · [Auto-skipper](#auto-skipper) · [Privacy](#filtering-and-privacy) · [VPN and MAC](#vpn-and-network-privacy) · [Extensions](#extensions) · [Help](#troubleshooting) · [Build](docs/BUILD.md)

## Install

Use the **Windows ZIP** or **Android APK** above. GitHub’s **Code → Download ZIP** and **Source code** links contain the project files for developers.

### Windows setup

One Browser for Windows is a **portable app**. There is no setup wizard. Extract the ZIP once and keep the whole app folder in a permanent location.

1. [Download OneBrowser-Windows-x64.zip](https://github.com/Sidharth-Sivanraj/One-Browser/releases/download/v1.4.3/OneBrowser-Windows-x64.zip). Open **File Explorer → Downloads**.
2. Right-click the ZIP, choose [**Extract All**](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/zip-and-unzip-files) and select **Extract**. Open the extracted `OneBrowser-Windows-x64` folder.
3. Copy the **entire** `OneBrowser` folder inside it. In File Explorer’s address bar, enter `%LOCALAPPDATA%` and press **Enter**. Open the `Programs` folder, creating it if needed, and paste the copied folder there.
4. Open `OneBrowser` and double-click **OneBrowser.exe**. If Windows hides file extensions, look for **OneBrowser** with the type **Application**. The One Browser home screen should appear.

The app should now be at `%LOCALAPPDATA%\Programs\OneBrowser\OneBrowser.exe`. Keep the three DLLs and the `assets` folder beside it. Once the app works, you can discard the downloaded ZIP.

**If it won’t open**, check that you extracted all the files. The app requires [.NET Framework 4.8 Runtime](https://dotnet.microsoft.com/en-us/download/dotnet-framework/net48) and [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/). If WebView2 is missing, use Microsoft’s **Evergreen Bootstrapper**. The Windows executable is unsigned. Only run a download you trust.

### Add One Browser to Windows

Choose any of these options after placing the app in its permanent folder.

| Where you want it | Steps |
| --- | --- |
| [Desktop](https://support.microsoft.com/en-us/windows/experience/personalization/customize-the-desktop-icons-in-windows) | Right-click `OneBrowser.exe` → **Show more options** (if shown) → **Send to → Desktop (create shortcut)**. Rename the shortcut **One Browser**. |
| [Start menu](https://support.microsoft.com/en-us/windows/experience/personalization/customize-the-windows-start-menu) | Right-click `OneBrowser.exe` and choose **Pin to Start**. To add it to the app list, copy the desktop shortcut, press **Win + R**, enter `shell:programs`, press **Enter** and paste the shortcut there. |
| [Taskbar](https://support.microsoft.com/en-us/windows/experience/personalization/customize-the-taskbar-in-windows) | Open One Browser. Right-click its running icon on the taskbar and select **Pin to taskbar**. |

**Check your shortcut** by closing One Browser and opening it again from the icon. If the folder moves, recreate the shortcut. This portable build does not register itself as a Windows default browser. Pinning it leaves your current default unchanged.

### Android setup

1. [Download OneBrowser-Android.apk](https://github.com/Sidharth-Sivanraj/One-Browser/releases/download/v1.4.3/OneBrowser-Android.apk) on your phone. Open **Downloads** and tap the APK.
2. If Android asks for permission to [install from this source](https://support.google.com/android/answer/9457058?hl=en), allow it only if you trust the download. Return to the installer and tap **Install**.
3. Tap **Open**. You can revoke the installation permission afterward. Keep Android System WebView up to date.

### Update an existing installation

- **Windows** — Close the browser. Extract the new ZIP and copy its complete `OneBrowser` folder into the same `Programs` location, replacing the old app files. Your shortcuts still point to the same executable. The browser stores preferences and bookmarks separately in `%LOCALAPPDATA%\OneBrowser`.
- **Android** — Open the new APK and tap **Update**. Android requires the same signing key as the installed copy.

## Features at a glance

- **Lightweight downloads** — The Windows ZIP is 1.62 MB, with 4.18 MB of extracted app files. The Android APK is 1.39 MB. These sizes exclude the system web engine and browsing data.
- **Local filtering** — Block known ad and tracker requests, limit popups and unwanted redirects, and clear site data on exit.
- **Reading and playback** — Adjust text size and warmth, use dark mode, skip supported video ads, and float a video or compact music player above other apps.
- **Personalization** — Choose a search provider, save bookmarks, load compatible extensions or configure optional VPN and network settings.

## Search, tabs and bookmarks

| To do this | Use these controls |
| --- | --- |
| Change the default search engine | **Menu → Search engine**. Choose DuckDuckGo (the initial default), Google, Bing, Brave or Ecosia. |
| Search once with another engine | On a new tab, pick a provider beside the search arrow. Your default applies again to the next search. |
| Open or switch tabs | Use **+** on Windows or tap the numbered tabs button on Android. **Menu → New tab** works on both. |
| Bookmark a page | Select the star in the address bar, check the name and URL, then select **Save bookmark**. A filled star marks a saved page. |
| Find, rename or delete bookmarks | Open **Menu → Bookmarks** or the home screen bookmark icon. Search by name or URL. Select a result to open it or the pencil to edit it. |
| Add a site to the home screen | Visit the site and select **Menu → Add site shortcut**. **Customize** lets you edit up to eight shortcuts and choose Alpine dusk, Nightfall or Midnight solid as your wallpaper. |

**Windows shortcuts** — `Ctrl+L` focuses the address bar, `Ctrl+T` opens a tab, `Ctrl+W` closes it, `Ctrl+R` reloads, `Ctrl+D` bookmarks the page and `Ctrl+Shift+O` opens bookmarks.

## Reader mode

1. Open a news story, blog post or other text article. Choose **Menu → Reader mode** or the book icon on Windows.
2. Use **A−** and **A+** to resize text, move **Warmth** to adjust the page's color temperature, and choose **Dark mode** or **Light mode**.
3. Select **Close ×** to return to the site. Reader mode uses visible page text and shows an estimated reading time. It cannot unlock restricted content.

<details>
<summary>Preview the reader in dark mode</summary>

![An article with controls for font size, warmth and light mode](docs/images/reader.png)

</details>

## Video and music players

Start playback on the page first. Choose **Menu → Picture-in-picture** for a floating video, or **Menu → Music mode** for a compact player with artwork, title, artist and playback controls. Windows also has toolbar buttons for both modes.

<p align="center"><img src="docs/images/music.png" width="520" alt="Music mode with artwork, previous, pause, next, volume and restore controls"></p>

Use **Previous** and **Next** to change tracks where the site supports them. Otherwise they jump ten seconds on media that supports seeking. On Windows you can also drag the progress slider. A music note replaces missing artwork.

| Control | Windows | Android |
| --- | --- | --- |
| Move and resize | Drag the title to move the player. Drag an edge to resize it. Music mode keeps its proportions. Each mode remembers its size until exit. | Drag the pinned window. On supported Android 12+ devices, [pinch or double-tap to resize](https://developer.android.com/develop/ui/views/picture-in-picture). |
| Volume in either mode | Drag the green slider. Press the speaker to mute or restore the last level. | Tap the window, then the speaker. Use **−** or **+** in five-point steps. Expand while these controls are open to drag the slider. The curved arrow restores playback controls. |
| Return to the page | Use the diagonal arrows or press **Escape**. | Tap the window and select the system expand button. The double arrow opens previous and next controls. |

Volume changes affect the current player. Your device volume stays unchanged. Android needs picture-in-picture enabled. Protected streams, cross-origin embeds and sites that pause background playback can limit either mode.

## Auto-skipper

Open **Menu → Auto-skipper**, or use the double-arrow button on the Windows toolbar. Each switch is saved on this device.

| Setting | Default | Behavior |
| --- | --- | --- |
| Video ads | Auto | Activates recognized ad skip controls when they become available. A brief confirmation appears after the control disappears. |
| Intros & recaps | Ask me | Offers **Skip** or **Keep watching** for a recognized player control or timed chapter. |
| Sponsored segments | Ask me | Offers the same choice for labeled sponsor breaks. A timed prompt shows the destination within the video. |

The prompt disappears after 12 seconds or when the segment ends. Ignoring or dismissing it lets playback continue. Turning off either prompt setting leaves those segments untouched. Turning off automatic ad skipping leaves the network blocklist active. Reload existing embedded players if they still use an older setting.

Detection runs locally. The browser reads supported player controls, media chapter tracks and YouTube chapter labels or timestamped descriptions. It does not upload your viewing history for matching. Unmarked sponsor reads, missing end times, custom players and some non-English labels may go undetected. Ads embedded in a stream may be impossible to skip.

<details>
<summary>See the Android auto-skipper settings</summary>

<img src="docs/images/auto-skipper.png" width="280" alt="Video ads set to Auto, with intros, recaps and sponsored segments set to Ask me">

</details>

## First YouTube video

One Browser checks the first YouTube video of each browsing session, including videos opened from the homepage. If the player is missing, shows a playback error or appears stuck before its first frame, the browser refreshes the same address once. The check runs 2.5 seconds after the page loads, or after 6 seconds if the page is still loading. A healthy video can start immediately.

The check leaves playing videos and players waiting for a tap alone. Changing tabs, leaving the video or reloading manually cancels the check. Closing the browser or clearing browsing data starts a fresh session. The browser keeps this check in memory.

## Filtering and privacy

- **See what was blocked.** Select the shield or **Menu → Privacy protection**. The counter includes blocked requests, popups and redirects. It excludes banners and other page elements hidden by the browser.
- **Navigate without unwanted tabs.** The browser denies popup requests, opens ordinary new-window links in the current tab where possible and removes common tracking parameters from typed addresses and supported links.
- **Clear a session.** Choose **Menu → Clear browsing data → Clear and start fresh**. This closes tabs and removes session extensions, cookies, cached files and site storage. Bookmarks, shortcuts and settings stay on this device. Delete sensitive bookmarks separately.

The packaged [HaGeZi Multi PRO mini list](https://github.com/hagezi/dns-blocklists) contains 122,336 domains at the time of this build. The browser checks parent domains, selected request paths and known ad containers. It blocks automatic cross-site redirects for top-level requests that the engine exposes and keeps ordinary same-site redirects working. Some sign-in flows, payment windows and redirects between domains can fail. Website permission prompts, downloads and external app launches are disabled. This build is intended for reading and watching.

**YouTube.** The browser watches for an enabled **Skip** button in the lower-right corner of the player. It checks the button text and position as soon as the player changes, even without a **Sponsored** label. It can also recognize ad-specific controls elsewhere in the player. A countdown can still appear before a button is available. A non-ad button labeled exactly **Skip** in that same corner could also be activated. Switch off **Video ads** to disable automatic clicks.

When **Video ads** is enabled, One Browser removes separate ad lists from recognized, playable YouTube responses. If a distinct, short, seekable ad still plays, the browser leaves the last 0.3 seconds to play naturally and watches for the end card. Reaching the end alone does not trigger a skipped notification. YouTube can still delay the next card.

**Twitch.** The rules hide display ads and try to silence and conceal a player when a labeled ad break is detected. A concealed break still takes time. First-party ads, video segments mixed into a stream, new player variants and some tracking can get through. Live services can also refuse WebView or DRM playback.

The browser ignores errors from superseded navigations. It can retry a user-entered address once after an empty response or temporary connection failure. Form submissions are never replayed by the retry logic. On The Times of India, a same-origin shortcut passes the opening ad page when it supplies a return path. No hidden ad tabs are opened.

One Browser has no analytics service or cloud account. Sites and search providers receive the requests you send them. Filters and the start page load locally. First-party cookies and storage remain available during a session. Android disables third-party cookies and uses WebView storage deletion where supported. Windows uses strict WebView2 tracking prevention and a separate temporary profile per session. Closing the application requests cleanup. Startup also clears stale data in case the OS terminated the previous process. Android backgrounding preserves the session. Use **Clear browsing data** or **Close browser** in the menu to end it.

Session cleanup cannot guarantee anonymity or secure erasure. Websites can identify logged-in visitors, fingerprint browsers and record IP addresses. The OS and web engine may run their own network services. A crash, a suspended process or an older WebView can leave temporary files.

## VPN and network privacy

Open **Menu → VPN & network**. All automatic network options start off. **Apply and restart session** closes tabs and clears session data. A launch means a fresh app session. Opening a tab or returning from Android background mode keeps the current connection.

**VPN on launch** requires your own VPN provider. It affects the device, including other apps. One Browser requests disconnection on normal exit or when switched off. If the app is terminated unexpectedly, check the VPN in system settings.

- On Windows, save your VPN connection and sign in through Windows settings. In One Browser, turn on the switch and enter one or more saved connection names, one per line. The browser uses [Windows Rasdial](https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-server-2012-r2-and-2012/ff859533%28v%3Dws.11%29) with the saved credentials. It prefers a different listed profile at each launch and leaves a connection that was already active alone.
- On Android 11 or later with IPsec support, use **Set up VPN profile**. Enter your provider's IKEv2 hostname, identity and login for a server with a system-trusted certificate. Approve the Android request. [Android manages the VPN profile](https://developer.android.com/reference/android/net/VpnManager). For a different exit on each launch, your provider must support rotation. To remove the saved account, turn off VPN, apply, reopen settings and select **Remove VPN profile** under the VPN switch.

**Proxy routes** are available with VPN off. Supply trusted HTTP or HTTPS proxies, one per line, including the scheme and port. URLs containing credentials are unsupported. Select **Save and rotate proxies on launch** to persist the list and check the public IPv4 automatically. Otherwise the list stays in memory until exit. Clear the list and switch off rotation to return to the system route. Proxy operators can observe traffic metadata. Real-time media and local resources can use other routes.

**Public IP check** runs only with automatic VPN or proxy rotation enabled. The browser contacts [ipify](https://www.ipify.org/) over HTTPS through its page engine before opening requested pages. This service sees the request's public IPv4. The first successful check stores a SHA-256 hash for comparison in local preferences, alongside the saved route settings. A repeated result or failed check pauses browsing. Up to three configured exits may be tried per launch. Disable the feature and apply to clear the saved comparison. This is a startup check only. It does not continuously prevent traffic on a dropped VPN, check IPv6, or guarantee that split-tunneled apps and sites see the same exit.

**Rotate Ethernet MAC on launch** is optional on Windows. It requires approval from an administrator, one active wired adapter and a driver with a Network Address override. Applying it and each new launch temporarily disconnect Ethernet across the device. The app rejects pre-existing custom overrides. It records the managed adapter and the generated value under the machine's OneBrowser Ethernet settings so that it can restore the driver default when switched off and applied. The override remains after exit. Turn it off before uninstalling. A local MAC change leaves your public IP unchanged.

For Wi-Fi, use **Wi-Fi MAC privacy** on Android to open system settings. See [Windows random hardware addresses](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/connect-to-a-wi-fi-network-in-windows) or [Android Wi-Fi MAC privacy](https://source.android.com/docs/core/connect/wifi-mac-randomization-behavior). Android controls MAC changes at network connection time.

## Extensions

Open **Menu → Extensions**. Only install extensions you trust. They can read and change pages, including private information. Extensions are session-only. Reload open pages after adding or removing an extension.

- **Windows** uses [WebView2 extension loading](https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2profile.addbrowserextensionasync). Choose **Load unpacked**, then select the `manifest.json` file in a compatible unpacked extension folder. Direct Chrome Web Store installation, Chrome toolbar popovers and some APIs are unavailable.
- **Android** offers **Import ZIP** for an archive with `manifest.json` at its root. This is a limited importer for Manifest V3 static content scripts and styles. It applies match and exclude patterns on the main page after load. Scripts run in the page's JavaScript context. It does not implement isolated worlds, extension APIs, background workers, toolbar buttons or full Chrome compatibility. Limits are 256 files and 2 MB uncompressed.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| An ad or countdown is still visible | Check **Menu → Auto-skipper → Video ads**. A skip button must become usable first. Some streams cannot be skipped. |
| The first YouTube video stalls | Leave the tab open for the one-time check. If a play button is waiting for input, tap it. Try a manual reload if playback still fails. |
| The player has no sound on Android | Start playback with a tap on the page before entering the floating player, then check the player volume. |
| Android asks me to tap Play in video PiP or Music mode | Expand the window, tap **Play** on the webpage, then reopen the floating player. This can happen when a video starts automatically with the sound off and you unmute it. |
| Browsing pauses after enabling network rotation | Open **VPN & network**, change the profile or proxy and select **Retry or apply changes**. To use the system connection, turn off VPN and proxy rotation, clear the proxy list and apply. |
| A login, payment or download fails | Use a browser that supports the required redirects, popups or downloads. One Browser restricts these actions. |

## Development and credits

- [Build and test both editions](docs/BUILD.md) · [Release verification](tests/VERIFICATION.md) · [Report a problem](https://github.com/Sidharth-Sivanraj/One-Browser/issues/new)
- [Shared interface and page scripts](shared/) · [Windows host](windows/) · [Android host](android/)
- The bundled [HaGeZi Multi PRO mini blocklist](shared/domains.txt) retains its [GPL v3 license](shared/blocklist-license.txt). The Windows ZIP includes the WebView2 license and notices.

# Build and verify One Browser

For installation and feature instructions, see the [user guide](../README.md).

## Verify a download

Download the package and `SHA256SUMS.txt` from the [same release](https://github.com/Sidharth-Sivanraj/One-Browser/releases). Open PowerShell in the download folder. Run the command for your platform's file and compare its full hash to the corresponding line in `SHA256SUMS.txt`.

```powershell
Get-FileHash -Algorithm SHA256 .\OneBrowser-Windows-x64.zip
Get-FileHash -Algorithm SHA256 .\OneBrowser-Android-arm64.apk
Get-FileHash -Algorithm SHA256 .\OneBrowser-Android.apk
Get-Content .\SHA256SUMS.txt
```

If a hash differs, discard that download. These checksums identify the exact published files. Your own build may differ, especially if signed with a different key. The Windows executables are unsigned. The release APK uses a project-specific signing key.

## Get the source

From PowerShell on Windows, with Git and a current Node.js installed, clone the release and run the shared tests.

```powershell
git clone --branch v1.5.0 https://github.com/Sidharth-Sivanraj/One-Browser.git
Set-Location One-Browser
node --test
```

Omit `--branch v1.5.0` for the latest development branch. The shared code has no npm installation step. Both platform scripts call `node build.mjs` to create offline assets in `.build/assets`. A first build downloads the platform dependencies.

## Shared build requirements

Both builds require Go 1.26.3 or newer on PATH or in `.build/go`. The platform scripts build the session-only OpenVPN helper from [vpn](../vpn/), using the pinned dependencies and checksums in that directory. Run `go test ./...` from `vpn` to check profile validation, DNS routing and the local HTTP and CONNECT proxy. The helper must stay next to the Windows app as `OneVpn.exe`. The Android package contains a native helper for each included architecture.

## Windows x64

Install Visual Studio Build Tools with the Roslyn C# compiler and .NET Framework 4.8. Use the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) to run the browser. The script downloads the pinned WebView2 SDK from NuGet and checks the package hash.

```powershell
.\windows\build.ps1
```

Run `dist/OneBrowser/OneBrowser.exe`. The distributable is `dist/OneBrowser-Windows-x64.zip`. Keep OneVpn.exe, the DLLs, assets, license and notices with the executable.

## Android

Install JDK 17, Gradle 8.14, Android SDK Platform 36, Build Tools 36.0.0 and NDK 28.2.13676358. The scripts look for Gradle 8.14 under the user's Gradle wrapper cache or a `gradle` command on PATH. Set `ANDROID_HOME` if the SDK is outside its normal location.

```powershell
.\android\build.ps1 -Debug
.\android\build.ps1
```

The debug script creates `dist/OneBrowser-debug.apk` with package ID `app.one.browser.debug`. The release script creates and verifies `dist/OneBrowser-Android.apk`. Use `.\android\build.ps1 -Arm64` for the smaller `dist/OneBrowser-Android-arm64.apk`. Both release APKs share the original package ID and signing key.

The first release build creates a private signing key and password under `.signing`. **Back up both files privately for future updates. Never commit or upload that folder.** A locally generated key cannot sign updates for the published APK.

## Integration tests

Use `ONE_CHECK_PIP=1` with the Windows test host for the local playlist and camera controls. Use `ONE_CHECK_ADS=1` separately for the nine live ad-test pages. On Android open the Simple Test in the debug app and run `node tests/android-ads.mjs PORT` against a temporary ADB forwarding of that debug app's WebView developer endpoint. Remove the forwarding after the test. The release app does not enable WebView debugging.

In one terminal, start `node tests/fixture.mjs`. This serves local pages and a silent video test on port 41872. In another PowerShell terminal, build and run the isolated Windows application.

```powershell
.\windows\build.ps1 -TestBuild
$env:ONE_CHECK_FIRST = '1'
Start-Process .\.build\win-test\OneBrowser.exe -Wait
Get-Content .\.build\win-test\results.log
Remove-Item Env:ONE_CHECK_FIRST
```

Choose one option per run. With no option the test checks filtering, reader mode, extensions, session cleanup, both floating players and a local proxy. Screenshots and results stay in `.build/win-test`. Stop the fixture with Ctrl+C when finished.

| Environment variable set to `1` | Test |
| --- | --- |
| `ONE_CHECK_FIRST` | Stalled first video, URL preservation, second video and healthy playback on the local fixture |
| `ONE_CHECK_CORNER` or `ONE_CHECK_HANDOFF` | Skip button detection or ad-to-content transition |
| `ONE_CHECK_SKIPS` | Automatic ads, optional prompts and the off switch |
| `ONE_CHECK_SAVED` or `ONE_CHECK_STARTUP` | Search and bookmark persistence or first-page timing |
| `ONE_CHECK_NETWORK` | Local proxy test with a simulated public IP. VPN dialing and Ethernet changes are disabled in the test build. |
| `ONE_CHECK_LOAD` or `ONE_CHECK_WATCH` | Live website checks with media requests blocked. These options contact external sites. |

On an Android emulator, open `http://10.0.2.2:41872/player`, `/skipper`, `/skip-corner` or `/ad-handoff` at the same host. The release browser only runs first-video recovery for supported YouTube hosts. See [verification notes](../tests/VERIFICATION.md) for test coverage and limitations.

To test Android PiP, open `http://10.0.2.2:41872/player#pip-resize`. The silent player pauses when hidden and once when its viewport shrinks below 300 pixels high. Try video PiP and music mode separately, reloading the fixture between tests. Check that playback time advances after entry, a manual pause holds, Play resumes, and expanding the window returns to the same page. The line below the player reports hidden events, pauses and volume.

For a simulated YouTube player, use `/player#pip-youtube`. The test pauses playback after a delay if the video container becomes hidden or the page shrinks. Enter video PiP, resize it, then expand it. Check that the clock advances and the pause counter stays at zero. The `/player#pip-youtube-late` variant forces a pause 1.7 seconds after entry or a viewport resize, even with a visible player. Tap the video on the page before entering PiP. Check that it recovers from up to two entry pauses and still respects a manual pause.

## Source layout

| Directory | Contents |
| --- | --- |
| [shared](../shared/) | Browser interface, reader, filter rules, media controls and first-video recovery |
| [windows](../windows/) | WinForms and WebView2 host, Windows network helpers and packaging |
| [android](../android/) | Android WebView host, PiP actions, VPN integration and APK build |
| [vpn](../vpn/) | OpenVPN helper, local proxy, native build script and tests |
| [tests](../tests/) | Node tests, local pages, Windows test driver and verification results |

The blocklist snapshot in [shared/domains.txt](../shared/domains.txt) is unmodified and accompanied by its [GPL version 3 license](../shared/blocklist-license.txt). To update it, replace the snapshot with the current [Multi PRO mini domains file](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro.mini-onlydomains.txt), review changes and rebuild both packages. The Windows distribution includes the Microsoft WebView2 SDK license and notices.

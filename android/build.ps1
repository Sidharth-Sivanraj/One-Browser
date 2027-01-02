param([switch]$Debug,[switch]$Arm64)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
node build.mjs
if ($LASTEXITCODE) {throw 'UI compilation failed'}
if (!$env:ANDROID_HOME) {$env:ANDROID_HOME="$env:USERPROFILE\AppData\Local\Android\Sdk"}
& .\vpn\build.ps1 -Platform android
$gradle=(Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists\gradle-8.14-bin\*\gradle-8.14\bin\gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1).FullName
if (!$gradle) {$gradle='gradle'}
$task=if($Debug){'assembleDebug'}else{'assembleRelease'}
$extra=@()
if($Arm64){$extra+='-PoneArm64'}
& $gradle -p android --console=plain $task @extra
if ($LASTEXITCODE) {throw 'Android compilation failed'}
New-Item -ItemType Directory -Force dist | Out-Null
if ($Debug) {
    Copy-Item android/build/outputs/apk/debug/OneBrowser-debug.apk dist/OneBrowser-debug.apk -Force
    return
}
# Store the private APK signing material locally, outside version control and deliverables.
$keyDir="$PWD\.signing"
New-Item -ItemType Directory -Force $keyDir | Out-Null
$key="$keyDir\one.p12"
$pass="$keyDir\password"
if (!(Test-Path $key)) {
    if (Test-Path $pass) {throw 'Restore the existing signing key before building an update.'}
    $random=New-Object byte[] 32
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($random)
    $rng.Dispose()
    [IO.File]::WriteAllText($pass,[Convert]::ToBase64String($random))
    & keytool -genkeypair -keystore $key -storetype PKCS12 -storepass:file $pass -keypass:file $pass -alias one -dname 'CN=One Browser Local Build' -keyalg RSA -keysize 3072 -validity 10950
    if ($LASTEXITCODE) {throw 'Failed to create local signing key'}
}
$signer="$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat"
$output=if($Arm64){'dist\OneBrowser-Android-arm64.apk'}else{'dist\OneBrowser-Android.apk'}
& $signer sign --ks $key --ks-pass "file:$pass" --ks-key-alias one --v4-signing-enabled false --out $output "android\build\outputs\apk\release\OneBrowser-release-unsigned.apk"
if ($LASTEXITCODE) {throw 'APK signing failed'}
& $signer verify --verbose $output
if ($LASTEXITCODE) {throw 'APK signature verification failed'}

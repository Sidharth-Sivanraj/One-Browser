param([switch]$TestBuild)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
node build.mjs
if ($LASTEXITCODE) { throw "UI compilation failed" }
$package='.build\webview2'
if (!(Test-Path "$package\lib\net462\Microsoft.Web.WebView2.Core.dll")) {
    $file='.build\webview2.zip'
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg' -OutFile $file
    if ((Get-FileHash $file).Hash -ne 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B') { throw 'WebView2 SDK hash mismatch' }
    Expand-Archive $file $package -Force
}
$compiler = Get-ChildItem 'C:\Program Files (x86)\Microsoft Visual Studio','C:\Program Files\Microsoft Visual Studio' -Recurse -Filter csc.exe -ErrorAction SilentlyContinue |
    Where-Object FullName -like '*\MSBuild\Current\Bin\Roslyn\csc.exe' | Select-Object -First 1 -ExpandProperty FullName
if (!$compiler) { throw 'Visual Studio Build Tools with Roslyn required.' }
$dest=if ($TestBuild) {'.build\win-test'} else {'dist\OneBrowser'}
New-Item -ItemType Directory -Force "$dest\assets" | Out-Null
& .\vpn\build.ps1 -Platform windows -Destination "$PWD\$dest"
Copy-Item .build\assets\* "$dest\assets" -Force
Copy-Item "$package\lib\net462\Microsoft.Web.WebView2.Core.dll","$package\lib\net462\Microsoft.Web.WebView2.WinForms.dll","$package\runtimes\win-x64\native\WebView2Loader.dll","$package\LICENSE.txt","$package\NOTICE.txt" $dest -Force
Add-Type -AssemblyName System.Drawing
$bmp=New-Object System.Drawing.Bitmap 128,128
$g=[Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode='AntiAlias'
$g.FillEllipse([Drawing.Brushes]::MediumSlateBlue,1,1,126,126)
$g.DrawEllipse([Drawing.Pen]::new([Drawing.Color]::White,15),26,26,76,76)
$g.DrawBezier([Drawing.Pen]::new([Drawing.Color]::Lavender,8),11,91,65,91,97,48,110,20)
$g.Dispose()
$f=[System.IO.File]::Create("$PWD\.build\one.ico")
[Drawing.Icon]::FromHandle($bmp.GetHicon()).Save($f)
$f.Dispose()
$bmp.Dispose()
$extra=@('windows\OpenVpn.cs')
if($TestBuild){$extra+=@('/define:TEST','tests\WindowsSmoke.cs')}
& $compiler /nologo /target:winexe /platform:x64 /utf8output /codepage:65001 /optimize+ /win32icon:.build\one.ico /resource:windows\Ethernet.ps1,Ethernet.ps1 /out:"$dest\OneBrowser.exe" /reference:System.Windows.Forms.dll,System.Drawing.dll,System.Web.Extensions.dll /reference:"$dest\Microsoft.Web.WebView2.Core.dll" /reference:"$dest\Microsoft.Web.WebView2.WinForms.dll" windows\Policy.cs windows\Browser.cs windows\Network.cs @extra
if($LASTEXITCODE){throw 'Compilation failed'}
if (!$TestBuild) {
    Compress-Archive -Path $dest -DestinationPath 'dist\OneBrowser-Windows-x64.zip' -Force
}

param([Parameter(Mandatory)][ValidateSet('windows','android')]$Platform,[string]$Destination)
$ErrorActionPreference='Stop'
$base=Split-Path $PSScriptRoot -Parent
$build=Join-Path $base '.build'
$previous=@{}
foreach($k in 'PATH','GOROOT','GOPATH','GOCACHE','GOOS','GOARCH','GOARM','CC','CGO_ENABLED'){
    $previous[$k]=[Environment]::GetEnvironmentVariable($k)
}
Push-Location $PSScriptRoot
try {
    if(Test-Path "$build\go\bin\go.exe"){
        $env:GOROOT="$build\go"
        $env:PATH="$env:GOROOT\bin;$env:PATH"
        $env:GOPATH="$build\gopath"
        $env:GOCACHE="$build\gocache"
    }
    $modules=go list -mod=readonly -deps -f '{{if .Module}}{{.Module.Dir}}{{end}}' . | Sort-Object -Unique
    if($LASTEXITCODE){throw 'Cannot resolve VPN dependencies'}
    $notices=foreach($dir in @((go env GOROOT))+$modules){
        if(!$dir -or $dir -eq $PSScriptRoot){continue}
        Split-Path -Leaf $dir
        Get-Content -Raw -LiteralPath "$dir\LICENSE"
        if(Test-Path "$dir\NOTICE"){Get-Content -Raw -LiteralPath "$dir\NOTICE"}
    }
    $notices | Set-Content -Encoding utf8 "$build\assets\vpn-licenses.txt"
    $env:GOOS=$Platform
    if($Platform -eq 'windows'){
        $env:GOARCH='amd64'
        $env:CGO_ENABLED='0'
        go build -buildvcs=false -mod=readonly -trimpath -ldflags '-s -w' -o "$Destination\OneVpn.exe" .
        if($LASTEXITCODE){throw 'Could not build Windows VPN'}
    }else{
        $bin="$env:ANDROID_HOME\ndk\28.2.13676358\toolchains\llvm\prebuilt\windows-x86_64\bin"
        $env:CGO_ENABLED='1'
        $env:GOARM='7'
        foreach($abi in 'arm64-v8a arm64 aarch64-linux-android','x86_64 amd64 x86_64-linux-android','armeabi-v7a arm armv7a-linux-androideabi','x86 386 i686-linux-android'){
            $folder,$env:GOARCH,$target=$abi.Split(' ')
            $env:CC="$bin\{0}26-clang.cmd" -f $target
            $out="$build\jniLibs\$folder"
            New-Item -ItemType Directory -Force $out | Out-Null
            go build -buildmode=pie -buildvcs=false -mod=readonly -trimpath -ldflags '-s -w -extldflags=-Wl,-z,max-page-size=16384' -o "$out\libonevpn.so" .
            if($LASTEXITCODE){throw "Could not build VPN for $folder"}
        }
    }
}finally{
    Pop-Location
    foreach($k in $previous.Keys){[Environment]::SetEnvironmentVariable($k,$previous[$k])}
}

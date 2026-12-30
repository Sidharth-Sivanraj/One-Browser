param([ValidateSet('Inspect','Rotate','Restore')][string]$Operation='Inspect')
$ErrorActionPreference='Stop'
# Embedded in the application. Only an explicit Rotate or Restore request changes the adapter.
Import-Module (Join-Path $PSHOME 'Modules\NetAdapter\NetAdapter.psd1')
$key='HKLM:\SOFTWARE\OneBrowser\Ethernet'
$owned=Test-Path -LiteralPath $key
if($Operation -eq 'Restore' -and !$owned){exit 0}
$adapters=@(Get-NetAdapter -Physical | Where-Object { $_.MediaType -eq '802.3' -and $_.Status -eq 'Up' })
if($owned){
    $record=Get-ItemProperty -LiteralPath $key
    $adapters=@(Get-NetAdapter -Physical | Where-Object { $_.MediaType -eq '802.3' -and $_.InterfaceGuid -eq $record.Adapter })
}
if($adapters.Count -ne 1){exit 21}
$nic=$adapters[0]
$name=[WildcardPattern]::Escape($nic.Name)
$property=Get-NetAdapterAdvancedProperty -Name $name -RegistryKeyword NetworkAddress -ErrorAction SilentlyContinue
if(!$property -or !$property.DisplayName){exit 22}
$display=[WildcardPattern]::Escape($property.DisplayName)
$prior=($property.RegistryValue -join '') -replace '[-:]',''
if(($owned -and $prior -ne $record.Value) -or (!$owned -and $prior)){exit 23}
if($Operation -eq 'Inspect'){Write-Output 'Ethernet override supported. No changes made.';exit 0}
if($Operation -eq 'Restore'){
    Reset-NetAdapterAdvancedProperty -Name $name -DisplayName $display -Confirm:$false
    Remove-ItemProperty -LiteralPath $key -Name Adapter,Value
    Remove-Item -LiteralPath $key
    exit 0
}
if($nic.Status -ne 'Up'){exit 21}
$bytes=New-Object byte[] 6
$rng=[Security.Cryptography.RandomNumberGenerator]::Create()
try{
    do{
        $rng.GetBytes($bytes)
        $bytes[0]=($bytes[0] -band 252) -bor 2
        $new=[BitConverter]::ToString($bytes).Replace('-','')
    }while($new -eq $prior -or $new -eq ($nic.MacAddress -replace '[-:]',''))
}finally{$rng.Dispose()}
if(!$owned){New-Item -Path $key -Force | Out-Null}
Set-ItemProperty -LiteralPath $key -Name Adapter -Value ([string]$nic.InterfaceGuid)
Set-ItemProperty -LiteralPath $key -Name Value -Value $new
try{
    Set-NetAdapterAdvancedProperty -Name $name -RegistryKeyword NetworkAddress -RegistryValue $new -Confirm:$false
    foreach($attempt in 1..30){
        Start-Sleep -Milliseconds 750
        $active=Get-NetAdapter -Name $name -ErrorAction SilentlyContinue
        if(($active.MacAddress -replace '[-:]','') -eq $new -and $active.Status -eq 'Up'){
            $ipv4=Get-NetIPAddress -InterfaceIndex $active.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
                Where-Object { $_.AddressState -eq 'Preferred' -and $_.IPAddress -notlike '169.254.*' }
            if($ipv4){exit 0}
        }
    }
}catch{}
# Restore the prior configuration if the driver rejected the address or could not reconnect.
if($owned){
    Set-NetAdapterAdvancedProperty -Name $name -RegistryKeyword NetworkAddress -RegistryValue $prior -Confirm:$false
    Set-ItemProperty -LiteralPath $key -Name Value -Value $prior
}else{
    Reset-NetAdapterAdvancedProperty -Name $name -DisplayName $display -Confirm:$false
    Remove-ItemProperty -LiteralPath $key -Name Adapter,Value
    Remove-Item -LiteralPath $key
}
exit 24

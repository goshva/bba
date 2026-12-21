$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$log=Join-Path (Get-Location) 'data\amvera-auto.log'
function Write-BbaLog([string]$Line){
 Add-Content -LiteralPath $log -Encoding utf8 -Value ("$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $Line")
}
function Test-BbaVpn {
 [bool](Get-NetAdapter -ErrorAction Stop | Where-Object {$_.InterfaceDescription -match 'OpenVPN' -and $_.Status -eq 'Up'})
}
try {
 if((Test-Path $log) -and (Get-Item $log).Length -gt 2097152){Move-Item -LiteralPath $log -Destination ($log+'.old.log') -Force}
 Write-BbaLog 'start'
 $up=$false
 try{
  $up=Test-BbaVpn
  if(!$up){
   Write-BbaLog 'OpenVPN connecting'
   $client='C:\Program Files\OpenVPN Connect\OpenVPNConnect.exe'
   if(!(Get-Process OpenVPNConnect -ErrorAction SilentlyContinue)){
    Start-Process -FilePath $client -WindowStyle Hidden -ArgumentList '--minimize'
    Start-Sleep -Seconds 5
   }
   $profileId=(Get-Content -Raw data/auto15.json|ConvertFrom-Json).profile
   if($profileId -notmatch '^[0-9]+$'){throw 'Invalid profile'}
   Start-Process -FilePath $client -WindowStyle Hidden -ArgumentList ("--connect-shortcut="+$profileId)
   for($i=0;$i -lt 16;$i++){
    Start-Sleep -Seconds 4
    if(Test-BbaVpn){$up=$true;break}
   }
  }
 }catch{Write-BbaLog 'VPN check failed'}
 if(!$up){Write-BbaLog 'VPN offline; local snapshot only'}
 $opts=@()
 if($up){$opts+='--vpn-up'}
 $lines=& "$env:USERPROFILE\.bun\bin\bun.exe" src/auto15.ts @opts
 $result=$LASTEXITCODE
 foreach($line in $lines){Write-BbaLog $line}
 Write-BbaLog "exit=$result"
 exit $result
}catch{Write-BbaLog ('error '+$_.Exception.GetType().Name);exit 1}

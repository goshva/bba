$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
if(!(Test-Path (Join-Path $root 'data/auto15.json'))){throw 'Configure data/auto15.json first'}
$name='BBA-Amvera-15min';$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$params='-NoProfile -NonInteractive -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'auto15.ps1') + '"'
$action=New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument $params -WorkingDirectory $root
$now=Get-Date;$at=$now.Date.AddMinutes(15*([math]::Floor($now.TimeOfDay.TotalMinutes/15)+1)).AddSeconds(40)
$trigger=New-ScheduledTaskTrigger -Once -At $at -RepetitionInterval (New-TimeSpan -Minutes 15)
$login=New-ScheduledTaskTrigger -AtLogOn -User $user
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 12) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($trigger,$login) -Settings $settings -Principal $principal -Description 'BBA 7745: check OpenVPN, recover missing slices and sync reports to Amvera every 15 minutes.' |Select-Object TaskName,State
Start-ScheduledTask -TaskName $name
Get-ScheduledTaskInfo -TaskName $name|Format-List LastRunTime,NextRunTime,LastTaskResult

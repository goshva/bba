param([ValidateSet("preview","keys","setup","send","watch")][string]$Action="preview",[string]$ConfigPath=(Join-Path $PSScriptRoot 'private.xml'))
$ErrorActionPreference='Stop'
function New-BbaRandom([int]$Size){
  $bytes=New-Object byte[] $Size
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
  [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
}
if($Action -eq 'keys'){
  Write-Host "BBA_VIEW_PASSWORD  $(New-BbaRandom 18)"
  Write-Host "BBA_SYNC_KEY       $(New-BbaRandom 32)"
  Write-Host 'Сохраните оба значения в менеджере паролей. Каждая генерация создаёт новую пару.'
  return
}
if($Action -eq 'setup'){
  $url=(Read-Host 'Введите HTTPS-адрес вашего приложения Amvera без пути').Trim().TrimEnd('/')
  if($url -notmatch '^https://[a-z0-9.-]+$'){throw 'Нужен адрес вида https://ваш-домен'}
  $key=Read-Host 'Введите BBA_SYNC_KEY (ввод скрыт)' -AsSecureString
  if($key.Length -lt 32){throw 'Слишком короткий ключ'}
  $pair=[PSCredential]::new($url,$key)
  $pair|Export-Clixml -LiteralPath $ConfigPath
  Write-Host "Сохранено для текущего пользователя Windows. Адрес $url"
  return
}
$oldKey=$env:BBA_SYNC_KEY
$oldUrl=$env:BBA_URL
try{
  $flags=@()
  if($Action -in @('send','watch')){
    $pair=Import-Clixml -LiteralPath $ConfigPath
    $env:BBA_URL=$pair.UserName
    $env:BBA_SYNC_KEY=$pair.GetNetworkCredential().Password
    Write-Host "Отправка отчётов в $env:BBA_URL"
    $flags+='--send'
    if($Action -eq 'watch'){$flags+='--watch'}
  }
  & bun (Join-Path $PSScriptRoot 'sync.ts') @flags
  if($LASTEXITCODE -ne 0){throw 'Не удалось обработать отчёты'}
}finally{$env:BBA_SYNC_KEY=$oldKey;$env:BBA_URL=$oldUrl}

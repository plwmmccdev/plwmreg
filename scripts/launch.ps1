param([ValidateSet('development','demo','uat')][string]$Mode='development',[switch]$NoBrowser)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location -LiteralPath $root
& powershell -NoProfile -ExecutionPolicy Bypass -File scripts/local-setup.ps1
if($LASTEXITCODE -ne 0){throw 'Local database setup failed.'}
$port=@{development=3000;demo=3100;uat=3200}[$Mode]
$listener=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if($listener){throw "Port $port is already in use. Stop the existing service first."}
& node --env-file=.env.local --import tsx scripts/manage-db.ts $Mode
if($LASTEXITCODE -ne 0){throw 'Database preparation failed.'}
if($Mode -ne 'development' -and !(Test-Path '.next/BUILD_ID')){
 & npm.cmd run build
 if($LASTEXITCODE -ne 0){throw 'Build failed.'}
}
$local=Join-Path $root '.local'
$serve=Join-Path $root 'scripts\serve.mjs'
$node=(Get-Command node).Source
$proc=Start-Process -FilePath $node -ArgumentList @("`"$serve`"",$Mode) -WorkingDirectory $root -WindowStyle Hidden -PassThru
function Test-RegReady([int]$Port) {
 $client=New-Object System.Net.Sockets.TcpClient
 try{
  $client.Connect('127.0.0.1',$Port)
  $stream=$client.GetStream();$stream.ReadTimeout=3000
  $bytes=[Text.Encoding]::ASCII.GetBytes("GET /login HTTP/1.1`r`nHost: localhost:$Port`r`nConnection: close`r`n`r`n")
  $stream.Write($bytes,0,$bytes.Length)
  $reader=New-Object System.IO.StreamReader($stream)
  return ($reader.ReadLine() -match '^HTTP/1\.[01] (200|307|308)')
 }catch{return $false}finally{$client.Dispose()}
}
$ready=$false
for($i=0;$i -lt 90;$i++){
 Start-Sleep -Seconds 1
 if($proc.HasExited){throw "REG stopped. See .local/server-$Mode-error.log."}
 if(Test-RegReady $port){$ready=$true;break}
}
if(!$ready){throw "REG did not become ready. See .local/server-$Mode-error.log."}
if(!$NoBrowser){Start-Process "http://localhost:$port"}
Write-Output "REG $Mode is ready at http://localhost:$port."

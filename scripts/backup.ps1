param([ValidateSet('development','testing','demo','uat')][string]$Mode='development')
$ErrorActionPreference='Stop'
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$envLine=Get-Content -LiteralPath (Join-Path $root '.env.local') | Where-Object {$_ -like 'DATABASE_URL=*'} | Select-Object -First 1
if($envLine -notmatch '^DATABASE_URL=postgresql://reg_app:([a-f0-9]+)@127\.0\.0\.1:55432/reg_development$'){throw 'Expected dedicated local REG database configuration.'}
$password=$Matches[1]
$dir=Join-Path $env:LOCALAPPDATA "MCC-REG\backups\$Mode"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$file=Join-Path $dir ("reg_"+$Mode+"_"+(Get-Date -Format 'yyyyMMdd-HHmmss-fff')+".dump")
$bin='C:\Program Files\PostgreSQL\18\bin'
$env:PGPASSWORD=$password
try{
 & (Join-Path $bin 'pg_dump.exe') -h 127.0.0.1 -p 55432 -U reg_app -d "reg_$Mode" -Fc -f $file
 if($LASTEXITCODE -ne 0){throw 'Database backup failed.'}
 & (Join-Path $bin 'pg_restore.exe') --list $file *> $null
 if($LASTEXITCODE -ne 0){throw 'Backup archive verification failed.'}
 Write-Output "Verified backup: $file"
}finally{Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue}

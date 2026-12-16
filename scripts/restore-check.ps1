$ErrorActionPreference='Stop'
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$private=Join-Path $root '.local'
$owner=Get-Content -LiteralPath (Join-Path $private 'owner-password.txt') -Raw
$bin='C:\Program Files\PostgreSQL\18\bin'
$backup=(& (Join-Path $root 'scripts\backup.ps1') -Mode testing) -replace '^Verified backup: ',''
if(!(Test-Path -LiteralPath $backup)){throw 'Verified test backup not found.'}
$name='reg_restorecheck_'+[Guid]::NewGuid().ToString('N')
if($name -notmatch '^reg_restorecheck_[a-f0-9]{32}$'){throw 'Unexpected restore database name.'}
$env:PGPASSWORD=$owner.Trim()
$created=$false
try{
 & (Join-Path $bin 'createdb.exe') -h 127.0.0.1 -p 55432 -U reg_owner -O reg_app $name
 if($LASTEXITCODE -ne 0){throw 'Could not create isolated restore-check database.'}
 $created=$true
 & (Join-Path $bin 'pg_restore.exe') -h 127.0.0.1 -p 55432 -U reg_owner -d $name --exit-on-error $backup
 if($LASTEXITCODE -ne 0){throw 'Restore check failed.'}
 $count=& (Join-Path $bin 'psql.exe') -h 127.0.0.1 -p 55432 -U reg_owner -d $name -At -c 'SELECT count(*) FROM attendees'
 if($LASTEXITCODE -ne 0 -or [int]$count -lt 1){throw 'Restored records failed verification.'}
 Write-Output "Restore verified. Participant rows: $count"
}finally{
 if($created -and $name -match '^reg_restorecheck_[a-f0-9]{32}$'){
  & (Join-Path $bin 'dropdb.exe') -h 127.0.0.1 -p 55432 -U reg_owner $name
 }
 Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

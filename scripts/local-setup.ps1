$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$dataRoot = Join-Path $env:LOCALAPPDATA 'MCC-REG'
$cluster = Join-Path $dataRoot 'postgres18'
$private = Join-Path $root '.local'
$bin = 'C:\Program Files\PostgreSQL\18\bin'
if (!(Test-Path (Join-Path $bin 'initdb.exe'))) { throw 'PostgreSQL 18 tools were not found at the configured path.' }
New-Item -ItemType Directory -Force -Path $dataRoot,$private | Out-Null
function New-RegSecret {
 $bytes = New-Object byte[] 32
 $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
 try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
 return ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
}
$ownerFile = Join-Path $private 'owner-password.txt'
$envFile = Join-Path $root '.env.local'
if (!(Test-Path (Join-Path $cluster 'PG_VERSION'))) {
 if ((Test-Path $cluster) -or (Test-Path $envFile) -or (Test-Path $ownerFile)) { throw 'Partial setup detected. Inspect the REG local directory before retrying.' }
 $ownerPassword = New-RegSecret
 [IO.File]::WriteAllText($ownerFile,$ownerPassword)
 $pwFile = Join-Path $private 'init-password.tmp'
 [IO.File]::WriteAllText($pwFile,$ownerPassword,[Text.Encoding]::ASCII)
 try {
  & (Join-Path $bin 'initdb.exe') -D $cluster -U reg_owner --auth=scram-sha-256 --encoding=UTF8 --locale=C --pwfile=$pwFile
  if ($LASTEXITCODE -ne 0) { throw 'initdb failed.' }
 } finally { if (Test-Path -LiteralPath $pwFile) { Remove-Item -LiteralPath $pwFile } }
 $appPassword = New-RegSecret
 $authSecret = New-RegSecret
 $seedPassword = New-RegSecret
 $lines = @("DATABASE_URL=postgresql://reg_app:${appPassword}@127.0.0.1:55432/reg_development","REG_APP_PASSWORD=$appPassword","AUTH_SECRET=$authSecret","AUTH_URL=http://localhost:3000","REG_SEED_PASSWORD=$seedPassword","REG_AI_MODE=simulation","REG_LOCAL_TEST_ACCESS=0")
 [IO.File]::WriteAllLines($envFile,$lines,(New-Object Text.UTF8Encoding($false)))
} else {
 if (!(Test-Path $ownerFile) -or !(Test-Path $envFile)) { throw 'Local credentials are missing. Preserve the existing cluster and recover its credentials.' }
 $ownerPassword = [IO.File]::ReadAllText($ownerFile).Trim()
 $appPassword = ((Get-Content $envFile | Where-Object { $_ -like 'REG_APP_PASSWORD=*' }) -split '=',2)[1]
}
& (Join-Path $bin 'pg_ctl.exe') -D $cluster status *> $null
if ($LASTEXITCODE -ne 0) {
 & (Join-Path $bin 'pg_ctl.exe') -D $cluster -l (Join-Path $dataRoot 'postgres.log') -o '-h 127.0.0.1 -p 55432' -w start
 if ($LASTEXITCODE -ne 0) { throw 'Could not start the isolated REG database. Check port 55432 and postgres.log.' }
}
$env:PGPASSWORD = $ownerPassword
try {
 $psql = Join-Path $bin 'psql.exe'
 $roleExists = & $psql -h 127.0.0.1 -p 55432 -U reg_owner -d postgres -At -c "SELECT 1 FROM pg_roles WHERE rolname='reg_app'"
 if ($LASTEXITCODE -ne 0) { throw 'Cannot connect to REG cluster.' }
 if ($roleExists -ne '1') {
  "CREATE ROLE reg_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$appPassword';" | & $psql -h 127.0.0.1 -p 55432 -U reg_owner -d postgres -v ON_ERROR_STOP=1 -q
  if ($LASTEXITCODE -ne 0) { throw 'Could not create REG application role.' }
 }
 foreach ($db in @('reg_development','reg_testing','reg_demo','reg_uat')) {
  $exists = & $psql -h 127.0.0.1 -p 55432 -U reg_owner -d postgres -At -c "SELECT 1 FROM pg_database WHERE datname='$db'"
  if ($exists -ne '1') {
   & (Join-Path $bin 'createdb.exe') -h 127.0.0.1 -p 55432 -U reg_owner -O reg_app $db
   if ($LASTEXITCODE -ne 0) { throw "Could not create $db" }
  }
 }
} finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
Write-Output 'REG local PostgreSQL is ready on 127.0.0.1:55432.'

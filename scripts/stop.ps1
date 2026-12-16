$ErrorActionPreference='Stop'
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
foreach($mode in @('development','demo','uat')){
 $pidFile=Join-Path $root ".local\run-$mode.pid"
 if(!(Test-Path -LiteralPath $pidFile)){continue}
 $number=[int](Get-Content -LiteralPath $pidFile -Raw)
 $p=Get-CimInstance Win32_Process -Filter "ProcessId=$number" -ErrorAction SilentlyContinue
 $expected=Join-Path $root 'scripts\serve.mjs'
 if(!$p -or !$p.CommandLine.Contains($expected)){Write-Output "Skipping stale $mode process record.";continue}
 [IO.File]::WriteAllText((Join-Path $root ".local\stop-$mode"),'stop')
 Write-Output "Requested REG $mode to stop."
}

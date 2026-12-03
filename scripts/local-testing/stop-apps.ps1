$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"

function Stop-Listener([int]$Port, [string]$Pattern, [string]$Label) {
  $listeners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
  if ($listeners.Count -eq 0) {
    Write-Output "$Label is not listening on port $Port"
    return
  }
  $pids = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
  foreach ($procId in $pids) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$procId"
    $command = [string]$proc.CommandLine
    if ($command -notmatch $Pattern) {
      throw "$Label port $Port is owned by an unexpected process. Refusing to stop it."
    }
    Stop-Process -Id $procId -Force
    Write-Output "Stopped $Label pid=$procId port=$Port"
  }
}

Stop-Listener -Port $script:ApiPort -Pattern "src[\\/]index\.ts|@propninja/api" -Label "API"
Stop-Listener -Port $script:WebPort -Pattern "next|@propninja/web" -Label "web"
Write-Output "PostgreSQL was not stopped."

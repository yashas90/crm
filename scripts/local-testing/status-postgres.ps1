$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"
Assert-TestClusterDataDir

$pgCtl = Join-Path $script:PgBin "pg_ctl.exe"
& $pgCtl -D $script:ClusterData status
$running = $LASTEXITCODE -eq 0
if ($running) {
  $postmaster = Assert-ClusterListener
  Write-Output "listener_pid=$($postmaster.ProcessId)"
  Write-Output "listen_address=127.0.0.1"
  Write-Output "port=$script:ClusterPort"
  Write-Output "data_directory=$script:ClusterData"
} else {
  Write-Output "test_cluster=stopped"
  Write-Output "port=$script:ClusterPort"
  Write-Output "data_directory=$script:ClusterData"
}

Get-CimInstance Win32_Service -Filter "Name='postgresql-x64-17' OR Name='postgresql-x64-18'" |
  ForEach-Object { Write-Output ("existing_service " + $_.Name + " " + $_.State) }
foreach ($port in 5432, 5433) {
  $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
  Write-Output "existing_port $port listeners=$($listeners.Count)"
}

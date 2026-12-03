$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"
Assert-TestClusterDataDir

$existing = @(Get-NetTCPConnection -LocalPort $script:ClusterPort -State Listen -ErrorAction SilentlyContinue)
if ($existing.Count -gt 0) {
  $postmaster = Assert-ClusterListener
  Write-Output "Test cluster already running. pid=$($postmaster.ProcessId) port=$script:ClusterPort data=$script:ClusterData"
  return
}

$pgCtl = Join-Path $script:PgBin "pg_ctl.exe"
& $pgCtl -D $script:ClusterData -l (Join-Path $script:ClusterLogs "pg_ctl.startup.log") -w -t 30 start
if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed with exit $LASTEXITCODE" }
$postmaster = Assert-ClusterListener
Write-Output "Test cluster started. pid=$($postmaster.ProcessId) port=$script:ClusterPort listen=127.0.0.1 data=$script:ClusterData"

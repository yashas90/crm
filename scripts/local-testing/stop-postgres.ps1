$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"
Assert-TestClusterDataDir

$pgCtl = Join-Path $script:PgBin "pg_ctl.exe"
& $pgCtl -D $script:ClusterData status | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Output "Test cluster is already stopped. data=$script:ClusterData"
  return
}

$postmaster = Assert-ClusterListener
& $pgCtl -D $script:ClusterData -m fast stop
if ($LASTEXITCODE -ne 0) { throw "pg_ctl stop failed with exit $LASTEXITCODE" }
$still = @(Get-NetTCPConnection -LocalPort $script:ClusterPort -State Listen -ErrorAction SilentlyContinue)
if ($still.Count -gt 0) { throw "Port $script:ClusterPort is still listening after stop" }
Write-Output "Test cluster stopped. former_pid=$($postmaster.ProcessId) port=$script:ClusterPort"
Write-Output "Existing Windows PostgreSQL services were not stopped."

$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"
Assert-ClusterListener | Out-Null
Import-IsolatedApiEnv

$busy = @(Get-NetTCPConnection -LocalPort $script:ApiPort -State Listen -ErrorAction SilentlyContinue)
if ($busy.Count -gt 0) { throw "Port $script:ApiPort is already in use" }

Set-Location $script:RepoRoot
Write-Output "Starting isolated API at $script:ApiUrl"
pnpm --filter @propninja/api start

$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"

$busy = @(Get-NetTCPConnection -LocalPort $script:WebPort -State Listen -ErrorAction SilentlyContinue)
if ($busy.Count -gt 0) { throw "Port $script:WebPort is already in use" }

$env:NEXT_PUBLIC_API_URL = $script:ApiUrl
if ($env:NEXT_PUBLIC_API_URL -ne "http://127.0.0.1:3012") {
  throw "Refusing to start web against a non-local API"
}
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:AUTH_JWT_SECRET -ErrorAction SilentlyContinue

Set-Location $script:RepoRoot
$env:NODE_OPTIONS = "--max-old-space-size=4096"
Write-Output "Starting isolated web at $script:WebUrl against $env:NEXT_PUBLIC_API_URL"
pnpm --filter @propninja/web exec next dev --port $script:WebPort --hostname 127.0.0.1

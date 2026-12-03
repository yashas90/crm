$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"

# 24 GB is installed, but commit charge was already near the 40 GB limit.
# After stopping the previous isolated web process, about 2.8 GB of commit
# remained free. A multi-gigabyte heap would not fit beside Cursor, the API,
# PostgreSQL, and the other Next.js process on port 3000.
$heapMb = 2048
$log = Join-Path $script:ClusterLogs "web-dev.log"

function Test-IsolatedWebCommand([string]$Command) {
  return $Command -match "next" -and $Command -match [regex]::Escape([string]$script:WebPort)
}

$busy = @(Get-NetTCPConnection -LocalPort $script:WebPort -State Listen -ErrorAction SilentlyContinue)
if ($busy.Count -gt 0) {
  $owner = @($busy | Select-Object -ExpandProperty OwningProcess -Unique)
  $unexpected = @()
  foreach ($procId in $owner) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$procId"
    if (-not (Test-IsolatedWebCommand ([string]$proc.CommandLine))) { $unexpected += $procId }
  }
  if ($unexpected.Count -gt 0) {
    throw "Port $script:WebPort is owned by an unexpected process ($($unexpected -join ', ')). Refusing to start another server."
  }
  Write-Output "Isolated web is already running. pid=$($owner -join ',') url=$script:WebUrl"
  exit 0
}

$env:NEXT_PUBLIC_API_URL = $script:ApiUrl
if ($env:NEXT_PUBLIC_API_URL -ne "http://127.0.0.1:3012") {
  throw "Refusing to start web against a non-local API"
}
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:AUTH_JWT_SECRET -ErrorAction SilentlyContinue
$env:NODE_OPTIONS = "--max-old-space-size=$heapMb"
$env:ISOLATED_WEB_DEV = "1"
$env:NEXT_TELEMETRY_DISABLED = "1"

New-Item -ItemType Directory -Force -Path $script:ClusterLogs | Out-Null
$stamp = (Get-Date).ToString("o")
Add-Content -Path $log -Encoding utf8 -Value "---- start $stamp heap_mb=$heapMb api=$env:NEXT_PUBLIC_API_URL source_maps=disabled webpack_cache=off dist=.next-isolated ----"

Set-Location $script:RepoRoot
Write-Output "Starting isolated web at $script:WebUrl against $env:NEXT_PUBLIC_API_URL"
Write-Output "heap_mb=$heapMb source_maps=disabled webpack_cache=off dist=.next-isolated log=$log"

$previousErrorAction = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  & pnpm --filter @propninja/web exec next dev --port $script:WebPort --hostname 127.0.0.1 --disable-source-maps 2>&1 |
    ForEach-Object {
      $text = "$_"
      Add-Content -Path $log -Encoding utf8 -Value $text
      Write-Output $text
    }
} finally {
  $ErrorActionPreference = $previousErrorAction
}
if ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }

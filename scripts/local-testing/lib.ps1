# Shared checks for the independent CRM PostgreSQL test cluster.
# These scripts never print passwords or connection strings.

$script:PgBin = "C:\Program Files\PostgreSQL\18\bin"
$script:ClusterRoot = "D:\Development\PostgreSQL\CRM-Test"
$script:ClusterData = "D:\Development\PostgreSQL\CRM-Test\data"
$script:ClusterLogs = "D:\Development\PostgreSQL\CRM-Test\logs"
$script:ClusterPort = 5434
$script:ApiPort = 3012
$script:WebPort = 3010
$script:ApiUrl = "http://127.0.0.1:3012"
$script:WebUrl = "http://127.0.0.1:3010"
$script:RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$script:ApiEnvFile = Join-Path $script:RepoRoot "apps\api\.env.phase3a.local"

function Assert-TestClusterDataDir {
  $versionFile = Join-Path $script:ClusterData "PG_VERSION"
  if (-not (Test-Path $versionFile)) {
    throw "Expected PostgreSQL data directory was not found at $script:ClusterData"
  }
  $version = ([System.IO.File]::ReadAllText($versionFile)).Trim()
  if ($version -notmatch "^18") {
    throw "Data directory version is '$version', expected PostgreSQL 18"
  }
}

function Get-ClusterPostmasterPid {
  $pidFile = Join-Path $script:ClusterData "postmaster.pid"
  if (-not (Test-Path $pidFile)) { return $null }
  $lines = [System.IO.File]::ReadAllLines($pidFile)
  if ($lines.Count -lt 4) { return $null }
  return [pscustomobject]@{
    ProcessId = [int]$lines[0]
    DataDirectory = $lines[1]
    Port = [int]$lines[3]
  }
}

function Assert-ClusterListener {
  Assert-TestClusterDataDir
  $listener = @(Get-NetTCPConnection -LocalPort $script:ClusterPort -State Listen -ErrorAction SilentlyContinue)
  if ($listener.Count -eq 0) { throw "Nothing is listening on port $script:ClusterPort" }
  $addresses = @($listener | ForEach-Object { $_.LocalAddress } | Sort-Object -Unique)
  if ($addresses.Count -ne 1 -or $addresses[0] -ne "127.0.0.1") {
    throw "Port $script:ClusterPort is not limited to 127.0.0.1 (addresses: $($addresses -join ', '))"
  }
  $postmaster = Get-ClusterPostmasterPid
  if ($null -eq $postmaster) { throw "postmaster.pid is missing from $script:ClusterData" }
  if ($postmaster.DataDirectory -ne ($script:ClusterData -replace '\\','/')) {
    throw "postmaster.pid data directory does not match $script:ClusterData"
  }
  if ($postmaster.Port -ne $script:ClusterPort) {
    throw "postmaster.pid port is $($postmaster.Port), expected $script:ClusterPort"
  }
  $owner = @($listener | Select-Object -ExpandProperty OwningProcess -Unique)
  if ($owner -notcontains $postmaster.ProcessId) {
    throw "Port $script:ClusterPort is owned by pid $($owner -join ',') instead of the test cluster pid $($postmaster.ProcessId)"
  }
  return $postmaster
}

function Import-IsolatedApiEnv {
  if (-not (Test-Path $script:ApiEnvFile)) {
    throw "Missing gitignored env file apps/api/.env.phase3a.local"
  }
  Get-Content $script:ApiEnvFile | ForEach-Object {
    if ($_ -match '^\s*#' -or $_ -notmatch '=') { return }
    $name, $value = $_.Split('=', 2)
    Set-Item -Path "Env:$($name.Trim())" -Value $value
  }
  $expected = '^postgresql://propninja_test_runner:[^@]+@127\.0\.0\.1:5434/propninja_phase3a_test$'
  if ($env:DATABASE_URL -notmatch $expected) {
    throw "Isolated DATABASE_URL does not target 127.0.0.1:5434/propninja_phase3a_test as propninja_test_runner"
  }
  if ($env:PORT -ne "$script:ApiPort") { throw "Isolated API PORT must be $script:ApiPort" }
  if ($env:SCHEDULER_MODE -ne "disabled") { throw "SCHEDULER_MODE must be disabled" }
  if ($env:ALLOW_DEMO_AUTH -ne "false") { throw "ALLOW_DEMO_AUTH must be false" }
  if ($env:NODE_ENV -eq "production") { throw "NODE_ENV must not be production" }
  $env:DOTENV_CONFIG_PATH = $script:ApiEnvFile
  $env:NEXT_PUBLIC_API_URL = $script:ApiUrl
  foreach ($name in @(
    "WHATSAPP_API_TOKEN","WHATSAPP_PHONE_NUMBER_ID","WHATSAPP_VERIFY_TOKEN",
    "TWILIO_ACCOUNT_SID","TWILIO_AUTH_TOKEN","TWILIO_FROM_NUMBER",
    "RESEND_API_KEY","RESEND_FROM_EMAIL",
    "GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REDIRECT_URI",
    "GOOGLE_ADS_DEVELOPER_TOKEN","GOOGLE_ADS_CLIENT_ID","GOOGLE_ADS_CLIENT_SECRET",
    "GOOGLE_ADS_REFRESH_TOKEN","GOOGLE_ADS_CUSTOMER_ID","META_APP_SECRET","META_APP_ID",
    "META_VERIFY_TOKEN","SENTRY_DSN","REDIS_URL"
  )) {
    Remove-Item "Env:$name" -ErrorAction SilentlyContinue
  }
}

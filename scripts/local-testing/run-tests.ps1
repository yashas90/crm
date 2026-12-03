$ErrorActionPreference = "Stop"
. "$PSScriptRoot\lib.ps1"
Set-Location $script:RepoRoot

# Unit tests must not inherit the disposable or any other database URL.
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:REDIS_URL -ErrorAction SilentlyContinue
Remove-Item Env:DOTENV_CONFIG_PATH -ErrorAction SilentlyContinue
$env:NODE_ENV = "test"

Write-Output "Running API unit tests without a database connection."
pnpm --filter @propninja/api test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

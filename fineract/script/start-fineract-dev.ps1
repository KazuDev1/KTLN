$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Resolve-Path (Join-Path $scriptDir "..")
$fineractDir = Join-Path $projectRoot "fineract-dev"
$quickRebuild = Join-Path $fineractDir "quick-rebuild.ps1"

if (-not (Test-Path -LiteralPath $quickRebuild)) {
    Write-Host "Cannot find quick-rebuild.ps1 at: $quickRebuild" -ForegroundColor Red
    exit 1
}

Write-Host "Starting Fineract dev API..." -ForegroundColor Cyan
Write-Host "Project root: $projectRoot" -ForegroundColor DarkGray
Write-Host "Fineract dir: $fineractDir" -ForegroundColor DarkGray
Write-Host "AI scoring service is kept but not started by this script." -ForegroundColor Yellow

Push-Location $fineractDir
try {
    & $quickRebuild
    exit $LASTEXITCODE
} finally {
    Pop-Location
}

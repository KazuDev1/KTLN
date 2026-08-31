[CmdletBinding()]
param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

if ($env:NODE_ENV -eq 'production') {
  throw 'Development reset is disabled when NODE_ENV=production.'
}

$backendDir = Split-Path -Parent $PSScriptRoot
$repoDir = Split-Path -Parent $backendDir
$composeFile = Join-Path $backendDir 'docker-compose.yml'
$envFile = Join-Path $backendDir '.env'

function Get-DotEnvValue {
  param([string]$Name)
  if (-not (Test-Path -LiteralPath $envFile)) { return $null }
  $line = Get-Content -LiteralPath $envFile | Where-Object {
    $_ -match "^\s*$([regex]::Escape($Name))\s*="
  } | Select-Object -First 1
  if (-not $line) { return $null }
  $value = ($line -replace "^\s*$([regex]::Escape($Name))\s*=\s*", '').Trim()
  if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
    $value = $value.Substring(1, $value.Length - 2)
  }
  return $value
}

$minioAccessKey = if ($env:MINIO_ACCESS_KEY) { $env:MINIO_ACCESS_KEY } else { Get-DotEnvValue 'MINIO_ACCESS_KEY' }
$minioSecretKey = if ($env:MINIO_SECRET_KEY) { $env:MINIO_SECRET_KEY } else { Get-DotEnvValue 'MINIO_SECRET_KEY' }
$minioBucket = if ($env:MINIO_EKYC_BUCKET) { $env:MINIO_EKYC_BUCKET } else { Get-DotEnvValue 'MINIO_EKYC_BUCKET' }
if ([string]::IsNullOrWhiteSpace($minioAccessKey) -or [string]::IsNullOrWhiteSpace($minioSecretKey) -or [string]::IsNullOrWhiteSpace($minioBucket)) {
  throw 'MINIO_ACCESS_KEY, MINIO_SECRET_KEY, and MINIO_EKYC_BUCKET are required in backend/.env.'
}

Write-Host '============================================================' -ForegroundColor Red
Write-Host ' RESET DEV ENVIRONMENT (DESTRUCTIVE)' -ForegroundColor Red
Write-Host '============================================================' -ForegroundColor Red
Write-Host 'This removes application data from MongoDB, Fineract clients,' -ForegroundColor Yellow
Write-Host 'Keycloak realm users, and MinIO objects.' -ForegroundColor Yellow
Write-Host 'The Keycloak realm definition and MinIO bucket are recreated.' -ForegroundColor Yellow
Write-Host 'Docker volumes and container definitions are NOT removed.' -ForegroundColor Cyan

if (-not $Force) {
  $answer = Read-Host 'Type RESET-DEV to continue'
  if ($answer -cne 'RESET-DEV') {
    Write-Host 'Cancelled.' -ForegroundColor Yellow
    exit 0
  }
}

Push-Location $backendDir
try {
  Write-Host "`n[1/3] Wiping application data..." -ForegroundColor Magenta
  npm.cmd run db:wipe
  if ($LASTEXITCODE -ne 0) { throw "db:wipe failed with exit code $LASTEXITCODE." }

  Write-Host "`n[2/5] Restarting the active Fineract container..." -ForegroundColor Magenta
  $fineractContainer = $null
  foreach ($candidate in @('fineract', 'fineract-1', 'fineract-dev', 'fineract-dev-fineract-1')) {
    try {
      docker inspect $candidate *> $null 2>&1
    } catch { }
    if ($LASTEXITCODE -eq 0) { $fineractContainer = $candidate; break }
  }
  if (-not $fineractContainer) {
    throw 'No active Fineract container found (expected fineract, fineract-1, or fineract-dev).'
  }
  docker restart $fineractContainer
  if ($LASTEXITCODE -ne 0) { throw "Failed to restart Fineract container '$fineractContainer'." }

  $fineractBaseUrl = Get-DotEnvValue 'FINERACT_BASE_URL'
  $fineractHealthUrl = $fineractBaseUrl -replace '/api/v1/?$', '/actuator/health'
  $fineractReady = $false
  for ($attempt = 1; $attempt -le 60; $attempt++) {
    try {
      $health = Invoke-WebRequest -Uri $fineractHealthUrl -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
      if ($health.StatusCode -ge 200 -and $health.StatusCode -lt 300) { $fineractReady = $true; break }
    } catch { }
    Start-Sleep -Seconds 5
  }
  if (-not $fineractReady) { throw 'Fineract did not become healthy after restart.' }

  Write-Host "`n[3/5] Seeding Fineract catalog..." -ForegroundColor Magenta
  foreach ($seedCommand in @('fineract:seed:charges', 'fineract:seed:loans', 'fineract:seed:savings')) {
    npm.cmd run $seedCommand
    if ($LASTEXITCODE -ne 0) { throw "$seedCommand failed with exit code $LASTEXITCODE." }
  }

  Write-Host "`n[4/5] Importing/synchronizing Keycloak realm..." -ForegroundColor Magenta
  npm.cmd run keycloak:realm
  if ($LASTEXITCODE -ne 0) { throw "keycloak:realm failed with exit code $LASTEXITCODE." }

  Write-Host "`n[5/5] Ensuring MinIO bucket exists..." -ForegroundColor Magenta
  $mcCommand = "mc alias set local http://127.0.0.1:9000 '$minioAccessKey' '$minioSecretKey' >/dev/null 2>&1 && mc mb --ignore-existing local/$minioBucket"
  $compose = @('-f', $composeFile, 'exec', '-T', 'minio', 'sh', '-c', $mcCommand)
  docker compose @compose
  if ($LASTEXITCODE -ne 0) {
    throw 'MinIO bucket initialization failed. Ensure p2p-backend-minio is running and backend/.env is loaded.'
  }

  Write-Host "`nDEV reset completed." -ForegroundColor Green
  Write-Host 'Realm: p2p-lending (definition restored; no app users seeded)' -ForegroundColor White
  Write-Host "Bucket: $minioBucket (empty and present)" -ForegroundColor White
  Write-Host 'Mongo/Fineract application data: cleared' -ForegroundColor White
} finally {
  Pop-Location
}

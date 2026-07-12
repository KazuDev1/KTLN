# ============================================================
# RESET ALL DATA - DELETE ALL OLD DATA
# ============================================================
# This script will:
# 1. Stop and remove all Docker containers + volumes
# 2. Restart containers fresh
# 3. Wait for services to be ready
# ============================================================

param(
    [switch]$SkipConfirmation
)

Write-Host "============================================================" -ForegroundColor Red
Write-Host "  RESET ALL - DELETE ALL OLD DATA" -ForegroundColor Red
Write-Host "============================================================" -ForegroundColor Red
Write-Host ""
Write-Host "  WARNING: This script will delete:" -ForegroundColor Yellow
Write-Host "    - Fineract database (MariaDB)" -ForegroundColor Yellow
Write-Host "    - Keycloak database and realm settings" -ForegroundColor Yellow
Write-Host "    - Credit Scorecard database (MySQL)" -ForegroundColor Yellow
Write-Host ""

if (-not $SkipConfirmation) {
    $confirm = Read-Host "Are you sure you want to continue? (yes/no)"
    if ($confirm -ne "yes") {
        Write-Host "Cancelled." -ForegroundColor Yellow
        exit 0
    }
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$fineractDir = Split-Path -Parent $scriptDir
$fineractSDir = Join-Path (Split-Path -Parent $fineractDir) "fineract-s-dev"

Write-Host "`n=== 1. STOPPING CONTAINERS ===" -ForegroundColor Magenta

# Stop Fineract
Write-Host "   Stopping fineract-dev..." -ForegroundColor Yellow
Push-Location $fineractDir
docker-compose down -v 2>$null
Pop-Location
Write-Host "   Done" -ForegroundColor Green

# Stop Credit Scorecard
Write-Host "   Stopping fineract-s-dev..." -ForegroundColor Yellow
if (Test-Path $fineractSDir) {
    Push-Location $fineractSDir
    docker-compose down -v 2>$null
    Pop-Location
}
Write-Host "   Done" -ForegroundColor Green

Write-Host "`n=== 2. STARTING CONTAINERS ===" -ForegroundColor Magenta

# Start DB and Keycloak first
Write-Host "   Starting db and keycloak..." -ForegroundColor Yellow
Push-Location $fineractDir
docker-compose up -d db keycloak
Pop-Location

# Wait for DB to be healthy
Write-Host "   Waiting for MariaDB to be healthy..." -ForegroundColor Yellow
$maxWait = 60
$waited = 0
while ($waited -lt $maxWait) {
    $status = docker inspect --format "{{.State.Health.Status}}" mariadb 2>$null
    if ($status -eq "healthy") {
        Write-Host "   MariaDB is healthy" -ForegroundColor Green
        break
    }
    Start-Sleep -Seconds 2
    $waited += 2
    Write-Host "   Waiting... ($waited/$maxWait seconds)" -ForegroundColor Gray
}

# Clear Liquibase locks (critical to prevent startup failures)
Write-Host "   Clearing Liquibase locks..." -ForegroundColor Yellow
$dbPassword = "skdcnwauicn2ucnaecasdsajdnizucawencascdca"
docker exec mariadb mariadb -u root -p$dbPassword -e "UPDATE fineract_default.DATABASECHANGELOGLOCK SET LOCKED = 0, LOCKGRANTED = NULL, LOCKEDBY = NULL WHERE ID = 1; UPDATE fineract_tenants.DATABASECHANGELOGLOCK SET LOCKED = 0, LOCKGRANTED = NULL, LOCKEDBY = NULL WHERE ID = 1;" 2>$null
Write-Host "   Locks cleared" -ForegroundColor Green

# Start Fineract
Write-Host "   Starting fineract..." -ForegroundColor Yellow
Push-Location $fineractDir
docker-compose up -d fineract
Pop-Location

# Start Credit Scorecard
Write-Host "   Starting fineract-s-dev..." -ForegroundColor Yellow
if (Test-Path $fineractSDir) {
    Push-Location $fineractSDir
    docker-compose up -d
    Pop-Location
}

Write-Host "`n=== 3. WAITING FOR SERVICES ===" -ForegroundColor Magenta

# Wait for Keycloak
Write-Host "   Waiting for Keycloak (port 9000)..." -ForegroundColor Yellow
$maxWait = 120
$waited = 0
while ($waited -lt $maxWait) {
    try {
        $response = Invoke-WebRequest -Uri "http://localhost:9000/realms/master" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
        if ($response.StatusCode -eq 200) {
            Write-Host "   Keycloak is ready" -ForegroundColor Green
            break
        }
    } catch { }
    Start-Sleep -Seconds 3
    $waited += 3
    Write-Host "   Waiting... ($waited/$maxWait seconds)" -ForegroundColor Gray
}

# Wait for Fineract (migrations take 5-10 minutes on first start)
Write-Host "   Waiting for Fineract (port 8080)..." -ForegroundColor Yellow
Write-Host "   NOTE: First startup takes 5-10 minutes for database migrations" -ForegroundColor Cyan
$maxWait = 600
$waited = 0
while ($waited -lt $maxWait) {
    try {
        $response = Invoke-WebRequest -Uri "http://localhost:8080/fineract-provider/actuator/health" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
        if ($response.StatusCode -eq 200) {
            Write-Host "   Fineract is ready" -ForegroundColor Green
            break
        }
    } catch { }
    Start-Sleep -Seconds 10
    $waited += 10
    if ($waited % 60 -eq 0) {
        Write-Host "   Still waiting... ($waited/$maxWait seconds) - Migrations in progress" -ForegroundColor Gray
    }
}

# Wait for Credit Scorecard
Write-Host "   Waiting for Credit Scorecard (port 8000)..." -ForegroundColor Yellow
$maxWait = 60
$waited = 0
while ($waited -lt $maxWait) {
    try {
        $tcp = New-Object Net.Sockets.TcpClient
        $connect = $tcp.BeginConnect("localhost", 8000, $null, $null)
        $wait = $connect.AsyncWaitHandle.WaitOne(1000, $false)
        if ($tcp.Connected) {
            $tcp.EndConnect($connect)
            $tcp.Close()
            Write-Host "   Credit Scorecard is ready" -ForegroundColor Green
            break
        }
    } catch { }
    Start-Sleep -Seconds 3
    $waited += 3
    Write-Host "   Waiting... ($waited/$maxWait seconds)" -ForegroundColor Gray
}

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "  RESET COMPLETE!" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  Services running:" -ForegroundColor Cyan
Write-Host "    - Keycloak: http://localhost:9000 (admin/admin)" -ForegroundColor White
Write-Host "    - Fineract: http://localhost:8080" -ForegroundColor White
Write-Host "    - Credit Scorecard: http://localhost:8000" -ForegroundColor White
Write-Host ""
Write-Host "  Next: Run FULL-SETUP.ps1" -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Green

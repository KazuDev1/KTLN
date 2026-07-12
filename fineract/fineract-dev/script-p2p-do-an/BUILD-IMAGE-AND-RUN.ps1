Write-Host "STARTING FINERACT REBUILD..." -ForegroundColor Cyan

# 1. Stop existing container and remove old images
Write-Host "1. Stopping fineract container and cleaning Docker..." -ForegroundColor Yellow
docker-compose stop fineract
docker-compose rm -f fineract

# Delete old Docker images to prevent stale layer issues
Write-Host "   -> Removing old fineract images..." -ForegroundColor Yellow
docker rmi fineract-local:dev -f 2>$null
docker rmi fineract:0.1.0-SNAPSHOT -f 2>$null
docker rmi fineract:latest -f 2>$null
docker image prune -f

# 2. Clean Build Environment
Write-Host "2. Cleaning Build Environment..." -ForegroundColor Yellow

# Stop any running Gradle daemons to unlock files
Write-Host "   -> Stopping Gradle Daemons..." -ForegroundColor Yellow
Push-Location ..
.\gradlew.bat --stop
Pop-Location

# Manual Deep Clean of ALL build and bin directories
Write-Host "   -> Force removing ALL build/bin directories..." -ForegroundColor Yellow
$subdirs = Get-ChildItem -Path ".." -Directory
foreach ($dir in $subdirs) {
    $buildPath = Join-Path $dir.FullName "build"
    if (Test-Path $buildPath) {
        Write-Host "      Cleaning $buildPath" -ForegroundColor Gray
        Remove-Item -Recurse -Force $buildPath -ErrorAction SilentlyContinue
    }
    
    # Also clean 'bin' directory (Eclipse/VS Code output) which causes stale binary issues
    $binPath = Join-Path $dir.FullName "bin"
    if (Test-Path $binPath) {
         Write-Host "      Cleaning ROGUE bin directory: $binPath" -ForegroundColor Red
         Remove-Item -Recurse -Force $binPath -ErrorAction SilentlyContinue
    }
}

# 3. Build Docker Image via Gradle (with clean task to ensure fresh compilation)
Write-Host "3. Compiling and Building Docker Image..." -ForegroundColor Yellow
$buildCmd = "..\gradlew.bat -p .. clean :fineract-provider:jibDockerBuild -x test --no-daemon"
Write-Host "   -> Running: $buildCmd" -ForegroundColor Gray
Invoke-Expression $buildCmd

if ($LASTEXITCODE -ne 0) {
    Write-Host "BUILD FAILED!" -ForegroundColor Red
    exit 1
}
Write-Host "BUILD SUCCESSFUL!" -ForegroundColor Green

# 4. Tag image for docker-compose and Start Container
Write-Host "4. Tagging and Starting Container..." -ForegroundColor Yellow
docker tag fineract:0.1.0-SNAPSHOT fineract-local:dev

# Start DB and Keycloak first
Write-Host "   Starting db and keycloak..." -ForegroundColor Cyan
docker-compose up -d db keycloak

# Wait for MariaDB to be healthy
Write-Host "   Waiting for MariaDB to be healthy (max 60 seconds)..." -ForegroundColor Cyan
$maxWait = 60
$waited = 0
while ($waited -lt $maxWait) {
    $status = docker inspect --format "{{.State.Health.Status}}" mariadb 2>$null
    if ($status -eq "healthy") {
        Write-Host "   MariaDB is healthy!" -ForegroundColor Green
        break
    }
    Start-Sleep -Seconds 2
    $waited += 2
}

# Clear Liquibase locks to prevent startup failures
Write-Host "   Clearing Liquibase locks..." -ForegroundColor Yellow
$dbPassword = "skdcnwauicn2ucnaecasdsajdnizucawencascdca"
docker exec mariadb mariadb -u root -p$dbPassword -e "UPDATE fineract_default.DATABASECHANGELOGLOCK SET LOCKED = 0, LOCKGRANTED = NULL, LOCKEDBY = NULL WHERE ID = 1; UPDATE fineract_tenants.DATABASECHANGELOGLOCK SET LOCKED = 0, LOCKGRANTED = NULL, LOCKEDBY = NULL WHERE ID = 1;" 2>$null
Write-Host "   Locks cleared!" -ForegroundColor Green

# Now start Fineract
Write-Host "   Starting Fineract container..." -ForegroundColor Cyan
docker-compose up -d fineract

# 5. Connection Checks
Write-Host "5. Checking Module Connections..." -ForegroundColor Yellow

# Check Wallet Module (Credit Scorecard) - Port 8000
$walletPort = 8000
Write-Host "   Checking Wallet Module (fineract-s-dev) on port $walletPort..." -NoNewline
try {
    $tcp = New-Object Net.Sockets.TcpClient
    $connect = $tcp.BeginConnect("localhost", $walletPort, $null, $null)
    $wait = $connect.AsyncWaitHandle.WaitOne(1000, $false)
    if ($tcp.Connected) {
        $tcp.EndConnect($connect)
        $tcp.Close()
        Write-Host " [OK]" -ForegroundColor Green
    } else {
        Write-Host " [FAILED]" -ForegroundColor Red
        Write-Host "   -> WARNING: Wallet Module is NOT running. Fineract may fail to connect." -ForegroundColor DarkRed
    }
} catch {
    Write-Host " [FAILED]" -ForegroundColor Red
}

# Check Web App - Port 4200
$webPort = 4200
Write-Host "   Checking Web App (mifos-web-app) on port $webPort..." -NoNewline
try {
    $tcp = New-Object Net.Sockets.TcpClient
    $connect = $tcp.BeginConnect("localhost", $webPort, $null, $null)
    $wait = $connect.AsyncWaitHandle.WaitOne(1000, $false)
    if ($tcp.Connected) {
        $tcp.EndConnect($connect)
        $tcp.Close()
        Write-Host " [OK]" -ForegroundColor Green
    } else {
        Write-Host " [FAILED]" -ForegroundColor Red
        Write-Host "   -> WARNING: Web App is NOT running." -ForegroundColor DarkYellow
    }
} catch {
    Write-Host " [FAILED]" -ForegroundColor Red
}

# 6. Important Information
Write-Host "6. IMPORTANT - Fineract Startup Info" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Fineract is now starting up..." -ForegroundColor White
Write-Host "  " -ForegroundColor White
Write-Host "  FIRST STARTUP takes 5-10 minutes for:" -ForegroundColor Yellow
Write-Host "    - Database migrations (1,200+ migrations)" -ForegroundColor Gray
Write-Host "    - Spring context initialization" -ForegroundColor Gray
Write-Host "    - Tomcat server startup" -ForegroundColor Gray
Write-Host "  " -ForegroundColor White
Write-Host "  You can monitor progress with:" -ForegroundColor Cyan
Write-Host "    docker logs -f fineract-dev-fineract-1" -ForegroundColor White
Write-Host "  " -ForegroundColor White
Write-Host "  Look for this message when ready:" -ForegroundColor Cyan
Write-Host "    'Started ServerApplication'" -ForegroundColor Green
Write-Host "  " -ForegroundColor White
Write-Host "  Then run: ./FULL-SETUP.ps1" -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# Option to tail logs immediately
$tail = Read-Host "Do you want to tail logs now? (y/n)"
if ($tail -eq "y") {
    Write-Host "Tailing logs (Ctrl+C to exit)..." -ForegroundColor Cyan
    Start-Sleep -Seconds 2
    docker-compose logs -f fineract
}


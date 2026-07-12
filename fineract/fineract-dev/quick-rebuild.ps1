Write-Host "STARTING FINERACT REBUILD..." -ForegroundColor Cyan

# 1. Stop existing container
Write-Host "1. Stopping fineract container..." -ForegroundColor Yellow
docker-compose stop fineract
docker-compose rm -f fineract

# 2. Build Docker Image via Gradle
Write-Host "2. Compiling and Building Docker Image..." -ForegroundColor Yellow
# Using Invoke-Expression to handle the complex arguments correctly
$buildCmd = ".\gradlew.bat clean :fineract-provider:jibDockerBuild -x test -D`"jib.to.image=fineract-local:dev`" -D`"jib.to.tags=latest`" -PcompileArgs=`"-nowarn`""
Invoke-Expression $buildCmd

if ($LASTEXITCODE -ne 0) {
    Write-Host "BUILD FAILED!" -ForegroundColor Red
    exit 1
}
Write-Host "BUILD SUCCESSFUL!" -ForegroundColor Green

# 3. Start Container
Write-Host "3. restarting container..." -ForegroundColor Yellow
docker-compose up -d

# 4. Logs
Write-Host "4. Tailing logs..." -ForegroundColor Cyan
Start-Sleep -Seconds 2
docker-compose logs -f fineract

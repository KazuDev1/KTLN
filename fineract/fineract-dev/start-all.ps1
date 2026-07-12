Write-Host "STARTING FINERACT API ONLY..." -ForegroundColor Cyan
Write-Host "AI scoring service is kept in fineract-s-dev but will not be started by this script." -ForegroundColor Yellow
Write-Host "Web UI has been removed from this workspace." -ForegroundColor Yellow

.\quick-rebuild.ps1

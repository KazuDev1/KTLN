Write-Host "=== RESET MIFOS PASSWORD ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$userId = "a72fb498-7ea5-46d7-871c-44112350b2f1" # From debug output

try {
    # Get admin token
    Write-Host "`n1. Getting admin token..." -ForegroundColor Yellow
    $adminTokenBody = "client_id=admin-cli&username=admin&password=admin&grant_type=password"
    $adminTokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/master/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $adminTokenBody -ErrorAction Stop
    $adminAccessToken = $adminTokenResponse.access_token
    Write-Host "✅ Admin token OK" -ForegroundColor Green

    $adminHeaders = @{
        "Authorization" = "Bearer $adminAccessToken"
        "Content-Type"  = "application/json"
    }

    # Reset password
    Write-Host "`n2. Resetting password for user mifos..." -ForegroundColor Yellow
    $newPassword = @{
        type = "password"
        value = "password"
        temporary = $false
    } | ConvertTo-Json

    Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/users/$userId/reset-password" -Method Put -Headers $adminHeaders -Body $newPassword -ErrorAction Stop
    Write-Host "✅ Password reset to: password" -ForegroundColor Green

    # Test authentication
    Write-Host "`n3. Testing authentication..." -ForegroundColor Yellow
    $tokenBody = "username=mifos&password=password&client_id=community-app&grant_type=password"

    try {
        $tokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/fineract/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
        Write-Host "✅ Authentication successful!" -ForegroundColor Green
        Write-Host "   Token received with length: $($tokenResponse.access_token.Length)" -ForegroundColor Cyan
    } catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "❌ Authentication still failed (HTTP $statusCode)" -ForegroundColor Red
    }

} catch {
    Write-Host "❌ Error: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "`n=== RESET COMPLETE ===" -ForegroundColor Green

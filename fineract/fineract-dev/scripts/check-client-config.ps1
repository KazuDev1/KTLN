Write-Host "=== CHECK CLIENT CONFIGURATION ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"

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

    # Get client details
    Write-Host "`n2. Getting client details..." -ForegroundColor Yellow
    $clientDetails = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/clients/50a197a1-b488-4297-9459-bcd89ea32b59" -Method Get -Headers $adminHeaders -ErrorAction Stop

    Write-Host "Client 'community-app' configuration:" -ForegroundColor Cyan
    Write-Host "  Client ID: $($clientDetails.clientId)" -ForegroundColor White
    Write-Host "  Enabled: $($clientDetails.enabled)" -ForegroundColor White
    Write-Host "  Public Client: $($clientDetails.publicClient)" -ForegroundColor White
    Write-Host "  Direct Access Grants: $($clientDetails.directAccessGrantsEnabled)" -ForegroundColor White
    Write-Host "  Client Authenticator: $($clientDetails.clientAuthenticatorType)" -ForegroundColor White

    if ($clientDetails.secret) {
        Write-Host "  Has Secret: Yes" -ForegroundColor White
        $clientSecret = "real-client-secret-123" # From docker-compose
    } else {
        Write-Host "  Has Secret: No" -ForegroundColor Yellow
    }

    # Test authentication methods
    Write-Host "`n3. Testing authentication..." -ForegroundColor Yellow

    # Method 1: Public client (no secret)
    Write-Host "   Testing public client auth..." -ForegroundColor Cyan
    $tokenBody1 = "username=mifos&password=password&client_id=community-app&grant_type=password"
    try {
        $tokenResp1 = Invoke-RestMethod -Uri "$keycloakUrl/realms/fineract/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody1 -ErrorAction Stop
        Write-Host "   ✅ SUCCESS: Public client authentication works!" -ForegroundColor Green
        return
    } catch {
        Write-Host "   ❌ FAILED: Public client auth failed" -ForegroundColor Red
    }

    # Method 2: Confidential client (with secret)
    if ($clientSecret) {
        Write-Host "   Testing confidential client auth..." -ForegroundColor Cyan
        $tokenBody2 = "username=mifos&password=password&client_id=community-app&client_secret=$clientSecret&grant_type=password"
        try {
            $tokenResp2 = Invoke-RestMethod -Uri "$keycloakUrl/realms/fineract/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody2 -ErrorAction Stop
            Write-Host "   ✅ SUCCESS: Confidential client authentication works!" -ForegroundColor Green
            return
        } catch {
            Write-Host "   ❌ FAILED: Confidential client auth failed" -ForegroundColor Red
        }
    }

    # If both methods fail
    Write-Host "`n❌ All authentication methods failed!" -ForegroundColor Red
    Write-Host "Possible issues:" -ForegroundColor Yellow
    Write-Host "  - User 'mifos' may not have correct password" -ForegroundColor Cyan
    Write-Host "  - Client configuration may be incorrect" -ForegroundColor Cyan
    Write-Host "  - User may not be enabled" -ForegroundColor Cyan

} catch {
    Write-Host "❌ Error: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "`n=== CHECK COMPLETE ===" -ForegroundColor Green

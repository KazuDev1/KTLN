# fix-mifos-user.ps1
# Xoa va tao lai user mifos trong Keycloak realm 'fineract'
# de tranh loi "Account is not fully set up" khi lay Bearer Token

$KEYCLOAK_URL = "http://localhost:9002"
$ADMIN_USER   = "admin"
$ADMIN_PASS   = "admin"
$REALM        = "fineract"

Write-Host "=== Fix mifos user in Keycloak realm '$REALM' ===" -ForegroundColor Cyan

# 1. Lay admin token
Write-Host "`n[1] Getting admin token..." -ForegroundColor Yellow
$tokenResponse = Invoke-RestMethod `
    -Uri "$KEYCLOAK_URL/realms/master/protocol/openid-connect/token" `
    -Method Post `
    -Body @{ username=$ADMIN_USER; password=$ADMIN_PASS; grant_type="password"; client_id="admin-cli" } `
    -ErrorAction Stop

$token   = $tokenResponse.access_token
$headers = @{ Authorization="Bearer $token"; "Content-Type"="application/json" }
Write-Host "   OK" -ForegroundColor Green

# 2. Kiem tra realm ton tai
Write-Host "`n[2] Checking realm '$REALM' exists..." -ForegroundColor Yellow
try {
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM" -Headers $headers -ErrorAction Stop | Out-Null
    Write-Host "   Realm exists." -ForegroundColor Green
} catch {
    Write-Host "   Realm '$REALM' not found. Creating..." -ForegroundColor Gray
    $realmBody = @{ id=$REALM; realm=$REALM; enabled=$true } | ConvertTo-Json
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms" -Method Post -Headers $headers -Body $realmBody
    Write-Host "   Realm created!" -ForegroundColor Green

    Write-Host "   Creating 'community-app' client..." -ForegroundColor Yellow
    $clientBody = @{
        clientId                  = "community-app"
        enabled                   = $true
        publicClient              = $true
        standardFlowEnabled       = $true
        directAccessGrantsEnabled = $true
        redirectUris              = @("http://localhost:4200/*","http://localhost:3000/*")
        webOrigins                = @("*")
        protocol                  = "openid-connect"
    } | ConvertTo-Json
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/clients" -Method Post -Headers $headers -Body $clientBody
    Write-Host "   Client created!" -ForegroundColor Green
}

# 3. Xoa user mifos cu neu ton tai
Write-Host "`n[3] Removing existing 'mifos' user (if any)..." -ForegroundColor Yellow
$existing = Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/users?username=mifos" -Headers $headers
if ($existing.Count -gt 0) {
    $userId = $existing[0].id
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/users/$userId" -Method Delete -Headers $headers
    Write-Host "   Deleted user id=$userId" -ForegroundColor Gray
} else {
    Write-Host "   No existing user found." -ForegroundColor Gray
}

# 4. Tao lai user voi day du thong tin
Write-Host "`n[4] Creating user 'mifos'..." -ForegroundColor Yellow
$userBody = @{
    username        = "mifos"
    email           = "mifos@fineract.local"
    firstName       = "Mifos"
    lastName        = "Admin"
    enabled         = $true
    emailVerified   = $true
    requiredActions = @()
    credentials     = @(
        @{ type="password"; value="password"; temporary=$false }
    )
} | ConvertTo-Json -Depth 5

Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/users" -Method Post -Headers $headers -Body $userBody
Write-Host "   User 'mifos' created!" -ForegroundColor Green

# 5. Xac nhan
Write-Host "`n[5] Verifying user..." -ForegroundColor Yellow
$newUser = Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/users?username=mifos" -Headers $headers
$u = $newUser[0]
Write-Host "   id             : $($u.id)"
Write-Host "   emailVerified  : $($u.emailVerified)"
Write-Host "   enabled        : $($u.enabled)"
Write-Host "   requiredActions: [$($u.requiredActions -join ', ')]"

# 6. Test lay Bearer Token
Write-Host "`n[6] Testing token acquisition from realm '$REALM'..." -ForegroundColor Yellow
try {
    $testResp = Invoke-RestMethod `
        -Uri "$KEYCLOAK_URL/realms/$REALM/protocol/openid-connect/token" `
        -Method Post `
        -Body @{ grant_type="password"; client_id="community-app"; username="mifos"; password="password" } `
        -ErrorAction Stop
    Write-Host "   Token OK! (expires_in=$($testResp.expires_in)s)" -ForegroundColor Green
} catch {
    Write-Host "   Token FAILED: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "   -> Thu chay: docker restart fineract-dev-fineract-1 roi thu lai" -ForegroundColor Yellow
}

Write-Host "`n=== Done ===" -ForegroundColor Cyan
Write-Host "Next steps:" -ForegroundColor White
Write-Host "  1. docker restart fineract-dev-fineract-1   (cho Fineract load lai JWK)" -ForegroundColor White
Write-Host "  2. cd backend && npm run fineract:seed:charges" -ForegroundColor White
Write-Host "  3. npm run fineract:seed:loans" -ForegroundColor White
Write-Host "  4. npm run fineract:seed:savings" -ForegroundColor White

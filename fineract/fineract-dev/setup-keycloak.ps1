# Keycloak Setup Script for Fineract
# Run this to create the missing 'fineract' realm and 'community-app' client.

$KEYCLOAK_URL = "http://localhost:9000"
$ADMIN_USER = "admin"
$ADMIN_PASS = "admin"

Write-Host "1. Getting Admin Token..." -ForegroundColor Yellow
$tokenResponse = Invoke-RestMethod -Uri "$KEYCLOAK_URL/realms/master/protocol/openid-connect/token" `
    -Method Post `
    -Body @{
        username = $ADMIN_USER
        password = $ADMIN_PASS
        grant_type = "password"
        client_id = "admin-cli"
    } -ErrorAction Stop

$token = $tokenResponse.access_token
$headers = @{
    "Authorization" = "Bearer $token"
    "Content-Type"  = "application/json"
}

Write-Host "2. Creating 'fineract' Realm..." -ForegroundColor Yellow
$realmBody = @{
    id = "fineract"
    realm = "fineract"
    enabled = $true
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms" -Method Post -Headers $headers -Body $realmBody
    Write-Host "   Realm created!" -ForegroundColor Green
} catch {
    $err = $_.Exception.Response.StatusCode.value__
    if ($err -eq 409) {
        Write-Host "   Realm already exists." -ForegroundColor Gray
    } else {
        Write-Error "Failed to create realm: $_"
    }
}

Write-Host "3. Creating 'community-app' Client..." -ForegroundColor Yellow
$clientBody = @{
    clientId = "community-app"
    enabled = $true
    publicClient = $true
    standardFlowEnabled = $true
    directAccessGrantsEnabled = $true
    rootUrl = "http://localhost:4200/"
    redirectUris = @("http://localhost:4200/*")
    webOrigins = @("*")
    protocol = "openid-connect"
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/clients" -Method Post -Headers $headers -Body $clientBody
    Write-Host "   Client 'community-app' created!" -ForegroundColor Green
} catch {
    $err = $_.Exception.Response.StatusCode.value__
    if ($err -eq 409) {
        Write-Host "   Client already exists." -ForegroundColor Gray
    } else {
        Write-Error "Failed to create client: $_"
    }
}

Write-Host "4. Creating Default User (mifos)..." -ForegroundColor Yellow
$userBody = @{
    username = "mifos"
    enabled = $true
    emailVerified = $true
    requiredActions = @()
    credentials = @(
        @{
            type = "password"
            value = "password"
            temporary = $false
        }
    )
} | ConvertTo-Json -Depth 3

try {
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/users" -Method Post -Headers $headers -Body $userBody
    Write-Host "   User 'mifos' created with password 'password'!" -ForegroundColor Green
} catch {
    $err = $_.Exception.Response.StatusCode.value__
    if ($err -eq 409) {
        Write-Host "   User 'mifos' already exists. Updating settings..." -ForegroundColor Yellow
        # Get User ID
        $users = Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/users?username=mifos" -Method Get -Headers $headers
        if ($users.Count -gt 0) {
            $userId = $users[0].id
            $updateBody = @{
                emailVerified = $true
                enabled = $true
                requiredActions = @()
            } | ConvertTo-Json
            Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/users/$userId" -Method Put -Headers $headers -Body $updateBody
            Write-Host "   User 'mifos' updated (Email Verified, No Actions)!" -ForegroundColor Green
        }
    } else {
        Write-Error "Failed to create user: $_"
    }
}


Write-Host "4. Setup Complete! You can now login." -ForegroundColor Cyan
Write-Host "   Default User: fineract / password"
Write-Host "   (If user is missing, you may need to create one via Admin Console at http://localhost:9000)"

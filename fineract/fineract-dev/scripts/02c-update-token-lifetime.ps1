# Script: Update OAuth2 token lifetime in Keycloak
# Usage: .\02c-update-token-lifetime.ps1
#
# Default Config in this script:
# - Access Token: 3600s (1 hour)
# - Refresh Token: 86400s (24 hours)

Write-Host "=== UPDATE KEYCLOAK TOKEN LIFETIME ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$adminUsername = "admin"
$adminPassword = "admin"
$realmName = "fineract"
$clientId = "community-app"

# Configuration (Seconds)
$accessTokenLifespan = 3600      # 1 Hour
$refreshTokenLifespan = 86400    # 24 Hours
$ssoSessionIdleTimeout = 1800    # 30 Minutes
$ssoSessionMaxLifespan = 36000   # 10 Hours

Write-Host "`nTarget Configuration:" -ForegroundColor Yellow
Write-Host "   - Access Token: $accessTokenLifespan seconds ($([math]::Round($accessTokenLifespan/60, 2)) min)" -ForegroundColor Cyan
Write-Host "   - Refresh Token: $refreshTokenLifespan seconds ($([math]::Round($refreshTokenLifespan/3600, 2)) hours)" -ForegroundColor Cyan
Write-Host "   - SSO Session Idle: $ssoSessionIdleTimeout seconds" -ForegroundColor Cyan
Write-Host "   - SSO Session Max: $ssoSessionMaxLifespan seconds" -ForegroundColor Cyan

# 1. Get Admin Token
Write-Host "`n1. Getting Admin Token..." -ForegroundColor Yellow
try {
    $adminTokenBody = "client_id=admin-cli&username=$adminUsername&password=$adminPassword&grant_type=password"
    $adminTokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/master/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $adminTokenBody -ErrorAction Stop
    $adminToken = $adminTokenResponse.access_token
    Write-Host "âœ… Admin token OK" -ForegroundColor Green
} catch {
    Write-Host "âŒ Error getting admin token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$adminHeaders = @{
    "Authorization" = "Bearer $adminToken"
    "Content-Type" = "application/json"
}

# 2. Update Realm Settings
Write-Host "`n2. Updating Realm Settings..." -ForegroundColor Yellow
try {
    # Get current Realm
    $realm = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName" -Method Get -Headers $adminHeaders -ErrorAction Stop
    
    # Update settings
    $realm.accessTokenLifespan = $accessTokenLifespan
    $realm.ssoSessionIdleTimeout = $ssoSessionIdleTimeout
    $realm.ssoSessionMaxLifespan = $ssoSessionMaxLifespan
    $realm.accessTokenLifespanForImplicitFlow = $accessTokenLifespan
    
    # PUT update
    $realmJson = $realm | ConvertTo-Json -Depth 10
    Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName" -Method Put -Headers $adminHeaders -Body $realmJson -ErrorAction Stop
    Write-Host "âœ… Realm token settings updated" -ForegroundColor Green
} catch {
    Write-Host "âŒ Error updating Realm: $($_.Exception.Message)" -ForegroundColor Red
}

# 3. Update Client Settings (Overrides Realm settings)
Write-Host "`n3. Updating Client '$clientId' Settings..." -ForegroundColor Yellow
try {
    # Find client
    Write-Host "   Finding client '$clientId'..." -ForegroundColor Cyan
    $clients = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName/clients" -Method Get -Headers $adminHeaders -ErrorAction Stop
    $client = $clients | Where-Object { $_.clientId -eq $clientId }

    if ($client) {
        Write-Host "   Client found (ID: $($client.id))" -ForegroundColor Green

        # Get full client details
        Write-Host "   Getting client details..." -ForegroundColor Cyan
        $clientDetail = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName/clients/$($client.id)" -Method Get -Headers $adminHeaders -ErrorAction Stop

        # Update client attributes
        if (-not $clientDetail.attributes) {
            $clientDetail.attributes = @{}
        }

        # Set token lifespan attributes (client-level overrides)
        $clientDetail.attributes["access.token.lifespan"] = $accessTokenLifespan.ToString()
        $clientDetail.attributes["client.session.idle.timeout"] = $ssoSessionIdleTimeout.ToString()
        $clientDetail.attributes["client.session.max.lifespan"] = $ssoSessionMaxLifespan.ToString()

        # PUT update
        $clientJson = $clientDetail | ConvertTo-Json -Depth 10
        Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName/clients/$($client.id)" -Method Put -Headers $adminHeaders -Body $clientJson -ErrorAction Stop
        Write-Host "âœ… Client '$clientId' specific settings updated" -ForegroundColor Green
    } else {
        Write-Host "âš ï¸  Client '$clientId' not found in realm '$realmName'" -ForegroundColor Yellow
        Write-Host "   Available clients:" -ForegroundColor Cyan
        $clients | ForEach-Object { Write-Host "     - $($_.clientId)" -ForegroundColor Gray }
    }
} catch {
    Write-Host "âŒ Error updating Client: $($_.Exception.Message)" -ForegroundColor Red

    # Additional error details
    if ($_.Exception.Response) {
        try {
            $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
            $errorBody = $reader.ReadToEnd()
            Write-Host "   HTTP $($_.Exception.Response.StatusCode): $errorBody" -ForegroundColor Red
        } catch {
            Write-Host "   Could not read error response" -ForegroundColor Yellow
        }
    }
}

Write-Host "`n=== COMPLETED ===" -ForegroundColor Green
Write-Host "Note: Changes usually take effect immediately for NEW tokens." -ForegroundColor Yellow
Write-Host "You may need to logout/login again to see the new expiration time." -ForegroundColor Yellow

Write-Host "=== CREATE MIFOS USER ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$adminUser = "admin"
$adminPassword = "admin"
$realmName = "fineract"
$username = "mifos"
$password = "password"

# 1. Get admin token
Write-Host "`n1. Getting admin token..." -ForegroundColor Yellow
try {
    $adminTokenBody = "client_id=admin-cli&username=$adminUser&password=$adminPassword&grant_type=password"
    $adminTokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/master/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $adminTokenBody -ErrorAction Stop
    $adminAccessToken = $adminTokenResponse.access_token
    Write-Host "âœ… Admin token OK" -ForegroundColor Green
}
catch {
    Write-Host "âŒ Error getting admin token." -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit
}

$adminHeaders = @{
    "Authorization" = "Bearer $adminAccessToken"
    "Content-Type"  = "application/json"
}

# 2. Create 'mifos' user
Write-Host "`n2. Creating user mifos..." -ForegroundColor Yellow
$userConfig = @{
    username      = $username
    enabled       = $true
    firstName     = "mifos"
    lastName      = "mifos"
    email         = "mifos@example.com"
    emailVerified = $true
    credentials   = @(
        @{
            type      = "password"
            value     = $password
            temporary = $false
        }
    )
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName/users" -Method Post -Headers $adminHeaders -Body $userConfig -ErrorAction Stop
    Write-Host "âœ… User 'mifos' created successfully." -ForegroundColor Green
}
catch {
    if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
        $statusCode = [int]$_.Exception.Response.StatusCode
        if ($statusCode -eq 409) { 
            Write-Host "âœ… User 'mifos' already exists." -ForegroundColor Green
        }
        else {  
            Write-Host "âŒ HTTP Error $statusCode" -ForegroundColor Red
        }
    }
    else {
        Write-Host "âŒ Unknown Error" -ForegroundColor Red
    }
}

# 3. Create user on Fineract
Write-Host "`n3. Creating user 'mifos' on Fineract..." -ForegroundColor Yellow

$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$oauthClientId = "community-app"
$fineractToken = $null
$fineractHeaders = $null

try {
    Start-Sleep -Seconds 1
    $tokenUrl = "$keycloakUrl/realms/$realmName/protocol/openid-connect/token"
    $tokenBody = "grant_type=password&client_id=$oauthClientId&username=$username&password=$password"
    
    $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
    $fineractToken = $tokenResponse.access_token
    
    $fineractHeaders = @{
        "Authorization" = "Bearer $fineractToken"
        "Content-Type" = "application/json"
        "Fineract-Platform-TenantId" = "default"
        "Accept" = "application/json"
    }
    
    Write-Host "âœ… Got OAuth token with mifos user" -ForegroundColor Green
    
    try {
        $testResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/userdetails" -Method Get -Headers $fineractHeaders -ErrorAction Stop
        Write-Host "âœ… Token is valid, user exists in Fineract" -ForegroundColor Green
    } catch {
        Write-Host "âš ï¸  Token obtained but user may not exist in Fineract yet" -ForegroundColor Yellow
        $fineractToken = $null
    }
} catch {
    Write-Host "âš ï¸ Cannot get OAuth token (User might not exist in Fineract yet)" -ForegroundColor Yellow
}

if ($fineractToken) {
    try {
        $rolesResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/roles?limit=500" -Method Get -Headers $fineractHeaders -ErrorAction Stop
        $adminRoleId = $null
        if ($rolesResponse.Count -gt 0) { $adminRoleId = $rolesResponse[0].id }
        
        if ($adminRoleId) {
             $fineractUserConfig = @{
                username = $username
                firstname = "Mifos"
                lastname = "Admin"
                email = "mifos@example.com"
                officeId = 1
                roles = @($adminRoleId)
                sendPasswordToEmail = $false
                passwordNeverExpires = $true
                password = $password
                repeatPassword = $password
            } | ConvertTo-Json

            try {
                $fineractUserResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/users" -Method Post -Headers $fineractHeaders -Body $fineractUserConfig -ErrorAction Stop
                Write-Host "âœ… User 'mifos' created on Fineract (ID: $($fineractUserResponse.resourceId))" -ForegroundColor Green
            } catch {
                 Write-Host "âš ï¸  User 'mifos' update skipped (likely already exists)." -ForegroundColor Yellow
            }
        }
    } catch {
        Write-Host "âŒ Error getting roles: $($_.Exception.Message)" -ForegroundColor Red
    }
}

Write-Host "`n=== COMPLETED ===" -ForegroundColor Green
if ($fineractToken) {
    Write-Host "âœ… User verified on Keycloak AND Fineract" -ForegroundColor Green
} else {
    Write-Host "âš ï¸ User on Keycloak ONLY" -ForegroundColor Yellow
    Write-Host "   Run: .\scripts\02a-create-user-mifos-helper.ps1" -ForegroundColor Cyan
}

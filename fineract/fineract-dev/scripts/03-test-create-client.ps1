Write-Host "=== TEST CREATE CLIENT (NGUYEN VAN A) ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$adminUsername = "mifos"
$adminPassword = "password"
$oauthClientId = "community-app"

# User to be created (if not exists)
$newUsername = "user1"
$newPassword = "ClientTest123@"

# ==== 0. Check/Create 'user1' in Keycloak ====
Write-Host "`n0. Checking 'user1' in Keycloak..." -ForegroundColor Yellow

try {
    # Get Admin Token
    $adminTokenBody = "client_id=admin-cli&username=admin&password=admin&grant_type=password"
    $adminTokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/master/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $adminTokenBody -ErrorAction Stop
    $keycloakAdminToken = $adminTokenResponse.access_token
    
    $keycloakAdminHeaders = @{
        "Authorization" = "Bearer $keycloakAdminToken"
        "Content-Type" = "application/json"
    }
    
    # Check if user exists
    try {
        $checkUser = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/users?username=$newUsername" -Method Get -Headers $keycloakAdminHeaders -ErrorAction Stop
        if ($checkUser.Count -gt 0) {
            Write-Host "âœ… User 'user1' already exists in Keycloak" -ForegroundColor Green
        } else {
            throw "User not found"
        }
    } catch {
        Write-Host "   Creating 'user1' in Keycloak..." -ForegroundColor Cyan
        $userConfig = @{
            username = $newUsername
            enabled = $true
            firstName = "User"
            lastName = "One"
            email = "user1@example.com"
            emailVerified = $true
            credentials = @(
                @{
                    type = "password"
                    value = $newPassword
                    temporary = $false
                }
            )
        } | ConvertTo-Json
        
        try {
            Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/users" -Method Post -Headers $keycloakAdminHeaders -Body $userConfig -ErrorAction Stop
            Write-Host "âœ… Created 'user1' in Keycloak" -ForegroundColor Green
        } catch {
            if ($_.Exception.Response -and $_.Exception.Response.StatusCode -eq 409) {
                Write-Host "âœ… User 'user1' already exists in Keycloak" -ForegroundColor Green
            } else {
                Write-Host "âš ï¸  Failed to create user in Keycloak: $($_.Exception.Message)" -ForegroundColor Yellow
            }
        }
    }
} catch {
    Write-Host "âš ï¸  Keycloak Admin API unreachable. Skipping user creation." -ForegroundColor Yellow
}

# ==== 1. Check/Create user 'mifos' in Keycloak ====
Write-Host "`n1. Checking user '$adminUsername' in Keycloak..." -ForegroundColor Yellow

try {
    # Check if mifos user exists
    $mifosUser = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/users?username=$adminUsername" -Method Get -Headers $keycloakAdminHeaders -ErrorAction Stop

    if ($mifosUser.Count -gt 0) {
        Write-Host "âœ… User '$adminUsername' exists in Keycloak" -ForegroundColor Green

        # Test if user can authenticate
        Write-Host "   Testing authentication..." -ForegroundColor Cyan
        $tokenUrl = "$keycloakUrl/realms/fineract/protocol/openid-connect/token"
        $tokenBody = "username=$adminUsername&password=$adminPassword&client_id=$oauthClientId&grant_type=password"

        try {
            $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
            $accessToken = $tokenResponse.access_token
            Write-Host "âœ… User '$adminUsername' can authenticate successfully" -ForegroundColor Green
        } catch {
            Write-Host "âŒ User '$adminUsername' exists but cannot authenticate" -ForegroundColor Red
            Write-Host "   Error: $($_.Exception.Message)" -ForegroundColor Red
            Write-Host "`n   Possible solutions:" -ForegroundColor Yellow
            Write-Host "   1. Check password (should be '$adminPassword')" -ForegroundColor Cyan
            Write-Host "   2. Ensure user is enabled" -ForegroundColor Cyan
            Write-Host "   3. Run: .\02a-create-user-mifos.ps1" -ForegroundColor Cyan
            exit 1
        }
    } else {
        Write-Host "âŒ User '$adminUsername' does not exist in Keycloak" -ForegroundColor Red
        Write-Host "`n   Solution: Run the following scripts in order:" -ForegroundColor Yellow
        Write-Host "   1. .\02a-create-user-mifos.ps1" -ForegroundColor Cyan
        Write-Host "   2. .\03-test-create-client.ps1" -ForegroundColor Cyan
        exit 1
    }
} catch {
    Write-Host "âŒ Error checking user '$adminUsername': $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# ==== 1.5. Get OAuth2 Token (mifos) ====
Write-Host "`n1.5. Getting OAuth2 Token ($adminUsername)..." -ForegroundColor Yellow

$headers = @{
    "Authorization" = "Bearer $accessToken"
    "Content-Type" = "application/json"
    "Fineract-Platform-TenantId" = "default"
    "Accept" = "application/json"
}

# ==== 1.5. Check/Create 'user1' in Fineract ====
Write-Host "`n1.5. Checking 'user1' in Fineract..." -ForegroundColor Yellow

try {
    $usersResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/users?search=$newUsername&limit=500" -Method Get -Headers $headers -ErrorAction Stop
    $userExists = $false
    if ($usersResponse.pageItems) {
        foreach ($u in $usersResponse.pageItems) {
            if ($u.username -eq $newUsername) {
                $userExists = $true
                Write-Host "âœ… User 'user1' already exists in Fineract (ID: $($u.id))" -ForegroundColor Green
                break
            }
        }
    }
    
    if (-not $userExists) {
        # Find a role
        $rolesResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/roles?limit=500" -Method Get -Headers $headers -ErrorAction Stop
        $roleId = $null
        foreach ($role in $rolesResponse) {
            if ($role.name -in "Super user", "Super User", "System Administrator") {
                $roleId = $role.id
                break
            }
        }
        if (-not $roleId -and $rolesResponse.Count -gt 0) { $roleId = $rolesResponse[0].id }
        
        if ($roleId) {
            Write-Host "   Creating 'user1' in Fineract..." -ForegroundColor Cyan
            $userPayload = @{
                username = $newUsername
                password = $newPassword
                repeatPassword = $newPassword
                officeId = 1
                firstname = "User"
                lastname = "One"
                email = "user1@example.com"
                roles = @($roleId)
                sendPasswordToEmail = $false
                passwordNeverExpires = $true
            } | ConvertTo-Json
            
            try {
                $createUserResp = Invoke-RestMethod -Uri "$fineractBaseUrl/users" -Method Post -Headers $headers -Body $userPayload -ErrorAction Stop
                Write-Host "âœ… Created 'user1' in Fineract (ID: $($createUserResp.resourceId))" -ForegroundColor Green
            } catch {
                 Write-Host "âš ï¸  Failed to create Fineract user: $($_.Exception.Message)" -ForegroundColor Yellow
            }
        }
    }
} catch {
    Write-Host "âš ï¸  Fineract User Check Failed: $($_.Exception.Message)" -ForegroundColor Yellow
}

# ==== 2. Create Client ====
Write-Host "`n2. Creating Client 'Nguyen Van A'..." -ForegroundColor Yellow
Write-Host "   Using Admin: $adminUsername" -ForegroundColor Cyan

$today = Get-Date -Format "yyyy-MM-dd"

# Note: legalFormId is optional. If you encounter errors about "legalFormId", remove it.
$clientPayload = @{
    officeId = 1
    firstname = "Nguyen"
    lastname = "Van A"
    externalId = "CLI-$((Get-Random -Minimum 1000 -Maximum 9999))"
    dateFormat = "yyyy-MM-dd"
    locale = "en"
    active = $true
    activationDate = $today
    submittedOnDate = $today
    legalFormId = 1 
} | ConvertTo-Json -Depth 5

Write-Host "Payload:" -ForegroundColor Yellow
$clientPayload | Write-Host

try {
    $createResp = Invoke-RestMethod -Uri "$fineractBaseUrl/clients" -Method Post -Headers $headers -Body $clientPayload -ErrorAction Stop
    Write-Host "âœ… Client Created Successfully!" -ForegroundColor Green
    Write-Host "   Client ID: $($createResp.resourceId)" -ForegroundColor Cyan
    Write-Host "   Client ID: $($createResp.clientId)" -ForegroundColor Cyan
} catch {
    Write-Host "âŒ Error creating client" -ForegroundColor Red
    
    if ($_.Exception.Response) {
        $statusCode = [int]$_.Exception.Response.StatusCode
        Write-Host "   Status Code: $statusCode" -ForegroundColor Red
        
        try {
            $stream = $_.Exception.Response.GetResponseStream()
            $reader = New-Object System.IO.StreamReader($stream)
            $errorBody = $reader.ReadToEnd()
            Write-Host "   Details: $errorBody" -ForegroundColor Red
        } catch {}

        if ($statusCode -eq 403) {
            Write-Host "`nâš ï¸  403 FORBIDDEN: User '$adminUsername' lacks 'CREATE_CLIENT' permission." -ForegroundColor Yellow
        }
    } else {
        Write-Host "   Error: $($_.Exception.Message)" -ForegroundColor Red
    }
}

Write-Host "`n=== TEST COMPLETED ===" -ForegroundColor Green

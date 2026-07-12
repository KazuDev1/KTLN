# Helper script: Create user mifos on Fineract using an existing admin user
# Usage: .\02a-create-user-mifos-helper.ps1

Write-Host "=== CREATE MIFOS USER ON FINERACT (HELPER) ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$realmName = "fineract"
$oauthClientId = "community-app"
$keycloakAdminUser = "admin"
$keycloakAdminPassword = "admin"

# List of potential admin users to try
$adminUsers = @(
    @{ username = "mifos"; password = "password" },
    @{ username = "admin"; password = "admin" },
    @{ username = "fineract-admin"; password = "admin" },
    @{ username = "system"; password = "system" }
)

$adminToken = $null
$adminHeaders = $null
$adminUsername = $null

Write-Host "`n1. Finding existing admin user in Fineract..." -ForegroundColor Yellow

foreach ($admin in $adminUsers) {
    try {
        Write-Host "   Trying user: $($admin.username)..." -ForegroundColor Cyan
        $tokenUrl = "$keycloakUrl/realms/$realmName/protocol/openid-connect/token"
        $tokenBody = "grant_type=password&client_id=$oauthClientId&username=$($admin.username)&password=$($admin.password)"
        
        $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
        $testToken = $tokenResponse.access_token
        
        $testHeaders = @{
            "Authorization" = "Bearer $testToken"
            "Content-Type" = "application/json"
            "Fineract-Platform-TenantId" = "default"
            "Accept" = "application/json"
        }
        
        # Test token by calling a simple API
        $testResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/userdetails" -Method Get -Headers $testHeaders -ErrorAction Stop
        
        # If successful, this is a valid admin
        $adminToken = $testToken
        $adminHeaders = $testHeaders
        $adminUsername = $admin.username
        Write-Host "âœ… Found valid admin user: $adminUsername" -ForegroundColor Green
        break
    } catch {
        Write-Host "   âŒ User $($admin.username) invalid or not in Fineract" -ForegroundColor DarkGray
        continue
    }
}

if (-not $adminToken) {
    Write-Host "`nâš ï¸  No admin user found in Fineract" -ForegroundColor Yellow
    Write-Host "`nðŸ”„ Attempting to create 'fineract-admin' in Keycloak to match potential DB user..." -ForegroundColor Cyan
    
    # Get master token
    try {
        $masterTokenBody = "client_id=admin-cli&username=$keycloakAdminUser&password=$keycloakAdminPassword&grant_type=password"
        $masterTokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/master/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $masterTokenBody -ErrorAction Stop
        $masterAdminToken = $masterTokenResponse.access_token
        
        $masterHeaders = @{
            "Authorization" = "Bearer $masterAdminToken"
            "Content-Type" = "application/json"
        }
        
        # Create fineract-admin in realm "fineract"
        $adminUserConfig = @{
            username = "fineract-admin"
            enabled = $true
            firstName = "Fineract"
            lastName = "Admin"
            email = "fineract-admin@example.com"
            emailVerified = $true
            credentials = @(
                @{
                    type = "password"
                    value = "admin"
                    temporary = $false
                }
            )
        } | ConvertTo-Json
        
        try {
            Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName/users" -Method Post -Headers $masterHeaders -Body $adminUserConfig -ErrorAction Stop
            Write-Host "âœ… Created 'fineract-admin' in Keycloak" -ForegroundColor Green
        } catch {
            if ($_.Exception.Response -and $_.Exception.Response.StatusCode -eq 409) {
                Write-Host "âœ… 'fineract-admin' already exists in Keycloak" -ForegroundColor Green
            } else {
                Write-Host "âš ï¸  Failed to create admin in Keycloak: $($_.Exception.Message)" -ForegroundColor Yellow
            }
        }
        
        Start-Sleep -Seconds 2
        
        # Retry login with fineract-admin
        try {
            $tokenUrl = "$keycloakUrl/realms/$realmName/protocol/openid-connect/token"
            $tokenBody = "grant_type=password&client_id=$oauthClientId&username=fineract-admin&password=admin"
            $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
            
            $testHeaders = @{
                "Authorization" = "Bearer $($tokenResponse.access_token)"
                "Content-Type" = "application/json"
                "Fineract-Platform-TenantId" = "default"
                "Accept" = "application/json"
            }
            
            Invoke-RestMethod -Uri "$fineractBaseUrl/userdetails" -Method Get -Headers $testHeaders -ErrorAction Stop
            
            $adminToken = $tokenResponse.access_token
            $adminHeaders = $testHeaders
            $adminUsername = "fineract-admin"
            Write-Host "âœ… 'fineract-admin' can access Fineract API" -ForegroundColor Green
        } catch {
            Write-Host "âš ï¸  'fineract-admin' created in Keycloak but NOT found in Fineract DB." -ForegroundColor Red
            Write-Host "   CRITICAL: Fineract needs at least one user in the DB to start." -ForegroundColor Yellow
            Write-Host "   ACTION REQUIRED: You must insert the first user via SQL or enable Basic Auth." -ForegroundColor Yellow
            exit 1
        }
    } catch {
        Write-Host "âŒ Failed to contact Keycloak Admin API." -ForegroundColor Red
        exit 1
    }
}

# 2. Get Roles
Write-Host "`n2. Getting roles..." -ForegroundColor Yellow
try {
    $rolesResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/roles?limit=500" -Method Get -Headers $adminHeaders -ErrorAction Stop
    $adminRoleId = $null
    
    foreach ($role in $rolesResponse) {
        if ($role.name -eq "Super user" -or $role.name -eq "System Administrator" -or $role.name -eq "Super User") {
            $adminRoleId = $role.id
            break
        }
    }
    
    if (-not $adminRoleId -and $rolesResponse.Count -gt 0) {
        $adminRoleId = $rolesResponse[0].id
        Write-Host "âš ï¸  Super user role not found, using first available role (ID: $adminRoleId)" -ForegroundColor Yellow
    }
    
    if (-not $adminRoleId) { throw "No roles found" }
    Write-Host "âœ… Using role ID: $adminRoleId" -ForegroundColor Green
} catch {
    Write-Host "âŒ Error getting roles: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# 3. Create user mifos
Write-Host "`n3. Creating 'mifos' user on Fineract..." -ForegroundColor Yellow
$username = "mifos"
$password = "password"

# Check if exists
try {
    $usersResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/users?search=$username&limit=500" -Method Get -Headers $adminHeaders -ErrorAction Stop
    $existingUser = $null
    if ($usersResponse.pageItems) {
        foreach ($u in $usersResponse.pageItems) {
            if ($u.username -eq $username) {
                $existingUser = $u
                break
            }
        }
    }
    
    if ($existingUser) {
        Write-Host "âœ… User 'mifos' already exists on Fineract (ID: $($existingUser.id))" -ForegroundColor Green
        Write-Host "`n=== COMPLETED SUCCESSFULLY ===" -ForegroundColor Green
        exit 0
    }
} catch {
    Write-Host "âš ï¸  Could not check existing user: $($_.Exception.Message)" -ForegroundColor Yellow
}

# Create New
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
    $fineractUserResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/users" -Method Post -Headers $adminHeaders -Body $fineractUserConfig -ErrorAction Stop
    Write-Host "âœ… User 'mifos' created successfully (ID: $($fineractUserResponse.resourceId))" -ForegroundColor Green
} catch {
    if ($_.Exception.Response -and $_.Exception.Response.StatusCode -eq 409) {
        Write-Host "âœ… User 'mifos' already exists" -ForegroundColor Green
    } else {
        Write-Host "âŒ Error creating user: $($_.Exception.Message)" -ForegroundColor Red
        try {
             $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
             Write-Host "   Details: $($reader.ReadToEnd())" -ForegroundColor Red
        } catch {}
        exit 1
    }
}

Write-Host "`n=== COMPLETED SUCCESSFULLY ===" -ForegroundColor Green
Write-Host "User: mifos / Password: password" -ForegroundColor Cyan

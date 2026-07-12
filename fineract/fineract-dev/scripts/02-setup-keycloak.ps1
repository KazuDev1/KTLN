# Script 02: Setup Keycloak OAuth2
# Sử dụng: .\02-setup-keycloak.ps1

Write-Host "=== 02. SETUP KEYCLOAK OAUTH2 ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"   
$adminUsername = "admin"
$adminPassword = "admin"

# 1. Lấy admin token
Write-Host "`n1. Lấy admin token..." -ForegroundColor Yellow
try {
    $adminTokenBody = "username=$adminUsername&password=$adminPassword&client_id=admin-cli&grant_type=password"
    $adminTokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/master/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $adminTokenBody
    $adminToken = $adminTokenResponse.access_token
    Write-Host "✅ Admin token OK" -ForegroundColor Green
} catch {
    Write-Host "❌ Lỗi lấy admin token: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Đảm bảo Keycloak đã khởi động: .\01-setup-docker.ps1" -ForegroundColor Yellow
    exit 1
}

$adminHeaders = @{
    "Authorization" = "Bearer $adminToken"
    "Content-Type" = "application/json"
}

# 2. Tạo realm "fineract"
Write-Host "`n2. Tạo realm 'fineract'..." -ForegroundColor Yellow
$realmData = @{
    realm = "fineract"
    displayName = "Fineract OAuth Realm"
    enabled = $true
    loginWithEmailAllowed = $true
    duplicateEmailsAllowed = $false
    resetPasswordAllowed = $true
    editUsernameAllowed = $true
    bruteForceProtected = $false
    permanentLockout = $false
    maxFailureWaitSeconds = 900
    minimumQuickLoginWaitSeconds = 60
    waitIncrementSeconds = 60
    quickLoginCheckMilliSeconds = 1000
    maxDeltaTimeSeconds = 43200
    failureFactor = 30
    # Token settings - tăng thời gian sống token
    accessTokenLifespan = 3600              # 1 giờ (thay vì 300 = 5 phút)
    ssoSessionIdleTimeout = 1800            # 30 phút
    ssoSessionMaxLifespan = 36000          # 10 giờ
    accessTokenLifespanForImplicitFlow = 3600
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms" -Method Post -Headers $adminHeaders -Body $realmData -ErrorAction Stop
    Write-Host "✅ Realm 'fineract' đã tạo" -ForegroundColor Green
} catch {
    $statusCode = $null
    if ($_.Exception.Response) {
        $statusCode = [int]$_.Exception.Response.StatusCode
    }
    
    if ($statusCode -eq 409 -or $_.Exception.Message -like "*already exists*" -or $_.Exception.Message -like "*Conflict*") {
        Write-Host "✅ Realm 'fineract' đã tồn tại, cập nhật settings..." -ForegroundColor Green
        
        # Cập nhật realm settings (token lifetime)
        try {
            $existingRealm = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName" -Method Get -Headers $adminHeaders -ErrorAction Stop
            $existingRealm.accessTokenLifespan = 3600
            $existingRealm.ssoSessionIdleTimeout = 1800
            $existingRealm.ssoSessionMaxLifespan = 36000
            $existingRealm.accessTokenLifespanForImplicitFlow = 3600
            
            $realmUpdateJson = $existingRealm | ConvertTo-Json -Depth 10
            Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName" -Method Put -Headers $adminHeaders -Body $realmUpdateJson -ErrorAction Stop
            Write-Host "✅ Đã cập nhật Realm token settings" -ForegroundColor Green
        } catch {
            Write-Host "⚠️  Không thể cập nhật realm settings: $($_.Exception.Message)" -ForegroundColor Yellow
        }
    } else {
        Write-Host "❌ Lỗi tạo realm: $($_.Exception.Message)" -ForegroundColor Red
    }
}

# 3. Tạo user "user1"
Write-Host "`n3. Tạo user 'user1'..." -ForegroundColor Yellow
$userData = @{
    username = "user1"
    email = "user1@example.com"
    firstName = "User1"
    lastName = "User"
    enabled = $true
    emailVerified = $true
    credentials = @(
        @{
            type = "password"
            value = "ClientTest123@"
            temporary = $false
        }
    )
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/users" -Method Post -Headers $adminHeaders -Body $userData -ErrorAction Stop
    Write-Host "✅ User 'user1' đã tạo" -ForegroundColor Green
} catch {
    $statusCode = $null
    if ($_.Exception.Response) {
        $statusCode = [int]$_.Exception.Response.StatusCode
    }
    
    if ($statusCode -eq 409 -or $_.Exception.Message -like "*already exists*" -or $_.Exception.Message -like "*Conflict*") {
        Write-Host "✅ User 'user1' đã tồn tại" -ForegroundColor Green
    } else {
        Write-Host "❌ Lỗi tạo user: $($_.Exception.Message)" -ForegroundColor Red
    }
}

# 4. Tạo client "community-app"
Write-Host "`n4. Tạo client 'community-app'..." -ForegroundColor Yellow
$clientData = @{
    clientId = "community-app"
    name = "Community App"
    description = "Fineract Community Application"
    enabled = $true
    clientAuthenticatorType = "client-secret"
    secret = "real-client-secret-123"
    standardFlowEnabled = $true
    implicitFlowEnabled = $false
    directAccessGrantsEnabled = $true
    serviceAccountsEnabled = $false
    publicClient = $false
    protocol = "openid-connect"
    attributes = @{
        "access.token.lifespan" = "3600"          # 1 giờ (có thể tăng lên 7200 = 2 giờ, 86400 = 24 giờ)
        "client.session.idle.timeout" = "1800"     # 30 phút
        "client.session.max.lifespan" = "36000"    # 10 giờ
    }
    defaultClientScopes = @("web-origins", "profile", "roles", "email")
    optionalClientScopes = @("address", "phone", "offline_access", "microprofile-jwt")
} | ConvertTo-Json

try {
    $response = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/clients" -Method Post -Headers $adminHeaders -Body $clientData -ErrorAction Stop
    Write-Host "✅ Client 'community-app' đã tạo" -ForegroundColor Green
} catch {
    $statusCode = $null
    if ($_.Exception.Response) {
        $statusCode = [int]$_.Exception.Response.StatusCode
    }
    
    if ($statusCode -eq 409 -or $_.Exception.Message -like "*already exists*" -or $_.Exception.Message -like "*Conflict*") {
        Write-Host "✅ Client 'community-app' đã tồn tại, cập nhật token settings..." -ForegroundColor Green
        
        # Cập nhật client token settings
        try {
            $clients = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/clients" -Method Get -Headers $adminHeaders -ErrorAction Stop
            $communityApp = $clients | Where-Object { $_.clientId -eq "community-app" }
            
            if ($communityApp) {
                $clientDetail = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/clients/$($communityApp.id)" -Method Get -Headers $adminHeaders -ErrorAction Stop
                
                if (-not $clientDetail.attributes) {
                    $clientDetail.attributes = @{}
                }
                $clientDetail.attributes["access.token.lifespan"] = "3600"
                $clientDetail.attributes["client.session.idle.timeout"] = "1800"
                $clientDetail.attributes["client.session.max.lifespan"] = "36000"
                
                $clientUpdateJson = $clientDetail | ConvertTo-Json -Depth 10
                Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/clients/$($communityApp.id)" -Method Put -Headers $adminHeaders -Body $clientUpdateJson -ErrorAction Stop
                Write-Host "✅ Đã cập nhật Client token settings" -ForegroundColor Green
            }
        } catch {
            Write-Host "⚠️  Không thể cập nhật client settings: $($_.Exception.Message)" -ForegroundColor Yellow
        }
    } else {
        Write-Host "❌ Lỗi tạo client: $($_.Exception.Message)" -ForegroundColor Red
    }
}

# 5. Thêm tenant mapper
Write-Host "`n5. Thêm tenant mapper..." -ForegroundColor Yellow
try {
    $clients = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/clients" -Method Get -Headers $adminHeaders
    $communityApp = $clients | Where-Object { $_.clientId -eq "community-app" }
    
    if ($communityApp) {
        $mapperData = @{
            name = "tenant-mapper"
            protocol = "openid-connect"
            protocolMapper = "oidc-hardcoded-claim-mapper"
            config = @{
                claimName = "tenant"
                claimValue = "default"
                accessTokenClaim = $true
                idTokenClaim = $true
                userInfoTokenClaim = $true
            }
        } | ConvertTo-Json

        $response = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/fineract/clients/$($communityApp.id)/protocol-mappers/models" -Method Post -Headers $adminHeaders -Body $mapperData -ErrorAction Stop
        Write-Host "✅ Tenant mapper đã thêm" -ForegroundColor Green
    } else {
        Write-Host "❌ Không tìm thấy client 'community-app'" -ForegroundColor Red
    }
} catch {
    $statusCode = $null
    if ($_.Exception.Response) {
        $statusCode = [int]$_.Exception.Response.StatusCode
    }
    
    if ($statusCode -eq 409 -or $_.Exception.Message -like "*already exists*" -or $_.Exception.Message -like "*Conflict*") {
        Write-Host "✅ Tenant mapper đã tồn tại" -ForegroundColor Green
    } else {
        Write-Host "❌ Lỗi thêm tenant mapper: $($_.Exception.Message)" -ForegroundColor Red
    }
}

Write-Host "`n=== HOÀN THÀNH SETUP KEYCLOAK ===" -ForegroundColor Green
Write-Host "Realm: fineract" -ForegroundColor Cyan
Write-Host "User: user1/ClientTest123@" -ForegroundColor Cyan
Write-Host "Client: community-app" -ForegroundColor Cyan
Write-Host "Tiếp theo: .\03-test-oauth.ps1" -ForegroundColor Yellow

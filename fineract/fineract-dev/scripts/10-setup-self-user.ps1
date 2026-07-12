# Script 10: Tạo/cập nhật AppUser self-service cho client (idempotent)
# Sử dụng: pwsh ./10-setup-self-user.ps1

Write-Host "=== 10. SETUP SELF-SERVICE USER ===" -ForegroundColor Green

# ====== CẤU HÌNH ======
$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"

# Token ADMIN để gọi ADMIN API (nên dùng user admin đã có quyền trong Fineract)
$adminUsername = "mifos"
$adminPassword = "password"
$oauthClientId = "community-app"
$clientSecret = ""   # Để trống nếu client Public; nếu Confidential thì điền secret

# Thông tin user self-service sẽ tạo/cập nhật
$selfUsername = "user1"
$selfPassword = "ClientTest123@"
# Thông tin hồ sơ (một số hệ thống yêu cầu)
$selfEmail    = "user1@example.com"
$selfFirst    = "User"
$selfLast     = "One"

# Client cần map cho user self-service (tên hiển thị trên Fineract)
$clientSearchName = "Test Client"

# ====== HÀM HỖ TRỢ ======
function Get-AccessToken {
    param(
        [string]$username,
        [string]$password
    )
    $tokenUri = "$keycloakUrl/realms/fineract/protocol/openid-connect/token"
    # Thử Public client trước
    try {
        $body = "grant_type=password&client_id=$oauthClientId&username=$username&password=$password"
        return (Invoke-RestMethod -Uri $tokenUri -Method Post -ContentType "application/x-www-form-urlencoded" -Body $body -ErrorAction Stop).access_token
    } catch {
        if ([string]::IsNullOrEmpty($clientSecret)) { throw }
        $body = "grant_type=password&client_id=$oauthClientId&client_secret=$clientSecret&username=$username&password=$password"
        return (Invoke-RestMethod -Uri $tokenUri -Method Post -ContentType "application/x-www-form-urlencoded" -Body $body -ErrorAction Stop).access_token
    }
}

function New-AuthHeaders {
    param([string]$token)
    return @{
        "Authorization" = "Bearer $token"
        "Fineract-Platform-TenantId" = "default"
        "Accept" = "application/json"
        "Content-Type" = "application/json"
    }
}

function Get-RoleIdSelfServiceUser {
    param([hashtable]$headers)
    $roles = Invoke-RestMethod -Uri "$fineractBaseUrl/roles?limit=200" -Method Get -Headers $headers
    foreach ($r in $roles) { if ($r.name -eq "Self Service User") { return $r.id } }
    throw "Không tìm thấy role 'Self Service User'"
}

function Get-ClientIdByName {
    param([hashtable]$headers, [string]$name)
    $resp = Invoke-RestMethod -Uri "$fineractBaseUrl/clients?limit=200&orderBy=id&sortOrder=ASC" -Method Get -Headers $headers
    foreach ($c in $resp.pageItems) { if ($c.displayName -eq $name) { return $c.id } }
    throw "Không tìm thấy client có tên '$name'"
}

function Get-AppUserIdByUsername {
    param([hashtable]$headers, [string]$username)
    try {
        $users = Invoke-RestMethod -Uri "$fineractBaseUrl/users?limit=500" -Method Get -Headers $headers
        if ($users.pageItems) { foreach ($u in $users.pageItems) { if ($u.username -eq $username) { return $u.id } } }
        # Thử thêm với tham số search
        try {
            $users2 = Invoke-RestMethod -Uri "$fineractBaseUrl/users?search=$username&limit=500" -Method Get -Headers $headers
            if ($users2.pageItems) { foreach ($u in $users2.pageItems) { if ($u.username -eq $username) { return $u.id } } }
        } catch {}
        # Thử lần cuối với paging lớn
        try {
            $users3 = Invoke-RestMethod -Uri "$fineractBaseUrl/users?orderBy=id&sortOrder=ASC&limit=2000" -Method Get -Headers $headers
            if ($users3.pageItems) { foreach ($u in $users3.pageItems) { if ($u.username -eq $username) { return $u.id } } }
        } catch {}
        return $null
    } catch {
        return $null
    }
}

# ====== BẮT ĐẦU ======
Write-Host "\n1) Lấy admin token..." -ForegroundColor Yellow
try {
    $adminToken = Get-AccessToken -username $adminUsername -password $adminPassword
    if (-not $adminToken) { throw "Không lấy được token admin" }
    Write-Host "✅ Admin token OK" -ForegroundColor Green
} catch {
    Write-Host "❌ Lỗi lấy admin token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$headers = New-AuthHeaders -token $adminToken

Write-Host "\n2) Lấy ROLE_ID 'Self Service User'..." -ForegroundColor Yellow
try {
    $roleId = Get-RoleIdSelfServiceUser -headers $headers
    Write-Host "✅ ROLE_ID = $roleId" -ForegroundColor Green
} catch {
    Write-Host "❌ Lỗi lấy ROLE_ID: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Write-Host "\n3) Lấy CLIENT_ID cần map..." -ForegroundColor Yellow
try {
    $clientId = Get-ClientIdByName -headers $headers -name $clientSearchName
    Write-Host "✅ CLIENT_ID = $clientId" -ForegroundColor Green
} catch {
    Write-Host "❌ Lỗi lấy CLIENT_ID: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Write-Host "\n4) Tạo/cập nhật AppUser self-service..." -ForegroundColor Yellow
$userPayload = @{ 
    username = $selfUsername
    password = $selfPassword
    repeatPassword = $selfPassword
    officeId = 1
    roles = @(@{ id = $roleId })
    isSelfServiceUser = $true
    clients = @($clientId)
    email = $selfEmail
    firstname = $selfFirst
    lastname = $selfLast
} | ConvertTo-Json

# Thử tạo mới
try {
    Write-Host "   Đang tạo user mới..." -ForegroundColor Yellow
    $createResp = Invoke-RestMethod -Uri "$fineractBaseUrl/users" -Method Post -Headers $headers -Body $userPayload -ErrorAction Stop
    Write-Host "✅ Đã tạo user self-service: $selfUsername (id: $($createResp.resourceId))" -ForegroundColor Green
} catch {
    Write-Host "❌ Lỗi tạo user mới: $($_.Exception.Message)" -ForegroundColor Red
    # In lỗi chi tiết để chẩn đoán
    try {
        if ($_.Exception.Response) {
            $statusCode = $_.Exception.Response.StatusCode.value__
            Write-Host "   Status Code: $statusCode" -ForegroundColor Red
            $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
            $errBody = $reader.ReadToEnd()
            Write-Host "   Error body: $errBody" -ForegroundColor Red
        }
    } catch {
        Write-Host "   Không thể đọc error details" -ForegroundColor Yellow
    }
    # Nếu đã tồn tại → cập nhật
    Write-Host "ℹ️ Không tạo mới được, thử cập nhật nếu user đã tồn tại..." -ForegroundColor Yellow
    $appUserId = Get-AppUserIdByUsername -headers $headers -username $selfUsername
    if ($null -eq $appUserId) {
        Write-Host "❌ Không tìm thấy AppUser '$selfUsername' để cập nhật" -ForegroundColor Red
        exit 1
    }
    # Với update, chỉ gửi các trường cần bật/cập nhật quyền & mapping
    $updatePayload = @{ 
        roles = @(@{ id = $roleId })
        isSelfServiceUser = $true
        clients = @($clientId)
        password = $selfPassword
        repeatPassword = $selfPassword
    } | ConvertTo-Json

    try {
        Invoke-RestMethod -Uri "$fineractBaseUrl/users/$appUserId" -Method Put -Headers $headers -Body $updatePayload -ErrorAction Stop | Out-Null
        Write-Host "✅ Đã cập nhật user '$selfUsername' (id: $appUserId) thành self-service" -ForegroundColor Green
    } catch {
        Write-Host "❌ Lỗi cập nhật user: $($_.Exception.Message)" -ForegroundColor Red
        exit 1
    }
}

Write-Host "\n=== HOÀN THÀNH SETUP SELF-SERVICE USER ===" -ForegroundColor Green
Write-Host "User: $selfUsername / $selfPassword" -ForegroundColor Cyan
Write-Host "Client mapped: $clientId | Role: Self Service User ($roleId)" -ForegroundColor Cyan



# Script tìm user1
Write-Host "=== TÌM USER USER1 ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$username = "mifos"
$password = "password"
$oauthClientId = "community-app"

# Lấy token
Write-Host "`n1. Lấy OAuth2 token..." -ForegroundColor Yellow
$tokenUrl = "$keycloakUrl/realms/fineract/protocol/openid-connect/token"
$tokenBody = "username=$username&password=$password&client_id=$oauthClientId&grant_type=password"

try {
    $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
    $accessToken = $tokenResponse.access_token
    Write-Host "✅ OAuth2 token OK" -ForegroundColor Green
} catch {
    Write-Host "❌ Lỗi lấy OAuth2 token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$headers = @{
    "Authorization" = "Bearer $accessToken"
    "Fineract-Platform-TenantId" = "default"
    "Accept" = "application/json"
}

# Cách 1: search by username
Write-Host "`n2. Search by username=user1..." -ForegroundColor Yellow
try {
    $searchResult = Invoke-RestMethod -Uri "$fineractBaseUrl/users?username=user1" -Method Get -Headers $headers
    Write-Host "Search result:" -ForegroundColor Green
    $searchResult | ConvertTo-Json | Write-Host
} catch {
    Write-Host "❌ Lỗi search username: $($_.Exception.Message)" -ForegroundColor Red
}

# Cách 2: list all users và filter
Write-Host "`n3. List all users và tìm user1..." -ForegroundColor Yellow
try {
    $allUsers = Invoke-RestMethod -Uri "$fineractBaseUrl/users?limit=20" -Method Get -Headers $headers
    Write-Host "All users:" -ForegroundColor Green
    if ($allUsers.pageItems) {
        $user1Found = $false
        foreach ($user in $allUsers.pageItems) {
            Write-Host "User: $($user.username) (ID: $($user.id))" -ForegroundColor White
            if ($user.username -eq 'user1') {
                Write-Host "✅ Tìm thấy user1!" -ForegroundColor Green
                $user | ConvertTo-Json -Depth 2 | Write-Host
                $user1Found = $true
            }
        }
        if (-not $user1Found) {
            Write-Host "❌ Không tìm thấy user1 trong danh sách" -ForegroundColor Red
        }
    }
} catch {
    Write-Host "❌ Lỗi list users: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "`n=== HOÀN THÀNH TÌM USER1 ===" -ForegroundColor Green



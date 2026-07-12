# Script debug Fineract - kiểm tra offices và users
Write-Host "=== DEBUG FINERACT ===" -ForegroundColor Green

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

# Kiểm tra offices
Write-Host "`n2. Kiểm tra offices..." -ForegroundColor Yellow
try {
    $offices = Invoke-RestMethod -Uri "$fineractBaseUrl/offices" -Method Get -Headers $headers
    Write-Host "Offices có sẵn:" -ForegroundColor Green
    foreach ($office in $offices) {
        Write-Host "  ID: $($office.id) - Name: $($office.name)" -ForegroundColor White
    }
} catch {
    Write-Host "❌ Lỗi lấy offices: $($_.Exception.Message)" -ForegroundColor Red
}

# Kiểm tra users hiện tại
Write-Host "`n3. Kiểm tra users hiện tại..." -ForegroundColor Yellow
try {
    $users = Invoke-RestMethod -Uri "$fineractBaseUrl/users?limit=50" -Method Get -Headers $headers
    Write-Host "Users có sẵn:" -ForegroundColor Green
    if ($users.pageItems) {
        foreach ($user in $users.pageItems) {
            Write-Host "  ID: $($user.id) - Username: $($user.username) - FirstName: $($user.firstname)" -ForegroundColor White
        }
    } else {
        Write-Host "  Không có users nào" -ForegroundColor Yellow
    }
} catch {
    Write-Host "❌ Lỗi lấy users: $($_.Exception.Message)" -ForegroundColor Red
}

# Kiểm tra clients
Write-Host "`n4. Kiểm tra clients..." -ForegroundColor Yellow
try {
    $clients = Invoke-RestMethod -Uri "$fineractBaseUrl/clients?limit=50" -Method Get -Headers $headers
    Write-Host "Clients có sẵn:" -ForegroundColor Green
    if ($clients.pageItems) {
        foreach ($client in $clients.pageItems) {
            Write-Host "  ID: $($client.id) - DisplayName: $($client.displayName) - FirstName: $($client.firstname) - LastName: $($client.lastname)" -ForegroundColor White
        }
    } else {
        Write-Host "  Không có clients nào" -ForegroundColor Yellow
    }
} catch {
    Write-Host "❌ Lỗi lấy clients: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "`n=== HOÀN THÀNH DEBUG ===" -ForegroundColor Green



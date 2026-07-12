# Script test tạo user với các cách khác nhau
Write-Host "=== TEST USER CREATION ===" -ForegroundColor Green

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
    "Content-Type" = "application/json"
    "Fineract-Platform-TenantId" = "default"
    "Accept" = "application/json"
}

# Thử tìm user 'mifos'
Write-Host "`n2. Tìm user 'mifos'..." -ForegroundColor Yellow
try {
    $userSearch = Invoke-RestMethod -Uri "$fineractBaseUrl/users?username=mifos" -Method Get -Headers $headers
    Write-Host "User mifos search result:" -ForegroundColor Green
    $userSearch | ConvertTo-Json -Depth 3 | Write-Host
} catch {
    Write-Host "❌ Lỗi tìm user mifos: $($_.Exception.Message)" -ForegroundColor Red
}

# Thử tạo user với ít fields hơn
Write-Host "`n3. Tạo user 'testuser' với role admin..." -ForegroundColor Yellow
$simplePayload = @{
    username = "testuser"
    password = "Test123@"
    repeatPassword = "Test123@"
    officeId = 1
    firstname = "Test"
    lastname = "User"
    email = "test@example.com"
    roles = @(@{ id = 1 })  # Role admin
} | ConvertTo-Json

Write-Host "Simple payload:" -ForegroundColor Yellow
$simplePayload | Write-Host

try {
    $createResp = Invoke-WebRequest -Uri "$fineractBaseUrl/users" -Method Post -Headers $headers -Body $simplePayload -ErrorAction Stop
    Write-Host "✅ Tạo user thành công!" -ForegroundColor Green
    $createResp.Content | Write-Host
} catch {
    Write-Host "❌ Lỗi tạo user: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.Exception.Response) {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "Status: $statusCode" -ForegroundColor Red
        try {
            $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
            $errBody = $reader.ReadToEnd()
            Write-Host "Error: $errBody" -ForegroundColor Red
        } catch {
            Write-Host "Không thể đọc error details" -ForegroundColor Yellow
        }
    }
}

Write-Host "`n=== HOÀN THÀNH TEST ===" -ForegroundColor Green



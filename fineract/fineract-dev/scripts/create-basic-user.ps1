# Script tạo basic user trong Fineract trước
Write-Host "=== TẠO BASIC USER ===" -ForegroundColor Green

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

# Tạo user basic trước (không có self-service role)
Write-Host "`n2. Tạo user basic 'user1'..." -ForegroundColor Yellow
$basicUserPayload = @{
    username = "user1"
    password = "ClientTest123@"
    repeatPassword = "ClientTest123@"
    officeId = 1
    firstname = "User"
    lastname = "One"
    email = "user1@example.com"
} | ConvertTo-Json

Write-Host "Payload cơ bản:" -ForegroundColor Yellow
Write-Host $basicUserPayload -ForegroundColor White

try {
    $createResp = Invoke-RestMethod -Uri "$fineractBaseUrl/users" -Method Post -Headers $headers -Body $basicUserPayload -ErrorAction Stop
    Write-Host "✅ Đã tạo user basic: user1 (id: $($createResp.resourceId))" -ForegroundColor Green
} catch {
    Write-Host "❌ Lỗi tạo user basic: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.Exception.Response) {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "Status Code: $statusCode" -ForegroundColor Red
        try {
            $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
            $errBody = $reader.ReadToEnd()
            Write-Host "Error body: $errBody" -ForegroundColor Red
        } catch {
            Write-Host "Không thể đọc error details" -ForegroundColor Yellow
        }
    }
}

Write-Host "`n=== HOÀN THÀNH TẠO BASIC USER ===" -ForegroundColor Green



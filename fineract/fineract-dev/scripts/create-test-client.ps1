# Script tạo client "Test Client" cho Fineract
Write-Host "=== TẠO TEST CLIENT ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$username = "mifos"
$password = "password"
$oauthClientId = "community-app"
$clientSecret = ""

# 1. Lấy OAuth2 token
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

# 2. Tạo client "Test Client"
Write-Host "`n2. Tạo client 'Test Client'..." -ForegroundColor Yellow
$clientData = @{
    officeId = 1
    legalFormId = 1
    firstname = "Test"
    lastname = "Client"
    dateOfBirth = "1990-01-01"
    locale = "en"
    dateFormat = "yyyy-MM-dd"
    active = $true
} | ConvertTo-Json

Write-Host "Dữ liệu client:" -ForegroundColor Yellow
Write-Host "First Name: Test" -ForegroundColor White
Write-Host "Last Name: Client" -ForegroundColor White
Write-Host "Display Name: Test Client" -ForegroundColor White
Write-Host "Active: true" -ForegroundColor White

try {
    $createClientResponse = Invoke-WebRequest -Uri "$fineractBaseUrl/clients?tenantIdentifier=default" -Method Post -Body $clientData -Headers $headers -ErrorAction Stop
    Write-Host "✅ Tạo client thành công!" -ForegroundColor Green
    Write-Host "Status Code: $($createClientResponse.StatusCode)" -ForegroundColor White
    $responseContent = $createClientResponse.Content | ConvertFrom-Json
    Write-Host "Client ID: $($responseContent.clientId)" -ForegroundColor White
} catch {
    Write-Host "❌ Lỗi tạo client: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.Exception.Response) {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "❌ Status Code: $statusCode" -ForegroundColor Red

        # Đọc response stream để lấy error details
        try {
            $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
            $errorBody = $reader.ReadToEnd()
            Write-Host "Error Body: $errorBody" -ForegroundColor Red
        } catch {
            Write-Host "Không thể đọc error details" -ForegroundColor Yellow
        }
    }
}

Write-Host "`n=== HOÀN THÀNH TẠO TEST CLIENT ===" -ForegroundColor Green

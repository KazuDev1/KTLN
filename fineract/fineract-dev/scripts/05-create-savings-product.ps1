# Script tạo savings product theo API specification
# 
# LƯU Ý QUAN TRỌNG:
# - Savings Product là TEMPLATE/BLUEPRINT định nghĩa quy tắc cho loại tài khoản tiết kiệm
# - Đây KHÔNG phải là tài khoản ngân hàng thực tế của người dùng
# - Tài khoản thực tế (Savings Account) sẽ được tạo từ Product này thông qua script 07-create-savings-account.ps1
# - Quy trình: Product (template) → Client → Savings Account (tài khoản thực tế gắn với Client)
#
Write-Host "=== TẠO SAVINGS PRODUCT (TEMPLATE) THEO API SPEC ===" -ForegroundColor Green
Write-Host "Lưu ý: Đây là template, không phải tài khoản thực tế của người dùng" -ForegroundColor Yellow

$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$username = "mifos"
$password = "password"
$oauthClientId = "community-app"
$clientSecret = "real-client-secret-123"

# 1. Lấy OAuth2 token
Write-Host "`n1. Lấy OAuth2 token..." -ForegroundColor Yellow
$tokenUrl = "$keycloakUrl/realms/fineract/protocol/openid-connect/token"

try {
    $tokenBody = "username=$username&password=$password&client_id=$oauthClientId&grant_type=password&client_secret=$clientSecret"
    $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody
    $accessToken = $tokenResponse.access_token
    Write-Host "OAuth2 token OK" -ForegroundColor Green
} catch {
    Write-Host "Lỗi lấy OAuth2 token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$headers = @{
    "Authorization" = "Bearer $accessToken"
    "Content-Type" = "application/json"
    "Fineract-Platform-TenantId" = "default"
    "Accept" = "application/json"
}

# 2. Tạo savings product (template) theo API specification
Write-Host "`n2. Tạo savings product (template)..." -ForegroundColor Yellow
Write-Host "   Product này sẽ được dùng làm template để tạo tài khoản thực tế sau này" -ForegroundColor Cyan
$productData = @{
    name = "Tài khoản Thanh toán"
    shortName = "TKTH"
    description = "Tài khoản thanh toán VND, tính lãi hàng ngày theo số dư, lãi suất 5% năm, 365 ngày/năm"
    currencyCode = "VND"
    digitsAfterDecimal = 0
    inMultiplesOf = 0
    nominalAnnualInterestRate = 5
    interestCompoundingPeriodType = 1
    interestPostingPeriodType = 4
    interestCalculationType = 1
    interestCalculationDaysInYearType = 365
    accountingRule = 1
    enforceMinRequiredBalance = $false
    isDormancyTrackingActive = $false
    locale = "en"
    withHoldTax = $false
    withdrawalFeeForTransfers = $false
    allowOverdraft = $false
    charges = @()
} | ConvertTo-Json

Write-Host "Dữ liệu gửi đi:" -ForegroundColor Cyan
Write-Host "Name: Tài khoản Thanh toán VND" -ForegroundColor White
Write-Host "Short Name: TKTH" -ForegroundColor White
Write-Host "Currency: VND" -ForegroundColor White
Write-Host "Interest Rate: 5%" -ForegroundColor White
Write-Host "Accounting Rule: 1 (Cash based)" -ForegroundColor White

try {
    $createProductResponse = Invoke-WebRequest -Uri "$fineractBaseUrl/savingsproducts?tenantIdentifier=default" -Method Post -Body $productData -Headers $headers
    Write-Host "Tạo savings product thành công!" -ForegroundColor Green
    Write-Host "Status Code: $($createProductResponse.StatusCode)" -ForegroundColor White
    Write-Host "Response: $($createProductResponse.Content)" -ForegroundColor White
} catch {
    Write-Host "Lỗi tạo savings product: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.Exception.Response) {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "Status Code: $statusCode" -ForegroundColor Red
        if ($_.Exception.Response.Content) {
            Write-Host "Error Details: $($_.Exception.Response.Content)" -ForegroundColor Red
        }
    }
}

Write-Host "`n=== HOÀN THÀNH TẠO SAVINGS PRODUCT (TEMPLATE) ===" -ForegroundColor Green
Write-Host "`nBước tiếp theo:" -ForegroundColor Yellow
Write-Host "  1. Tạo Client (nếu chưa có): .\06-create-client.ps1" -ForegroundColor White
Write-Host "  2. Tạo Savings Account (tài khoản thực tế) từ Product này: .\07-create-savings-account.ps1" -ForegroundColor White
Write-Host "`nLưu ý: Savings Account mới là tài khoản ngân hàng thực tế của người dùng" -ForegroundColor Cyan

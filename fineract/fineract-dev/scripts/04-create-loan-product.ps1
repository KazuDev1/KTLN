# Script tạo Loan Product cho P2P Lending
# 
# LƯU Ý QUAN TRỌNG:
# - Loan Product là TEMPLATE/BLUEPRINT định nghĩa quy tắc cho loại loan
# - Đây KHÔNG phải là loan thực tế của người dùng
# - Loan thực tế sẽ được tạo từ Product này thông qua API
# - Quy trình: Product (template) → Client → Loan (loan thực tế gắn với Client)
#
Write-Host "=== TẠO LOAN PRODUCT (TEMPLATE) CHO P2P LENDING ===" -ForegroundColor Green
Write-Host "Lưu ý: Đây là template, không phải loan thực tế của người dùng" -ForegroundColor Yellow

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

# 2. Tạo Loan Product (template) cho P2P Lending
Write-Host "`n2. Tạo Loan Product (template) cho P2P Lending..." -ForegroundColor Yellow
Write-Host "   Product này sẽ được dùng làm template để tạo loan thực tế sau này" -ForegroundColor Cyan

# Kiểm tra fund có tồn tại không (optional)
$fundId = $null
try {
    $fundsResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/funds" -Method Get -Headers $headers -ErrorAction SilentlyContinue
    if ($fundsResponse -and $fundsResponse.Count -gt 0) {
        $fundId = $fundsResponse[0].id
        Write-Host "   Tìm thấy fund với ID: $fundId" -ForegroundColor Cyan
    }
} catch {
    Write-Host "   Không tìm thấy fund, sẽ bỏ qua fundId" -ForegroundColor Yellow
}

# Tạo productData hashtable
$productData = @{
    name = "P2P Loan Product"
    shortName = "P2P"
    description = "Loan product for P2P lending platform - Rate controlled by server (3% - 25% per month)"
    currencyCode = "VND"
    digitsAfterDecimal = 0
    inMultiplesOf = 0
    principal = 1000000
    minPrincipal = 100000
    maxPrincipal = 100000000
    interestRatePerPeriod = 10.0
    minInterestRatePerPeriod = 3.0
    maxInterestRatePerPeriod = 25.0
    interestRateFrequencyType = 1
    interestType = 0
    interestCalculationPeriodType = 1
    repaymentEvery = 1
    repaymentFrequencyType = 1
    numberOfRepayments = 12
    minNumberOfRepayments = 1
    maxNumberOfRepayments = 60
    amortizationType = 0
    transactionProcessingStrategyCode = "mifos-standard-strategy"
    accountingRule = 1
    locale = "en"
    dateFormat = "yyyy-MM-dd"
    charges = @()
}

# Thêm fundId nếu có
if ($fundId) {
    $productData.fundId = $fundId
}

# Convert sang JSON
$productDataJson = $productData | ConvertTo-Json -Depth 10

Write-Host "Dữ liệu gửi đi:" -ForegroundColor Cyan
Write-Host "Name: P2P Loan Product" -ForegroundColor White
Write-Host "Short Name: P2P" -ForegroundColor White
Write-Host "Currency: VND" -ForegroundColor White
Write-Host "Principal Range: 100,000 - 100,000,000 VND" -ForegroundColor White
Write-Host "Interest Rate Range: 3% - 25% per month" -ForegroundColor White
Write-Host "Repayment Range: 1 - 60 months" -ForegroundColor White
Write-Host "Transaction Strategy: mifos-standard-strategy" -ForegroundColor White
Write-Host "Accounting Rule: 1 (NONE)" -ForegroundColor White

Write-Host "`nRequest Body (JSON):" -ForegroundColor Cyan
Write-Host $productDataJson -ForegroundColor Gray

try {
    $createProductResponse = Invoke-RestMethod -Uri "$fineractBaseUrl/loanproducts?tenantIdentifier=default" -Method Post -Body $productDataJson -Headers $headers -ErrorAction Stop
    Write-Host "`nTạo Loan Product thành công!" -ForegroundColor Green
    
    $productId = $createProductResponse.resourceId
    Write-Host "Product ID: $productId" -ForegroundColor Green
    Write-Host "`n⚠️ QUAN TRỌNG: Lưu Product ID này vào file .env:" -ForegroundColor Yellow
    Write-Host "FINERACT_LOAN_PRODUCT_ID=$productId" -ForegroundColor Cyan
    
    Write-Host "`nResponse:" -ForegroundColor White
    Write-Host ($createProductResponse | ConvertTo-Json -Depth 10)
} catch {
    Write-Host "`nLỗi tạo Loan Product: $($_.Exception.Message)" -ForegroundColor Red
    
    # Try to get error details from exception
    if ($_.Exception.Response) {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "Status Code: $statusCode" -ForegroundColor Red
        
        try {
            $responseStream = $_.Exception.Response.GetResponseStream()
            $streamReader = New-Object System.IO.StreamReader($responseStream, [System.Text.Encoding]::UTF8)
            $responseBody = $streamReader.ReadToEnd()
            $streamReader.Close()
            $responseStream.Close()
            
            if ($responseBody) {
                Write-Host "`nResponse Body:" -ForegroundColor Red
                Write-Host $responseBody -ForegroundColor Yellow
                
                # Try to parse as JSON for better formatting
                try {
                    $errorJson = $responseBody | ConvertFrom-Json
                    Write-Host "`nError Details (Parsed):" -ForegroundColor Red
                    
                    if ($errorJson.errors) {
                        foreach ($error in $errorJson.errors) {
                            Write-Host "  - $($error.defaultUserMessage)" -ForegroundColor Yellow
                            if ($error.args) {
                                Write-Host "    Args: $($error.args -join ', ')" -ForegroundColor Gray
                            }
                            if ($error.parameterName) {
                                Write-Host "    Parameter: $($error.parameterName)" -ForegroundColor Gray
                            }
                        }
                    } elseif ($errorJson.developerMessage) {
                        Write-Host "  Developer Message: $($errorJson.developerMessage)" -ForegroundColor Yellow
                    } elseif ($errorJson.message) {
                        Write-Host "  Message: $($errorJson.message)" -ForegroundColor Yellow
                    } elseif ($errorJson.PSObject.Properties) {
                        Write-Host ($errorJson | ConvertTo-Json -Depth 5) -ForegroundColor Yellow
                    }
                } catch {
                    Write-Host "  (Không thể parse JSON, hiển thị raw response)" -ForegroundColor Gray
                }
            } else {
                Write-Host "Response Body: (trống)" -ForegroundColor Red
            }
        } catch {
            Write-Host "Không thể đọc response body: $($_.Exception.Message)" -ForegroundColor Red
        }
    } elseif ($_.ErrorDetails) {
        Write-Host "`nError Details:" -ForegroundColor Red
        Write-Host $_.ErrorDetails.Message -ForegroundColor Yellow
    } elseif ($_.Exception) {
        Write-Host "`nException Details:" -ForegroundColor Red
        Write-Host $_.Exception.ToString() -ForegroundColor Yellow
    }
    
    Write-Host "`n⚠️ Gợi ý:" -ForegroundColor Yellow
    Write-Host "  1. Kiểm tra các trường bắt buộc có đầy đủ không" -ForegroundColor White
    Write-Host "  2. Kiểm tra enum values có đúng không (interestType, amortizationType, etc.)" -ForegroundColor White
    Write-Host "  3. Kiểm tra transactionProcessingStrategyCode có tồn tại không" -ForegroundColor White
    Write-Host "  4. Kiểm tra fundId có tồn tại không (có thể cần tạo fund trước)" -ForegroundColor White
    Write-Host "  5. Thử tạo loan product qua Fineract UI để xem lỗi chi tiết" -ForegroundColor White
    
    exit 1
}

Write-Host "`n=== HOÀN TẤT ===" -ForegroundColor Green
Write-Host "Loan Product đã được tạo thành công!" -ForegroundColor Green
Write-Host "Bước tiếp theo: Cập nhật FINERACT_LOAN_PRODUCT_ID trong file .env" -ForegroundColor Yellow


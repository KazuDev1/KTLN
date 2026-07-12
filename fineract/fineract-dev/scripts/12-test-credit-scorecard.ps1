# Script 12: Test luồng Loan + Credit Scorecard (ML) end-to-end
# Sử dụng: .\12-test-credit-scorecard.ps1

Write-Host "=== 12. TEST CREDIT SCORECARD VIA LOAN SUBMISSION ===" -ForegroundColor Green

# --- Cấu hình ---
$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$username = "mifos"
$password = "password"
$clientId = 1
$loanProductId = 1
$oauthClientId = "community-app"
$clientSecret = "real-client-secret-123"

# --- Hàm tiện ích ---
function Get-OAuthToken {
    param([string]$user,[string]$pass)

    $tokenUrl = "$keycloakUrl/realms/fineract/protocol/openid-connect/token"

    $body = @{
        grant_type    = "password"
        client_id     = $oauthClientId
        client_secret = $clientSecret
        username      = $user
        password      = $pass
    }

    return Invoke-RestMethod -Uri $tokenUrl -Method Post -Body $body -ContentType "application/x-www-form-urlencoded" -ErrorAction Stop
}

function New-AuthHeaders {
    param([string]$token)
    return @{
        "Authorization"               = "Bearer $token"
        "Content-Type"                = "application/json"
        "Accept"                      = "application/json"
        "Fineract-Platform-TenantId"  = "default"
    }
}

function Get-LoanTemplate {
    param([hashtable]$headers,[int]$client,[int]$product)

    $templateUrl = "$fineractBaseUrl/loans/template?clientId=$client&productId=$product"
    return Invoke-RestMethod -Uri $templateUrl -Method Get -Headers $headers -ErrorAction Stop
}

# --- 1. Token ---
Write-Host "`n1. Lấy OAuth2 token..." -ForegroundColor Yellow
try {
    $tokenResponse = Get-OAuthToken -user $username -pass $password
    $accessToken = $tokenResponse.access_token
    Write-Host "✓ Token OK" -ForegroundColor Green
} catch {
    Write-Host "Không lấy được token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$headers = New-AuthHeaders -token $accessToken

# --- 2. Loan Template ---
Write-Host "`n2. Lấy loan template..." -ForegroundColor Yellow
try {
    $loanTemplate = Get-LoanTemplate -headers $headers -client $clientId -product $loanProductId
    Write-Host "✓ Loan template sẵn sàng (productId=$loanProductId)" -ForegroundColor Green
} catch {
    Write-Host "Không lấy được loan template: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# --- 3. Payload ---
Write-Host "`n3. Chuẩn bị loan payload..." -ForegroundColor Yellow

$submittedOn = (Get-Date).AddDays(-1).ToString("dd MMMM yyyy")
$expectedDisbursement = (Get-Date).AddDays(1).ToString("dd MMMM yyyy")

$loanPayloadObj = @{
    dateFormat = "dd MMMM yyyy"
    locale     = "en"
    clientId   = $clientId
    productId  = $loanProductId

    principal                    = 10000
    loanTermFrequency            = 12
    loanTermFrequencyType        = $loanTemplate.termFrequencyType.id
    numberOfRepayments           = 12
    repaymentEvery               = 1
    repaymentFrequencyType       = $loanTemplate.repaymentFrequencyType.id
    interestRatePerPeriod        = 1
    interestRateFrequencyType    = $loanTemplate.interestRateFrequencyType.id
    amortizationType             = $loanTemplate.amortizationType.id
    interestType                 = $loanTemplate.interestType.id
    interestCalculationPeriodType = $loanTemplate.interestCalculationPeriodType.id
    allowPartialPeriodInterestCalculation = $true

    submittedOnDate         = $submittedOn
    expectedDisbursementDate = $expectedDisbursement

    loanType                       = "individual"
    repaymentScheduleMethod        = $loanTemplate.repaymentScheduleMethod.id
    transactionProcessingStrategyId = $loanTemplate.transactionProcessingStrategyId

    scorecard = @{
        scoringMethod = "ml"
        scoringModel  = "default"
        mlScorecard   = @{
            age          = 32
            sex          = "male"
            job          = "2"
            housing      = "own"
            creditAmount = 10000
            duration     = 12
            purpose      = "business"
        }
    }
}

$loanPayload = $loanPayloadObj | ConvertTo-Json -Depth 8

Write-Host "`nPayload JSON:" -ForegroundColor Cyan
Write-Host $loanPayload

# --- 4. Submit Loan ---
Write-Host "`n4. Submit loan..." -ForegroundColor Yellow

try {
    $loanResponse = Invoke-WebRequest -Uri "$fineractBaseUrl/loans" -Method Post -Headers $headers -Body $loanPayload -ErrorAction Stop
    Write-Host "✓ Loan submit thành công" -ForegroundColor Green
    Write-Host $loanResponse.Content
} catch {
    Write-Host "Submit thất bại: $($_.Exception.Message)" -ForegroundColor Red
    if ($_.Exception.Response) {
        $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        $err = $reader.ReadToEnd()
        Write-Host "`nChi tiết lỗi:" -ForegroundColor Red
        Write-Host $err
    }
    exit 1
}

Write-Host "`n=== HOÀN THÀNH TEST CREDIT SCORECARD ===" -ForegroundColor Green

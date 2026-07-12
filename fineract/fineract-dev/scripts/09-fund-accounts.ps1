# Script 09: Nap tien vao Savings Accounts (chi accounts tu 1 den 20)
# Su dung: .\09-fund-accounts.ps1

Write-Host "=== 09. NAP TIEN VAO SAVINGS ACCOUNTS (1-20) ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"
$username = "mifos"
$password = "password"
$oauthClientId = "community-app"
$clientSecret = "real-client-secret-123"

# Account IDs can nap tien (tu 1 den 20)
$targetAccountIds = 1..20

# 1. Lay OAuth2 token
Write-Host "`n1. Lay OAuth2 token..." -ForegroundColor Yellow
$tokenUrl = "$keycloakUrl/realms/fineract/protocol/openid-connect/token"

try {
    $tokenBody = "username=$username&password=$password&client_id=$oauthClientId&grant_type=password&client_secret=$clientSecret"
    $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody
    $accessToken = $tokenResponse.access_token
    Write-Host "OK OAuth2 token OK" -ForegroundColor Green
} catch {
    Write-Host "Loi lay OAuth2 token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$headers = @{
    "Authorization" = "Bearer $accessToken"
    "Content-Type" = "application/json"
    "Fineract-Platform-TenantId" = "default"
    "Accept" = "application/json"
}

# 2. Kiem tra trang thai savings accounts (chi accounts tu 1-20)
Write-Host "`n2. Kiem tra trang thai savings accounts (1-20)..." -ForegroundColor Yellow

$accountDetails = @()
foreach ($accountId in $targetAccountIds) {
    try {
        $account = Invoke-RestMethod -Uri "$fineractBaseUrl/savingsaccounts/$accountId" -Method Get -Headers $headers
        $accountDetails += [PSCustomObject]@{
            Id = $accountId
            Account = $account
            Status = $account.status.value
            ClientName = $account.clientName
            Balance = $account.summary.accountBalance
            AvailableBalance = $account.summary.availableBalance
        }
        Write-Host "  OK Account $accountId : $($account.status.value) - Client: $($account.clientName) - Balance: $($account.summary.accountBalance)" -ForegroundColor Green
    } catch {
        Write-Host "  Account $accountId khong ton tai hoac khong the truy cap: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

Write-Host "`n  Tong so accounts tim thay: $($accountDetails.Count)" -ForegroundColor Cyan

# 3. Kich hoat va nap tien vao cac accounts tu 1-20
Write-Host "`n3. Kich hoat va nap tien vao accounts (1-20)..." -ForegroundColor Yellow

$currentDate = (Get-Date).ToString("dd MMMM yyyy")
$depositAmount = 100000000  # 100 trieu VND
$depositData = @{
    transactionDate = $currentDate
    transactionAmount = $depositAmount
    dateFormat = "dd MMMM yyyy"
    locale = "en"
    paymentTypeId = 1
} | ConvertTo-Json

Write-Host "  - Du lieu deposit:" -ForegroundColor Cyan
Write-Host "    Amount: $depositAmount VND" -ForegroundColor White
Write-Host "    Date: $currentDate" -ForegroundColor White
Write-Host "    Payment Type: 1" -ForegroundColor White

$successCount = 0
$failCount = 0
$skippedCount = 0

foreach ($accountDetail in $accountDetails) {
    $accountId = $accountDetail.Id
    $account = $accountDetail.Account
    
    Write-Host "`n  - Xu ly Account $accountId ($($accountDetail.Status)) - Client: $($accountDetail.ClientName)" -ForegroundColor Cyan

    # Neu chua Active, thuc hien approve + activate
    if ($accountDetail.Status -ne "Active") {
        Write-Host "    Account chua Active -> thuc hien approve + activate" -ForegroundColor Yellow
        try {
            $approveBody = @{
                approvedOnDate = $currentDate
                dateFormat = "dd MMMM yyyy"
                locale = "en"
            } | ConvertTo-Json
            
            $activateBody = @{
                activatedOnDate = $currentDate
                dateFormat = "dd MMMM yyyy"
                locale = "en"
            } | ConvertTo-Json
            
            Invoke-RestMethod -Uri "$fineractBaseUrl/savingsaccounts/$accountId`?command=approve" -Method Post -Headers $headers -Body $approveBody | Out-Null
            Start-Sleep -Milliseconds 500
            Invoke-RestMethod -Uri "$fineractBaseUrl/savingsaccounts/$accountId`?command=activate" -Method Post -Headers $headers -Body $activateBody | Out-Null
            Write-Host "    OK Da kich hoat account $accountId" -ForegroundColor Green
            Start-Sleep -Milliseconds 500
        } catch {
            Write-Host "    Loi kich hoat account $accountId : $($_.Exception.Message)" -ForegroundColor Red
            $skippedCount++
            continue
        }
    }

    # Thuc hien deposit
    try {
        $depositResponse = Invoke-WebRequest -Uri "$fineractBaseUrl/savingsaccounts/$accountId/transactions?command=deposit" -Method Post -Body $depositData -Headers $headers -UseBasicParsing
        Write-Host "    OK Deposit account $accountId thanh cong!" -ForegroundColor Green
        Write-Host "      Status Code: $($depositResponse.StatusCode)" -ForegroundColor White

        try {
            $depositJson = $depositResponse.Content | ConvertFrom-Json
            if ($depositJson -and $depositJson.subResourceId) {
                Write-Host "      Transaction ID: $($depositJson.subResourceId)" -ForegroundColor White
            }
        } catch {
            Write-Host "      (Khong parse duoc JSON deposit response)" -ForegroundColor Yellow
        }

        $successCount++
        Start-Sleep -Milliseconds 300  # Delay nho giua cac requests
    } catch {
        Write-Host "    Loi deposit account $accountId : $($_.Exception.Message)" -ForegroundColor Red
        if ($_.Exception.Response) {
            $statusCode = $_.Exception.Response.StatusCode.value__
            Write-Host "      Status Code: $statusCode" -ForegroundColor Red
            try {
                $errorStream = $_.Exception.Response.GetResponseStream()
                $reader = New-Object System.IO.StreamReader($errorStream)
                $errorContent = $reader.ReadToEnd()
                Write-Host "      Error Details: $errorContent" -ForegroundColor Red
            } catch {}
        }
        $failCount++
    }
}

Write-Host "`n  - Ket qua nap tien:" -ForegroundColor Cyan
Write-Host "    Thanh cong: $successCount accounts" -ForegroundColor Green
Write-Host "    That bai: $failCount accounts" -ForegroundColor Red
Write-Host "    Bo qua (khong ton tai): $skippedCount accounts" -ForegroundColor Yellow

# 4. Kiem tra so du cuoi cung cho cac accounts tu 1-20
Write-Host "`n4. Kiem tra so du cuoi cung (accounts 1-20)..." -ForegroundColor Yellow

$finalBalances = @()
foreach ($accountId in $targetAccountIds) {
    try {
        $account = Invoke-RestMethod -Uri "$fineractBaseUrl/savingsaccounts/$accountId" -Method Get -Headers $headers
        $finalBalances += [PSCustomObject]@{
            AccountId = $accountId
            ClientName = $account.clientName
            Status = $account.status.value
            AccountBalance = $account.summary.accountBalance
            AvailableBalance = $account.summary.availableBalance
        }
        Write-Host "  - Account $accountId :" -ForegroundColor Cyan
        Write-Host "    Client: $($account.clientName)" -ForegroundColor White
        Write-Host "    Status: $($account.status.value)" -ForegroundColor White
        Write-Host "    Account Balance: $($account.summary.accountBalance)" -ForegroundColor White
        Write-Host "    Available Balance: $($account.summary.availableBalance)" -ForegroundColor White
    } catch {
        Write-Host "  Account $accountId khong ton tai hoac khong the truy cap" -ForegroundColor Yellow
    }
}

Write-Host "`nOK Kiem tra so du hoan tat!" -ForegroundColor Green

# 5. Tom tat ket qua
Write-Host "`n=== TOM TAT KET QUA ===" -ForegroundColor Green
Write-Host "Tong so accounts xu ly: $($targetAccountIds.Count)" -ForegroundColor Cyan
Write-Host "Thanh cong: $successCount" -ForegroundColor Green
Write-Host "That bai: $failCount" -ForegroundColor Red
Write-Host "Bo qua: $skippedCount" -ForegroundColor Yellow
Write-Host "`nSo du da duoc cap nhat cho cac accounts tu 1 den 20!" -ForegroundColor Cyan

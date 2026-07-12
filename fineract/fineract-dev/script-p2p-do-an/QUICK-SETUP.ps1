# ============================================================
# QUICK SETUP - Cai dat nhanh P2P System
# ============================================================
# Script nay tao:
# - 2 san pham vay: BNPL va P2P Lending VN
# - 2 san pham tiet kiem: Vi tra sau (overdraft) va Vi dien tu
# - Keycloak: realm, roles, admin user
# - 4 users: 2 merchants, 1 borrower, 1 investor
# ============================================================

param(
    [string]$KeycloakUrl = "http://localhost:9000",
    [string]$FineractUrl = "http://localhost:8080/fineract-provider/api/v1"
)

$ErrorActionPreference = "Continue"
$today = (Get-Date).AddDays(-1).ToString("dd MMMM yyyy", [System.Globalization.CultureInfo]::InvariantCulture)

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  QUICK SETUP - P2P SYSTEM" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# ============================================================
# HELPER FUNCTIONS
# ============================================================
function Get-KeycloakAdminToken {
    $tokenUrl = "$KeycloakUrl/realms/master/protocol/openid-connect/token"
    $tokenBody = "username=admin&password=admin&client_id=admin-cli&grant_type=password"
    $response = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody
    return $response.access_token
}

function Get-FineractToken {
    $tokenUrl = "$KeycloakUrl/realms/fineract/protocol/openid-connect/token"
    $tokenBody = "username=mifos&password=password&client_id=community-app&grant_type=password&client_secret=real-client-secret-123"
    $response = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody
    return $response.access_token
}

function Get-FineractHeaders {
    param([string]$Token)
    return @{
        "Authorization" = "Bearer $Token"
        "Content-Type" = "application/json"
        "Fineract-Platform-TenantId" = "default"
        "Accept" = "application/json"
    }
}

# ============================================================
# STEP 1: KEYCLOAK SETUP
# ============================================================
Write-Host "=== STEP 1: KEYCLOAK SETUP ===" -ForegroundColor Magenta

Write-Host "   Getting admin token..." -ForegroundColor Yellow
$adminToken = Get-KeycloakAdminToken
$adminHeaders = @{
    "Authorization" = "Bearer $adminToken"
    "Content-Type" = "application/json"
}
Write-Host "   Token OK" -ForegroundColor Green

# Create Realm
Write-Host "   Creating realm 'fineract'..." -ForegroundColor Yellow
$realmData = @{
    realm = "fineract"
    displayName = "Fineract P2P"
    enabled = $true
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri "$KeycloakUrl/admin/realms" -Method Post -Headers $adminHeaders -Body $realmData | Out-Null
    Write-Host "   Realm created" -ForegroundColor Green
} catch {
    Write-Host "   Realm exists" -ForegroundColor Yellow
}

# Create Client
Write-Host "   Creating client 'community-app'..." -ForegroundColor Yellow
$clientData = @{
    clientId = "community-app"
    enabled = $true
    publicClient = $true
    directAccessGrantsEnabled = $true
    standardFlowEnabled = $true
    redirectUris = @("*")
    webOrigins = @("*")
} | ConvertTo-Json

try {
    Invoke-RestMethod -Uri "$KeycloakUrl/admin/realms/fineract/clients" -Method Post -Headers $adminHeaders -Body $clientData | Out-Null
    Write-Host "   Client created" -ForegroundColor Green
} catch {
    Write-Host "   Client exists" -ForegroundColor Yellow
}

# Create Roles
Write-Host "   Creating roles..." -ForegroundColor Yellow
$roles = @("admin", "borrower", "lender", "merchant")
foreach ($role in $roles) {
    try {
        $roleData = @{ name = $role } | ConvertTo-Json
        Invoke-RestMethod -Uri "$KeycloakUrl/admin/realms/fineract/roles" -Method Post -Headers $adminHeaders -Body $roleData | Out-Null
        Write-Host "      $role created" -ForegroundColor Green
    } catch {
        Write-Host "      $role exists" -ForegroundColor Yellow
    }
}

# Create Users
Write-Host "   Creating users..." -ForegroundColor Yellow
$users = @(
    @{ username = "mifos"; password = "password"; firstName = "Admin"; lastName = "System"; role = "admin" }
    @{ username = "merchant1"; password = "password"; firstName = "Merchant"; lastName = "One"; role = "merchant" }
    @{ username = "merchant2"; password = "password"; firstName = "Merchant"; lastName = "Two"; role = "merchant" }
    @{ username = "borrower1"; password = "password"; firstName = "Nguyen"; lastName = "A"; role = "borrower" }
    @{ username = "investor1"; password = "password"; firstName = "Tran"; lastName = "B"; role = "lender" }
)

foreach ($user in $users) {
    $userData = @{
        username = $user.username
        email = "$($user.username)@example.com"
        firstName = $user.firstName
        lastName = $user.lastName
        enabled = $true
        emailVerified = $true
        credentials = @(@{ type = "password"; value = $user.password; temporary = $false })
    } | ConvertTo-Json -Depth 5
    
    try {
        Invoke-RestMethod -Uri "$KeycloakUrl/admin/realms/fineract/users" -Method Post -Headers $adminHeaders -Body $userData | Out-Null
        
        # Assign role
        $kcUsers = Invoke-RestMethod -Uri "$KeycloakUrl/admin/realms/fineract/users?username=$($user.username)" -Headers $adminHeaders
        $userId = $kcUsers[0].id
        $kcRoles = Invoke-RestMethod -Uri "$KeycloakUrl/admin/realms/fineract/roles" -Headers $adminHeaders
        $roleObj = $kcRoles | Where-Object { $_.name -eq $user.role }
        
        if ($roleObj) {
            $roleAssignment = @(@{ id = $roleObj.id; name = $roleObj.name }) | ConvertTo-Json
            Invoke-RestMethod -Uri "$KeycloakUrl/admin/realms/fineract/users/$userId/role-mappings/realm" -Method Post -Headers $adminHeaders -Body $roleAssignment -ContentType "application/json" | Out-Null
        }
        
        Write-Host "      $($user.username) ($($user.role)) created" -ForegroundColor Green
    } catch {
        Write-Host "      $($user.username) exists" -ForegroundColor Yellow
    }
}

# ============================================================
# STEP 2: FINERACT PRODUCTS
# ============================================================
Write-Host ""
Write-Host "=== STEP 2: FINERACT PRODUCTS ===" -ForegroundColor Magenta

Write-Host "   Getting Fineract token..." -ForegroundColor Yellow
$fineractToken = Get-FineractToken
$headers = Get-FineractHeaders -Token $fineractToken
Write-Host "   Token OK" -ForegroundColor Green

# Activate VND
Write-Host "   Activating VND currency..." -ForegroundColor Yellow
try {
    $currencyTemplate = Invoke-RestMethod -Uri "$FineractUrl/currencies?fields=selectedCurrencyOptions" -Headers $headers
    $current = $currencyTemplate.selectedCurrencyOptions | ForEach-Object { $_.code }
    if ($current -notcontains "VND") {
        $currencies = @($current) + @("VND") | Select-Object -Unique
        $body = @{ currencies = $currencies } | ConvertTo-Json
        Invoke-RestMethod -Uri "$FineractUrl/currencies" -Method PUT -Headers $headers -Body $body | Out-Null
    }
    Write-Host "   VND activated" -ForegroundColor Green
} catch {
    Write-Host "   Currency error (continue anyway)" -ForegroundColor Yellow
}

# ============================================================
# LOAN PRODUCT 1: BNPL
# ============================================================
Write-Host "   Creating BNPL loan product..." -ForegroundColor Yellow
$bnplBody = @{
    name = "BNPL Mua truoc tra sau"
    shortName = "BNPL"
    description = "Buy Now Pay Later"
    currencyCode = "VND"
    digitsAfterDecimal = 0
    inMultiplesOf = 1
    
    principal = 5000000
    minPrincipal = 500000
    maxPrincipal = 50000000
    
    interestRatePerPeriod = 1.5
    minInterestRatePerPeriod = 1.5
    maxInterestRatePerPeriod = 3.0
    interestRateFrequencyType = 2
    interestType = 0
    interestCalculationPeriodType = 0
    
    numberOfRepayments = 3
    minNumberOfRepayments = 1
    maxNumberOfRepayments = 24
    repaymentEvery = 1
    repaymentFrequencyType = 2
    
    amortizationType = 1
    transactionProcessingStrategyCode = "mifos-standard-strategy"
    
    multiDisburseLoan = $true
    maxTrancheCount = 1000
    outstandingLoanBalance = 50000000
    
    isInterestRecalculationEnabled = $true
    interestRecalculationCompoundingMethod = 0
    rescheduleStrategyMethod = 3
    recalculationRestFrequencyType = 1
    recalculationRestFrequencyInterval = 1
    preClosureInterestCalculationStrategy = 1
    
    graceOnArrearsAgeing = 0
    overdueDaysForNPA = 90
    daysInYearType = 365
    daysInMonthType = 30
    accountingRule = 1
    
    locale = "en"
    dateFormat = "dd MMMM yyyy"
} | ConvertTo-Json -Depth 10

try {
    $result = Invoke-RestMethod -Uri "$FineractUrl/loanproducts" -Method POST -Headers $headers -Body $bnplBody
    Write-Host "   BNPL created (ID: $($result.resourceId))" -ForegroundColor Green
} catch {
    Write-Host "   BNPL exists" -ForegroundColor Yellow
}

# ============================================================
# LOAN PRODUCT 2: P2P Lending VN
# ============================================================
Write-Host "   Creating P2P Lending VN product..." -ForegroundColor Yellow
$p2pvBody = @{
    name = "P2P Lending - VN Standard"
    shortName = "P2PV"
    description = "10M/18 months fixed"
    currencyCode = "VND"
    digitsAfterDecimal = 0
    inMultiplesOf = 1
    
    principal = 10000000
    minPrincipal = 10000000
    maxPrincipal = 10000000
    
    interestRatePerPeriod = 18.0
    minInterestRatePerPeriod = 18.0
    maxInterestRatePerPeriod = 18.0
    interestRateFrequencyType = 3
    interestType = 0
    interestCalculationPeriodType = 1
    
    numberOfRepayments = 18
    minNumberOfRepayments = 18
    maxNumberOfRepayments = 18
    repaymentEvery = 1
    repaymentFrequencyType = 2
    
    amortizationType = 1
    transactionProcessingStrategyCode = "mifos-standard-strategy"
    
    multiDisburseLoan = $false
    isInterestRecalculationEnabled = $false
    
    graceOnArrearsAgeing = 0
    overdueDaysForNPA = 30
    daysInYearType = 365
    daysInMonthType = 30
    accountingRule = 1
    
    locale = "en"
    dateFormat = "dd MMMM yyyy"
} | ConvertTo-Json -Depth 10

try {
    $result = Invoke-RestMethod -Uri "$FineractUrl/loanproducts" -Method POST -Headers $headers -Body $p2pvBody
    Write-Host "   P2PV created (ID: $($result.resourceId))" -ForegroundColor Green
} catch {
    Write-Host "   P2PV exists" -ForegroundColor Yellow
}

# ============================================================
# SAVINGS PRODUCT 1: Vi Tra Sau (voi Overdraft)
# ============================================================
Write-Host "   Creating Credit Wallet (overdraft)..." -ForegroundColor Yellow
$creditWalletBody = @{
    name = "Vi Tra Sau"
    shortName = "CW01"
    description = "Credit wallet with 10M overdraft"
    currencyCode = "VND"
    digitsAfterDecimal = 0
    inMultiplesOf = 1
    
    nominalAnnualInterestRate = 0.0
    interestCompoundingPeriodType = 1
    interestPostingPeriodType = 1
    interestCalculationType = 1
    interestCalculationDaysInYearType = 365
    
    allowOverdraft = $true
    overdraftLimit = 10000000
    nominalAnnualInterestRateOverdraft = 36.0
    minOverdraftForInterestCalculation = 0
    
    withdrawalFeeForTransfers = $false
    enforceMinRequiredBalance = $false
    accountingRule = 1
    
    locale = "en"
} | ConvertTo-Json -Depth 10

try {
    $result = Invoke-RestMethod -Uri "$FineractUrl/savingsproducts" -Method POST -Headers $headers -Body $creditWalletBody
    Write-Host "   Credit Wallet created (ID: $($result.resourceId))" -ForegroundColor Green
} catch {
    Write-Host "   Credit Wallet exists" -ForegroundColor Yellow
}

# ============================================================
# SAVINGS PRODUCT 2: Vi Dien Tu (khong Overdraft)
# ============================================================
Write-Host "   Creating E-Wallet (no overdraft)..." -ForegroundColor Yellow
$ewalletBody = @{
    name = "Vi Dien Tu"
    shortName = "EWALLET"
    description = "Standard e-wallet"
    currencyCode = "VND"
    digitsAfterDecimal = 0
    inMultiplesOf = 1
    
    nominalAnnualInterestRate = 0.0
    interestCompoundingPeriodType = 1
    interestPostingPeriodType = 4
    interestCalculationType = 1
    interestCalculationDaysInYearType = 365
    
    allowOverdraft = $false
    withdrawalFeeForTransfers = $false
    enforceMinRequiredBalance = $false
    accountingRule = 1
    
    locale = "en"
} | ConvertTo-Json -Depth 10

try {
    $result = Invoke-RestMethod -Uri "$FineractUrl/savingsproducts" -Method POST -Headers $headers -Body $ewalletBody
    Write-Host "   E-Wallet created (ID: $($result.resourceId))" -ForegroundColor Green
} catch {
    Write-Host "   E-Wallet exists" -ForegroundColor Yellow
}

# ============================================================
# STEP 3: FINERACT CLIENTS
# ============================================================
Write-Host ""
Write-Host "=== STEP 3: FINERACT CLIENTS ===" -ForegroundColor Magenta

$offices = Invoke-RestMethod -Uri "$FineractUrl/offices" -Headers $headers
$officeId = $offices[0].id

$clients = @(
    @{ externalId = "MERCHANT_1"; fullname = "Cua hang Dien tu"; legalForm = 2 }
    @{ externalId = "MERCHANT_2"; fullname = "Cua hang Thoi trang"; legalForm = 2 }
    @{ externalId = "BORROWER_1"; firstname = "Nguyen Van"; lastname = "A"; legalForm = 1 }
    @{ externalId = "INVESTOR_1"; firstname = "Tran Thi"; lastname = "B"; legalForm = 1 }
)

foreach ($client in $clients) {
    Write-Host "   Creating client $($client.externalId)..." -ForegroundColor Yellow
    
    $clientBody = @{
        officeId = $officeId
        legalFormId = $client.legalForm
        externalId = $client.externalId
        active = $true
        activationDate = $today
        locale = "en"
        dateFormat = "dd MMMM yyyy"
    }
    
    if ($client.legalForm -eq 1) {
        $clientBody.firstname = $client.firstname
        $clientBody.lastname = $client.lastname
    } else {
        $clientBody.fullname = $client.fullname
    }
    
    $clientBodyJson = $clientBody | ConvertTo-Json
    
    try {
        $result = Invoke-RestMethod -Uri "$FineractUrl/clients" -Method POST -Headers $headers -Body $clientBodyJson
        Write-Host "   $($client.externalId) created (ID: $($result.resourceId))" -ForegroundColor Green
    } catch {
        Write-Host "   $($client.externalId) exists" -ForegroundColor Yellow
    }
}

# ============================================================
# DONE
# ============================================================
Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  SETUP COMPLETE!" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host ""
Write-Host "  Products created:" -ForegroundColor Cyan
Write-Host "    - BNPL loan (multi-disbursement)" -ForegroundColor White
Write-Host "    - P2PV loan (fixed 10M/18m)" -ForegroundColor White
Write-Host "    - Credit Wallet (overdraft 10M)" -ForegroundColor White
Write-Host "    - E-Wallet (standard)" -ForegroundColor White
Write-Host ""
Write-Host "  Users created:" -ForegroundColor Cyan
Write-Host "    - mifos (admin)" -ForegroundColor White
Write-Host "    - merchant1, merchant2" -ForegroundColor White
Write-Host "    - borrower1" -ForegroundColor White
Write-Host "    - investor1" -ForegroundColor White
Write-Host ""
Write-Host "  Login info:" -ForegroundColor Cyan
Write-Host "    URL: http://localhost:4200" -ForegroundColor White
Write-Host "    All passwords: password" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor Green
Write-Host ""

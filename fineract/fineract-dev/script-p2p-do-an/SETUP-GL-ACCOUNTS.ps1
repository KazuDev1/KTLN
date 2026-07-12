# ============================================================
# SETUP GL ACCOUNTS (CHART OF ACCOUNTS) FOR P2P/BNPL
# ============================================================
# Script tao he thong tai khoan ke toan theo chuan Viet Nam
# Tham chieu: Thong tu 200/2014/TT-BTC
# ============================================================

param(
    [string]$KeycloakUrl = "http://localhost:9000",
    [string]$FineractUrl = "http://localhost:8080/fineract-provider/api/v1",
    [string]$Username = "mifos",
    [string]$Password = "password",
    [string]$ClientId = "community-app",
    [string]$ClientSecret = "real-client-secret-123"
)

$ErrorActionPreference = "Continue"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  SETUP GL ACCOUNTS - CHART OF ACCOUNTS VIETNAM" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# ============================================================
# HELPER FUNCTIONS
# ============================================================
function Get-FineractToken {
    $tokenUrl = "$KeycloakUrl/realms/fineract/protocol/openid-connect/token"
    $tokenBody = "username=$Username&password=$Password&client_id=$ClientId&grant_type=password&client_secret=$ClientSecret"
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

function Create-GLAccount {
    param(
        [string]$GlCode,
        [string]$Name,
        [string]$Type,        # ASSET, LIABILITY, EQUITY, INCOME, EXPENSE
        [string]$Usage,       # DETAIL, HEADER
        [string]$Description,
        [string]$ParentId = $null,
        [hashtable]$Headers
    )
    
    # Map type to Fineract enum
    $typeMap = @{
        "ASSET" = 1
        "LIABILITY" = 2
        "EQUITY" = 3
        "INCOME" = 4
        "EXPENSE" = 5
    }
    
    $usageMap = @{
        "DETAIL" = 1
        "HEADER" = 2
    }
    
    $body = @{
        name = $Name
        glCode = $GlCode
        disabled = $false
        manualEntriesAllowed = $true
        type = $typeMap[$Type]
        usage = $usageMap[$Usage]
        description = $Description
    }
    
    if ($ParentId) {
        $body["parentId"] = [int]$ParentId
    }
    
    try {
        $result = Invoke-RestMethod -Uri "$FineractUrl/glaccounts" -Method POST -Headers $Headers -Body ($body | ConvertTo-Json)
        return $result.resourceId
    } catch {
        $errorMsg = $_.Exception.Message
        if ($errorMsg -match "duplicate" -or $errorMsg -match "already") {
            # Get existing account
            $accounts = Invoke-RestMethod -Uri "$FineractUrl/glaccounts" -Headers $Headers
            $existing = $accounts | Where-Object { $_.glCode -eq $GlCode }
            if ($existing) { return $existing.id }
        }
        return $null
    }
}

# ============================================================
# GET TOKEN
# ============================================================
Write-Host "`n[AUTH] Getting Fineract token..." -ForegroundColor Yellow
try {
    $token = Get-FineractToken
    $headers = Get-FineractHeaders -Token $token
    Write-Host "[AUTH] Token OK" -ForegroundColor Green
} catch {
    Write-Host "[AUTH] Error: $_" -ForegroundColor Red
    exit 1
}

# ============================================================
# DEFINE GL ACCOUNTS
# ============================================================

# GL Account structure: GlCode, Name, Type, Usage, Description
$glAccounts = @(
    # ============================================================
    # ASSETS (1xxx)
    # ============================================================
    
    # Header accounts
    @{ GlCode = "1000"; Name = "TAI SAN"; Type = "ASSET"; Usage = "HEADER"; Description = "Tong tai san" }
    @{ GlCode = "1100"; Name = "Tien va tuong duong tien"; Type = "ASSET"; Usage = "HEADER"; Description = "Tien mat va tien gui" }
    @{ GlCode = "1300"; Name = "Cac khoan cho vay"; Type = "ASSET"; Usage = "HEADER"; Description = "Du no goc va lai phai thu" }
    @{ GlCode = "1390"; Name = "Du phong rui ro tin dung"; Type = "ASSET"; Usage = "HEADER"; Description = "Du phong theo Thong tu 11/2021" }
    
    # Detail accounts - Tien va tuong duong tien
    @{ GlCode = "1111"; Name = "Tien mat VND"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tien mat tai quy cong ty" }
    @{ GlCode = "1121"; Name = "Tien gui Ngan hang VND"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tai khoan thanh toan tai NH" }
    @{ GlCode = "1122"; Name = "Tien gui Ngan hang ngoai te"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tai khoan ngoai te USD" }
    @{ GlCode = "1131"; Name = "Tien Escrow cho giai ngan"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tien tu Investor cho match" }
    @{ GlCode = "1132"; Name = "Tien Escrow cho phan phoi"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tien repayment cho chia" }
    
    # Transfer/Suspense Accounts
    @{ GlCode = "1499"; Name = "Suspense Asset"; Type = "ASSET"; Usage = "DETAIL"; Description = "Transfer in suspense account cho loan" }
    
    # Detail accounts - Cac khoan cho vay (Portfolio)
    @{ GlCode = "1311"; Name = "Du no goc - P2P Lending"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tong tien goc User dang no P2P" }
    @{ GlCode = "1312"; Name = "Du no goc - BNPL"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tong tien goc BNPL dang no" }
    @{ GlCode = "1313"; Name = "Du no goc - Vay tieu dung"; Type = "ASSET"; Usage = "DETAIL"; Description = "Khoan vay tieu dung lon" }
    
    # Detail accounts - Lai phai thu (Interest Receivable)
    @{ GlCode = "1321"; Name = "Lai phai thu - P2P"; Type = "ASSET"; Usage = "DETAIL"; Description = "Lai da tinh chua thu Accrual" }
    @{ GlCode = "1322"; Name = "Lai phai thu - BNPL"; Type = "ASSET"; Usage = "DETAIL"; Description = "Lai BNPL chua thu" }
    @{ GlCode = "1323"; Name = "Lai phai thu - Vay tieu dung"; Type = "ASSET"; Usage = "DETAIL"; Description = "Lai Vay tieu dung chua thu" }
    
    # Detail accounts - Phi phai thu (Fees Receivable)
    @{ GlCode = "1331"; Name = "Phi phai thu"; Type = "ASSET"; Usage = "DETAIL"; Description = "Phi dich vu chua thu - Chung" }
    @{ GlCode = "1333"; Name = "Phi phai thu - BNPL"; Type = "ASSET"; Usage = "DETAIL"; Description = "Phi BNPL chua thu" }
    @{ GlCode = "1334"; Name = "Phi phai thu - Vay tieu dung"; Type = "ASSET"; Usage = "DETAIL"; Description = "Phi Vay tieu dung chua thu" }
    
    # Detail accounts - Phi phat phai thu (Penalties Receivable)
    @{ GlCode = "1332"; Name = "Phi phat phai thu"; Type = "ASSET"; Usage = "DETAIL"; Description = "Tien phat cham tra - Chung" }
    @{ GlCode = "1335"; Name = "Phi phat phai thu - BNPL"; Type = "ASSET"; Usage = "DETAIL"; Description = "Phi phat BNPL cham tra" }
    @{ GlCode = "1336"; Name = "Phi phat phai thu - Vay tieu dung"; Type = "ASSET"; Usage = "DETAIL"; Description = "Phi phat Vay tieu dung cham tra" }
    
    # Detail accounts - Du phong rui ro
    @{ GlCode = "1391"; Name = "Du phong no Nhom 1"; Type = "ASSET"; Usage = "DETAIL"; Description = "Du tieu chuan - 0%" }
    @{ GlCode = "1392"; Name = "Du phong no Nhom 2"; Type = "ASSET"; Usage = "DETAIL"; Description = "Can chu y - 5% (10-30 ngay)" }
    @{ GlCode = "1393"; Name = "Du phong no Nhom 3"; Type = "ASSET"; Usage = "DETAIL"; Description = "Duoi tieu chuan - 20% (31-90 ngay)" }
    @{ GlCode = "1394"; Name = "Du phong no Nhom 4"; Type = "ASSET"; Usage = "DETAIL"; Description = "Nghi ngo - 50% (91-180 ngay)" }
    @{ GlCode = "1395"; Name = "Du phong no Nhom 5"; Type = "ASSET"; Usage = "DETAIL"; Description = "Co kha nang mat von - 100% (>180 ngay)" }
    
    # ============================================================
    # LIABILITIES (2xxx)
    # ============================================================
    
    # Header accounts
    @{ GlCode = "2000"; Name = "NO PHAI TRA"; Type = "LIABILITY"; Usage = "HEADER"; Description = "Tong no phai tra" }
    @{ GlCode = "2100"; Name = "Nghia vu voi Nha dau tu"; Type = "LIABILITY"; Usage = "HEADER"; Description = "Tien cua Investor" }
    @{ GlCode = "2200"; Name = "Nghia vu voi Merchant"; Type = "LIABILITY"; Usage = "HEADER"; Description = "Tien phai tra Merchant BNPL" }
    @{ GlCode = "2300"; Name = "Tai khoan trung gian"; Type = "LIABILITY"; Usage = "HEADER"; Description = "Cac khoan tam giu" }
    @{ GlCode = "2400"; Name = "Thue phai nop"; Type = "LIABILITY"; Usage = "HEADER"; Description = "Cac loai thue" }
    
    # Detail accounts - Nghia vu voi Nha dau tu
    @{ GlCode = "2111"; Name = "Vi Nha dau tu - Tien gui"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "So du vi Investor chua dau tu" }
    @{ GlCode = "2112"; Name = "Vi Nha dau tu - Tien lai"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Lai cho rut cua Investor" }
    @{ GlCode = "2113"; Name = "Vi Nha dau tu - Tien goc hoan"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Goc da thu cho Investor rut" }
    @{ GlCode = "2121"; Name = "Lai phai tra Nha dau tu"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Lai da tinh chua chi tra" }
    
    # Detail accounts - Nghia vu voi Merchant
    @{ GlCode = "2211"; Name = "Phai tra Merchant - Cho thanh toan"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Tien hang BNPL cho T+1 T+3" }
    @{ GlCode = "2212"; Name = "Phai tra Merchant - Da doi soat"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Da xac nhan cho chuyen" }
    @{ GlCode = "2221"; Name = "Hoa hong Merchant phai tra"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "% chiet khau tu Merchant" }
    
    # Detail accounts - Tai khoan trung gian
    @{ GlCode = "2311"; Name = "Tien thua khach hang"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "User tra du cho hoan" }
    @{ GlCode = "2312"; Name = "Tien tam giu"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Cho xac minh nguon" }
    
    # Detail accounts - Thue
    @{ GlCode = "2411"; Name = "Thue GTGT phai nop"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "VAT 10% tren phi dich vu" }
    @{ GlCode = "2412"; Name = "Thue TNDN phai nop"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Thue thu nhap DN 20%" }
    @{ GlCode = "2421"; Name = "Phai tra nguoi lao dong"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Luong thuong nhan vien" }
    @{ GlCode = "2431"; Name = "Phai tra khac"; Type = "LIABILITY"; Usage = "DETAIL"; Description = "Cac khoan khac" }
    
    # ============================================================
    # EQUITY (3xxx)
    # ============================================================
    
    @{ GlCode = "3000"; Name = "VON CHU SO HUU"; Type = "EQUITY"; Usage = "HEADER"; Description = "Tong von chu so huu" }
    @{ GlCode = "3111"; Name = "Von gop cua chu so huu"; Type = "EQUITY"; Usage = "DETAIL"; Description = "Von dieu le dang ky" }
    @{ GlCode = "3112"; Name = "Thang du von co phan"; Type = "EQUITY"; Usage = "DETAIL"; Description = "Phan vuot menh gia" }
    @{ GlCode = "3211"; Name = "Quy du phong tai chinh"; Type = "EQUITY"; Usage = "DETAIL"; Description = "Trich 5% loi nhuan sau thue" }
    @{ GlCode = "3212"; Name = "Quy dau tu phat trien"; Type = "EQUITY"; Usage = "DETAIL"; Description = "Trich tu loi nhuan" }
    @{ GlCode = "3311"; Name = "Loi nhuan chua phan phoi"; Type = "EQUITY"; Usage = "DETAIL"; Description = "Loi nhuan tich luy" }
    @{ GlCode = "3312"; Name = "Loi nhuan nam nay"; Type = "EQUITY"; Usage = "DETAIL"; Description = "Ket qua kinh doanh hien tai" }
    
    # ============================================================
    # INCOME (4xxx)
    # ============================================================
    
    @{ GlCode = "4000"; Name = "DOANH THU"; Type = "INCOME"; Usage = "HEADER"; Description = "Tong doanh thu" }
    @{ GlCode = "4100"; Name = "Doanh thu lai cho vay"; Type = "INCOME"; Usage = "HEADER"; Description = "Thu lai tu khoan vay" }
    @{ GlCode = "4200"; Name = "Doanh thu phi dich vu"; Type = "INCOME"; Usage = "HEADER"; Description = "Thu phi tu dich vu" }
    @{ GlCode = "4300"; Name = "Doanh thu phat"; Type = "INCOME"; Usage = "HEADER"; Description = "Thu phat cham tra" }
    @{ GlCode = "4400"; Name = "Doanh thu khac"; Type = "INCOME"; Usage = "HEADER"; Description = "Thu nhap khac" }
    
    # Detail accounts - Doanh thu lai
    @{ GlCode = "4111"; Name = "Thu lai cho vay P2P"; Type = "INCOME"; Usage = "DETAIL"; Description = "Lai tu khoan vay P2P - Mien VAT" }
    @{ GlCode = "4112"; Name = "Thu lai cho vay BNPL"; Type = "INCOME"; Usage = "DETAIL"; Description = "Lai tu BNPL neu co - Mien VAT" }
    @{ GlCode = "4113"; Name = "Thu lai qua han"; Type = "INCOME"; Usage = "DETAIL"; Description = "Lai phat cham tra - Mien VAT" }
    @{ GlCode = "4114"; Name = "Thu lai cho vay Vay tieu dung"; Type = "INCOME"; Usage = "DETAIL"; Description = "Lai tu Vay tieu dung - Mien VAT" }
    
    # Detail accounts - Doanh thu phi
    @{ GlCode = "4211"; Name = "Phi ho so vay"; Type = "INCOME"; Usage = "DETAIL"; Description = "Phi xu ly ho so - VAT 10%" }
    @{ GlCode = "4212"; Name = "Phi quan ly khoan vay"; Type = "INCOME"; Usage = "DETAIL"; Description = "Phi hang thang - VAT 10%" }
    @{ GlCode = "4213"; Name = "Phi giai ngan"; Type = "INCOME"; Usage = "DETAIL"; Description = "Phi chuyen tien - VAT 10%" }
    @{ GlCode = "4214"; Name = "Phi ho so BNPL"; Type = "INCOME"; Usage = "DETAIL"; Description = "Phi xu ly ho so BNPL - VAT 10%" }
    @{ GlCode = "4215"; Name = "Phi ho so Vay tieu dung"; Type = "INCOME"; Usage = "DETAIL"; Description = "Phi xu ly ho so VTD - VAT 10%" }
    @{ GlCode = "4221"; Name = "Phi nen tang tu Investor"; Type = "INCOME"; Usage = "DETAIL"; Description = "% phi tren lai Investor - VAT 10%" }
    @{ GlCode = "4222"; Name = "Phi nen tang tu Borrower"; Type = "INCOME"; Usage = "DETAIL"; Description = "% phi tren khoan vay - VAT 10%" }
    @{ GlCode = "4231"; Name = "Hoa hong tu Merchant"; Type = "INCOME"; Usage = "DETAIL"; Description = "% chiet khau BNPL - VAT 10%" }
    
    # Detail accounts - Doanh thu phat
    @{ GlCode = "4311"; Name = "Thu phat cham tra"; Type = "INCOME"; Usage = "DETAIL"; Description = "Tien phat theo quy dinh - Chung" }
    @{ GlCode = "4312"; Name = "Thu phat tat toan som"; Type = "INCOME"; Usage = "DETAIL"; Description = "Phat tra truoc han neu co" }
    @{ GlCode = "4313"; Name = "Thu phat BNPL"; Type = "INCOME"; Usage = "DETAIL"; Description = "Tien phat BNPL cham tra" }
    @{ GlCode = "4314"; Name = "Thu phat Vay tieu dung"; Type = "INCOME"; Usage = "DETAIL"; Description = "Tien phat VTD cham tra" }
    
    # Detail accounts - Doanh thu khac
    @{ GlCode = "4411"; Name = "Thu lai tien gui ngan hang"; Type = "INCOME"; Usage = "DETAIL"; Description = "Lai tu tai khoan thanh toan" }
    @{ GlCode = "4412"; Name = "Thu hoi no da xoa so"; Type = "INCOME"; Usage = "DETAIL"; Description = "Thu lai no xau da write-off (Recovery)" }
    @{ GlCode = "4421"; Name = "Thu nhap khac"; Type = "INCOME"; Usage = "DETAIL"; Description = "Cac khoan thu khac" }
    
    # Detail accounts - ChargeOff Income (khi xoa no nhung van thu duoc)
    @{ GlCode = "4431"; Name = "Thu lai tu xoa no"; Type = "INCOME"; Usage = "DETAIL"; Description = "Income from ChargeOff Interest" }
    @{ GlCode = "4432"; Name = "Thu phi tu xoa no"; Type = "INCOME"; Usage = "DETAIL"; Description = "Income from ChargeOff Fees" }
    @{ GlCode = "4433"; Name = "Thu phat tu xoa no"; Type = "INCOME"; Usage = "DETAIL"; Description = "Income from ChargeOff Penalty" }
    
    # Detail accounts - Goodwill Credit Income (thien chi giam no)
    @{ GlCode = "4441"; Name = "Thu lai thien chi"; Type = "INCOME"; Usage = "DETAIL"; Description = "Income from Goodwill Credit Interest" }
    @{ GlCode = "4442"; Name = "Thu phi thien chi"; Type = "INCOME"; Usage = "DETAIL"; Description = "Income from Goodwill Credit Fees" }
    @{ GlCode = "4443"; Name = "Thu phat thien chi"; Type = "INCOME"; Usage = "DETAIL"; Description = "Income from Goodwill Credit Penalty" }
    
    # ============================================================
    # EXPENSES (5xxx)
    # ============================================================
    
    @{ GlCode = "5000"; Name = "CHI PHI"; Type = "EXPENSE"; Usage = "HEADER"; Description = "Tong chi phi" }
    @{ GlCode = "5100"; Name = "Chi phi hoat dong tin dung"; Type = "EXPENSE"; Usage = "HEADER"; Description = "Chi phi lien quan tin dung" }
    @{ GlCode = "5200"; Name = "Chi phi hoat dong"; Type = "EXPENSE"; Usage = "HEADER"; Description = "Chi phi van hanh" }
    
    # Detail accounts - Chi phi tin dung
    @{ GlCode = "5111"; Name = "Chi phi lai tra Nha dau tu"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Lai phai tra Investor" }
    @{ GlCode = "5121"; Name = "Chi phi trich lap du phong"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Du phong rui ro tin dung" }
    @{ GlCode = "5131"; Name = "Xoa no khong thu hoi duoc"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Write-off no xau - Losses Written Off" }
    @{ GlCode = "5132"; Name = "Chi phi xoa no gian lan"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Charge-off Fraud Expense" }
    @{ GlCode = "5133"; Name = "Chi phi xoa no"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "ChargeOff Expense - Xoa no thong thuong" }
    @{ GlCode = "5311"; Name = "Chi phi tin dung thien chi"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Goodwill/Expenses from Goodwill Credit" }
    
    # Detail accounts - Chi phi hoat dong
    @{ GlCode = "5211"; Name = "Chi phi nhan su"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Luong BHXH thuong" }
    @{ GlCode = "5212"; Name = "Chi phi thue van phong"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Tien thue dien nuoc" }
    @{ GlCode = "5213"; Name = "Chi phi khau hao TSCD"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Khau hao thiet bi phan mem" }
    @{ GlCode = "5221"; Name = "Chi phi Marketing"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Quang cao khuyen mai" }
    @{ GlCode = "5222"; Name = "Chi phi phat trien san pham"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "R&D phat trien ung dung" }
    @{ GlCode = "5231"; Name = "Chi phi cong thanh toan"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Phi VNPAY MoMo ZaloPay" }
    @{ GlCode = "5232"; Name = "Chi phi SMS OTP"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Phi tin nhan xac thuc" }
    @{ GlCode = "5233"; Name = "Chi phi eKYC"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Phi xac minh danh tinh" }
    @{ GlCode = "5241"; Name = "Chi phi phap ly"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Luat su thu hoi no" }
    @{ GlCode = "5242"; Name = "Chi phi kiem toan"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Kiem toan doc lap" }
    @{ GlCode = "5251"; Name = "Chi phi tai chinh khac"; Type = "EXPENSE"; Usage = "DETAIL"; Description = "Phi ngan hang chuyen tien" }
)

# ============================================================
# CREATE GL ACCOUNTS
# ============================================================
Write-Host "`n=== CREATING GL ACCOUNTS ===" -ForegroundColor Magenta

$createdAccounts = @{}
$totalCreated = 0
$totalExisting = 0

# Sort by GlCode to ensure headers are created before details
$sortedAccounts = $glAccounts | Sort-Object { $_.GlCode }

foreach ($gl in $sortedAccounts) {
    Write-Host "   [$($gl.GlCode)] $($gl.Name)..." -ForegroundColor Yellow -NoNewline
    
    $accountId = Create-GLAccount `
        -GlCode $gl.GlCode `
        -Name $gl.Name `
        -Type $gl.Type `
        -Usage $gl.Usage `
        -Description $gl.Description `
        -Headers $headers
    
    if ($accountId) {
        $createdAccounts[$gl.GlCode] = $accountId
        
        # Check if newly created or existing
        $accounts = Invoke-RestMethod -Uri "$FineractUrl/glaccounts" -Headers $headers
        $existing = $accounts | Where-Object { $_.glCode -eq $gl.GlCode }
        
        if ($existing) {
            Write-Host " OK (ID: $accountId)" -ForegroundColor Green
            $totalCreated++
        }
    } else {
        Write-Host " EXISTS" -ForegroundColor Yellow
        $totalExisting++
    }
}

# ============================================================
# SUMMARY
# ============================================================
Write-Host "`n=== SUMMARY ===" -ForegroundColor Magenta

# Get all accounts and categorize
$allAccounts = Invoke-RestMethod -Uri "$FineractUrl/glaccounts" -Headers $headers

$assets = $allAccounts | Where-Object { $_.type.value -eq "ASSET" }
$liabilities = $allAccounts | Where-Object { $_.type.value -eq "LIABILITY" }
$equity = $allAccounts | Where-Object { $_.type.value -eq "EQUITY" }
$income = $allAccounts | Where-Object { $_.type.value -eq "INCOME" }
$expense = $allAccounts | Where-Object { $_.type.value -eq "EXPENSE" }

Write-Host "`n   GL ACCOUNTS BY TYPE:" -ForegroundColor Cyan
Write-Host "   - ASSETS (1xxx):      $($assets.Count) accounts" -ForegroundColor White
Write-Host "   - LIABILITIES (2xxx): $($liabilities.Count) accounts" -ForegroundColor White
Write-Host "   - EQUITY (3xxx):      $($equity.Count) accounts" -ForegroundColor White
Write-Host "   - INCOME (4xxx):      $($income.Count) accounts" -ForegroundColor White
Write-Host "   - EXPENSES (5xxx):    $($expense.Count) accounts" -ForegroundColor White
Write-Host "   ---------------------------------" -ForegroundColor Gray
Write-Host "   TOTAL:                $($allAccounts.Count) accounts" -ForegroundColor Cyan

# Generate mapping file for reference
$mappingContent = @"
# ============================================================
# GL ACCOUNTS MAPPING - Generated $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
# Tuan thu Thong tu 200/2014/TT-BTC
# ============================================================

# ============================================================
# LOAN PRODUCT: P2P LENDING
# ============================================================
# Assets/Liabilities
P2P_FUND_SOURCE=1121                          # Tien gui Ngan hang VND
P2P_LOAN_PORTFOLIO=1311                       # Du no goc - P2P Lending
P2P_TRANSFER_SUSPENSE=1499                    # Suspense Asset
P2P_INTEREST_RECEIVABLE=1321                  # Lai phai thu - P2P
P2P_FEES_RECEIVABLE=1331                      # Phi phai thu
P2P_PENALTIES_RECEIVABLE=1332                 # Phi phat phai thu

# Income
P2P_INTEREST_INCOME=4111                      # Thu lai cho vay P2P
P2P_FEE_INCOME=4211                           # Phi ho so vay
P2P_PENALTY_INCOME=4311                       # Thu phat cham tra
P2P_RECOVERY_INCOME=4412                      # Thu hoi no da xoa so

# ChargeOff Income
P2P_CHARGEOFF_INTEREST_INCOME=4431            # Thu lai tu xoa no
P2P_CHARGEOFF_FEE_INCOME=4432                 # Thu phi tu xoa no
P2P_CHARGEOFF_PENALTY_INCOME=4433             # Thu phat tu xoa no

# Goodwill Credit Income
P2P_GOODWILL_INTEREST_INCOME=4441             # Thu lai thien chi
P2P_GOODWILL_FEE_INCOME=4442                  # Thu phi thien chi
P2P_GOODWILL_PENALTY_INCOME=4443              # Thu phat thien chi

# Expenses
P2P_LOSSES_WRITTEN_OFF=5131                   # Xoa no khong thu hoi duoc
P2P_CHARGEOFF_EXPENSE=5133                    # Chi phi xoa no
P2P_CHARGEOFF_FRAUD_EXPENSE=5132              # Chi phi xoa no gian lan
P2P_GOODWILL_EXPENSE=5311                     # Chi phi tin dung thien chi

# Liabilities
P2P_OVERPAYMENT_LIABILITY=2311                # Tien thua khach hang

# ============================================================
# LOAN PRODUCT: BNPL (Buy Now Pay Later)
# ============================================================
# Assets/Liabilities
BNPL_FUND_SOURCE=1131                         # Tien Escrow cho giai ngan
BNPL_LOAN_PORTFOLIO=1312                      # Du no goc - BNPL
BNPL_TRANSFER_SUSPENSE=1499                   # Suspense Asset
BNPL_INTEREST_RECEIVABLE=1322                 # Lai phai thu - BNPL
BNPL_FEES_RECEIVABLE=1333                     # Phi phai thu - BNPL
BNPL_PENALTIES_RECEIVABLE=1335                # Phi phat phai thu - BNPL

# Income
BNPL_INTEREST_INCOME=4112                     # Thu lai cho vay BNPL
BNPL_FEE_INCOME=4214                          # Phi ho so BNPL
BNPL_PENALTY_INCOME=4313                      # Thu phat BNPL
BNPL_RECOVERY_INCOME=4412                     # Thu hoi no da xoa so
BNPL_MERCHANT_FEE_INCOME=4231                 # Hoa hong tu Merchant

# ChargeOff Income
BNPL_CHARGEOFF_INTEREST_INCOME=4431           # Thu lai tu xoa no
BNPL_CHARGEOFF_FEE_INCOME=4432                # Thu phi tu xoa no
BNPL_CHARGEOFF_PENALTY_INCOME=4433            # Thu phat tu xoa no

# Goodwill Credit Income
BNPL_GOODWILL_INTEREST_INCOME=4441            # Thu lai thien chi
BNPL_GOODWILL_FEE_INCOME=4442                 # Thu phi thien chi
BNPL_GOODWILL_PENALTY_INCOME=4443             # Thu phat thien chi

# Expenses
BNPL_LOSSES_WRITTEN_OFF=5131                  # Xoa no khong thu hoi duoc
BNPL_CHARGEOFF_EXPENSE=5133                   # Chi phi xoa no
BNPL_CHARGEOFF_FRAUD_EXPENSE=5132             # Chi phi xoa no gian lan
BNPL_GOODWILL_EXPENSE=5311                    # Chi phi tin dung thien chi

# Liabilities
BNPL_OVERPAYMENT_LIABILITY=2311               # Tien thua khach hang

# ============================================================
# LOAN PRODUCT: VAY TIEU DUNG (Consumer Loan)
# ============================================================
# Assets/Liabilities
VTD_FUND_SOURCE=1121                          # Tien gui Ngan hang VND
VTD_LOAN_PORTFOLIO=1313                       # Du no goc - Vay tieu dung
VTD_TRANSFER_SUSPENSE=1499                    # Suspense Asset
VTD_INTEREST_RECEIVABLE=1323                  # Lai phai thu - Vay tieu dung
VTD_FEES_RECEIVABLE=1334                      # Phi phai thu - Vay tieu dung
VTD_PENALTIES_RECEIVABLE=1336                 # Phi phat phai thu - Vay tieu dung

# Income
VTD_INTEREST_INCOME=4114                      # Thu lai cho vay Vay tieu dung
VTD_FEE_INCOME=4215                           # Phi ho so Vay tieu dung
VTD_PENALTY_INCOME=4314                       # Thu phat Vay tieu dung
VTD_RECOVERY_INCOME=4412                      # Thu hoi no da xoa so

# ChargeOff Income
VTD_CHARGEOFF_INTEREST_INCOME=4431            # Thu lai tu xoa no
VTD_CHARGEOFF_FEE_INCOME=4432                 # Thu phi tu xoa no
VTD_CHARGEOFF_PENALTY_INCOME=4433             # Thu phat tu xoa no

# Goodwill Credit Income
VTD_GOODWILL_INTEREST_INCOME=4441             # Thu lai thien chi
VTD_GOODWILL_FEE_INCOME=4442                  # Thu phi thien chi
VTD_GOODWILL_PENALTY_INCOME=4443              # Thu phat thien chi

# Expenses
VTD_LOSSES_WRITTEN_OFF=5131                   # Xoa no khong thu hoi duoc
VTD_CHARGEOFF_EXPENSE=5133                    # Chi phi xoa no
VTD_CHARGEOFF_FRAUD_EXPENSE=5132              # Chi phi xoa no gian lan
VTD_GOODWILL_EXPENSE=5311                     # Chi phi tin dung thien chi

# Liabilities
VTD_OVERPAYMENT_LIABILITY=2311                # Tien thua khach hang

# ============================================================
# SAVINGS PRODUCT: INVESTOR WALLET
# ============================================================
SAVINGS_CONTROL=2111                          # Vi Nha dau tu - Tien gui
SAVINGS_REFERENCE=1131                        # Tien Escrow cho giai ngan
INTEREST_PAYABLE=2121                         # Lai phai tra Nha dau tu
INTEREST_EXPENSE=5111                         # Chi phi lai tra Nha dau tu

# ============================================================
# PROVISION ACCOUNTS (Du phong rui ro)
# ============================================================
PROVISION_GROUP_1=1391                        # Du phong no Nhom 1 (0%)
PROVISION_GROUP_2=1392                        # Du phong no Nhom 2 (5%)
PROVISION_GROUP_3=1393                        # Du phong no Nhom 3 (20%)
PROVISION_GROUP_4=1394                        # Du phong no Nhom 4 (50%)
PROVISION_GROUP_5=1395                        # Du phong no Nhom 5 (100%)
PROVISION_EXPENSE=5121                        # Chi phi trich lap du phong
"@

$mappingFile = Join-Path $PSScriptRoot "generated-gl-mapping.env"
$mappingContent | Out-File -FilePath $mappingFile -Encoding ASCII

Write-Host "`n   Mapping file saved to: $mappingFile" -ForegroundColor Yellow

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "  GL ACCOUNTS SETUP COMPLETE!" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  Next steps:" -ForegroundColor Cyan
Write-Host "    1. Go to Fineract Admin Dashboard" -ForegroundColor White
Write-Host "    2. Navigate to: Accounting > Chart of Accounts" -ForegroundColor White
Write-Host "    3. Verify all accounts are created" -ForegroundColor White
Write-Host "    4. Update Loan/Savings Products with accounting rules" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor Green

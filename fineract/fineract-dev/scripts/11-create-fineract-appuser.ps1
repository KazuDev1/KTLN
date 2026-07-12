# Script 11: Tạo AppUser trong Fineract (self-service hoặc admin) - idempotent
# Cách chạy ví dụ:
# pwsh ./11-create-fineract-appuser.ps1 -Username user1 -Password ClientTest123@ -ClientId 1 -OfficeId 1 -RoleName "Self Service User"

param(
    [Parameter(Mandatory=$true)][string]$Username,
    [Parameter(Mandatory=$true)][string]$Password,
    [Parameter(Mandatory=$true)][int]$ClientId,
    [Parameter(Mandatory=$true)][int]$OfficeId,
    [string]$RoleName = "Self Service User",
    [string]$KeycloakUrl = "http://localhost:9000",
    [string]$FineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1",
    [string]$AdminUsername = "mifos",
    [string]$AdminPassword = "password",
    [string]$OauthClientId = "community-app",
    [string]$ClientSecret = ""
)

Write-Host "=== 11. CREATE FINERACT APPUSER ($Username) ===" -ForegroundColor Green

function Get-AccessToken {
    param([string]$username,[string]$password)
    $tokenUri = "$KeycloakUrl/realms/fineract/protocol/openid-connect/token"
    try {
        $body = "grant_type=password&client_id=$OauthClientId&username=$username&password=$password"
        return (Invoke-RestMethod -Uri $tokenUri -Method Post -ContentType "application/x-www-form-urlencoded" -Body $body -ErrorAction Stop).access_token
    } catch {
        if ([string]::IsNullOrEmpty($ClientSecret)) { throw }
        $body = "grant_type=password&client_id=$OauthClientId&client_secret=$ClientSecret&username=$username&password=$password"
        return (Invoke-RestMethod -Uri $tokenUri -Method Post -ContentType "application/x-www-form-urlencoded" -Body $body -ErrorAction Stop).access_token
    }
}

function Headers($token) {
    return @{
        "Authorization" = "Bearer $token"
        "Fineract-Platform-TenantId" = "default"
        "Accept" = "application/json"
        "Content-Type" = "application/json"
    }
}

function Get-RoleIdByName([hashtable]$headers,[string]$name){
    $roles = Invoke-RestMethod -Uri "$FineractBaseUrl/roles?limit=500" -Method Get -Headers $headers
    foreach($r in $roles){ if($r.name -eq $name){ return $r.id } }
    throw "Role '$name' không tồn tại"
}

function FindAppUserId([hashtable]$headers,[string]$username){
    try{
        $u = Invoke-RestMethod -Uri "$FineractBaseUrl/users?search=$username&limit=500" -Method Get -Headers $headers
        foreach($x in $u.pageItems){ if($x.username -eq $username){ return $x.id } }
        return $null
    }catch{ return $null }
}

Write-Host "1) Lấy admin token..." -ForegroundColor Yellow
$adminToken = Get-AccessToken -username $AdminUsername -password $AdminPassword
if(-not $adminToken){ Write-Host "❌ Không lấy được token admin" -ForegroundColor Red; exit 1 }
$headers = Headers $adminToken
Write-Host "✅ Admin token OK" -ForegroundColor Green

Write-Host "2) Lấy ROLE_ID '$RoleName'..." -ForegroundColor Yellow
$roleId = Get-RoleIdByName -headers $headers -name $RoleName
Write-Host "✅ ROLE_ID = $roleId" -ForegroundColor Green

Write-Host "3) Kiểm tra AppUser hiện có..." -ForegroundColor Yellow
$appUserId = FindAppUserId -headers $headers -username $Username
if($appUserId){ Write-Host "ℹ️ Đã tồn tại AppUser id=$appUserId → cập nhật" -ForegroundColor Yellow }

$payloadCreate = @{
    username = $Username
    password = $Password
    repeatPassword = $Password
    officeId = $OfficeId
    roles = @(@{ id = $roleId })
    isSelfServiceUser = ($RoleName -eq "Self Service User")
    clients = @($ClientId)
} | ConvertTo-Json

if(-not $appUserId){
    try{
        $resp = Invoke-RestMethod -Uri "$FineractBaseUrl/users" -Method Post -Headers $headers -Body $payloadCreate -ErrorAction Stop
        Write-Host "✅ Tạo AppUser thành công: resourceId=$($resp.resourceId)" -ForegroundColor Green
        $appUserId = $resp.resourceId
    }catch{
        Write-Host "❌ Lỗi tạo AppUser: $($_.Exception.Message)" -ForegroundColor Red
        try{ $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream()); Write-Host ($reader.ReadToEnd()) -ForegroundColor Yellow }catch{}
        exit 1
    }
} else {
    $payloadUpdate = @{
        roles = @(@{ id = $roleId })
        isSelfServiceUser = ($RoleName -eq "Self Service User")
        clients = @($ClientId)
        password = $Password
        repeatPassword = $Password
    } | ConvertTo-Json

    try{
        Invoke-RestMethod -Uri "$FineractBaseUrl/users/$appUserId" -Method Put -Headers $headers -Body $payloadUpdate -ErrorAction Stop | Out-Null
        Write-Host "✅ Cập nhật AppUser thành công: id=$appUserId" -ForegroundColor Green
    }catch{
        Write-Host "❌ Lỗi cập nhật AppUser: $($_.Exception.Message)" -ForegroundColor Red
        try{ $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream()); Write-Host ($reader.ReadToEnd()) -ForegroundColor Yellow }catch{}
        exit 1
    }
}

Write-Host "\n=== HOÀN THÀNH ===" -ForegroundColor Green
Write-Host "Username: $Username | ClientId: $ClientId | OfficeId: $OfficeId | Role: $RoleName" -ForegroundColor Cyan



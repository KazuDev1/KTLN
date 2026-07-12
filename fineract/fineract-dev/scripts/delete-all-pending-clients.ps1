# Delete all clients in Pending status

param(
    [Parameter(Mandatory=$false)]
    [string]$KeycloakUrl = "http://localhost:9000",
    
    [Parameter(Mandatory=$false)]
    [string]$FineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1",
    
    [Parameter(Mandatory=$false)]
    [string]$Username = "mifos",
    
    [Parameter(Mandatory=$false)]
    [string]$Password = "password",
    
    [Parameter(Mandatory=$false)]
    [string]$OAuthClientId = "community-app",
    
    [Parameter(Mandatory=$false)]
    [switch]$DryRun = $false
)

Write-Host "=== DELETE ALL PENDING CLIENTS ===" -ForegroundColor Green

if ($DryRun) {
    Write-Host "`nDRY RUN MODE - Only listing, not deleting" -ForegroundColor Yellow
}

# 1. Get Token
Write-Host "`n1. Getting OAuth2 Token ($Username)..." -ForegroundColor Yellow

$tokenUrl = "$KeycloakUrl/realms/fineract/protocol/openid-connect/token"
$tokenBodyParams = @{
    username = $Username
    password = $Password
    client_id = $OAuthClientId
    grant_type = "password"
}
$tokenBody = ($tokenBodyParams.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join '&'

try {
    $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
    $accessToken = $tokenResponse.access_token
    Write-Host "Token OK" -ForegroundColor Green
} catch {
    Write-Host "Error getting token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$headers = @{
    "Authorization" = "Bearer $accessToken"
    "Content-Type" = "application/json"
    "Fineract-Platform-TenantId" = "default"
    "Accept" = "application/json"
}

# 2. Get all clients
Write-Host "`n2. Fetching all clients..." -ForegroundColor Yellow

try {
    $allClients = @()
    $page = 0
    $pageSize = 200
    
    do {
        $clientsResponse = Invoke-RestMethod `
            -Uri "$FineractBaseUrl/clients?limit=$pageSize&offset=$($page * $pageSize)" `
            -Method Get -Headers $headers -ErrorAction Stop
        
        if ($clientsResponse.pageItems) {
            $allClients += $clientsResponse.pageItems
            $page++
        } else {
            break
        }
    } while ($clientsResponse.pageItems.Count -eq $pageSize)
    
    Write-Host "Total clients found: $($allClients.Count)" -ForegroundColor Green
} catch {
    Write-Host "Error fetching clients: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# 3. Filter Pending clients
$pendingClients = $allClients | Where-Object { $_.status.value -eq "Pending" }

if ($pendingClients.Count -eq 0) {
    Write-Host "`nNo clients in Pending status" -ForegroundColor Green
    exit 0
}

Write-Host "`n3. Found $($pendingClients.Count) Pending clients:" -ForegroundColor Yellow
Write-Host ("{0,-10} {1,-15} {2,-30} {3,-15}" -f "ID", "ClientID", "Name", "ExternalID") -ForegroundColor Cyan
Write-Host ("-" * 70) -ForegroundColor Cyan

foreach ($client in $pendingClients) {
    $externalId = if ($client.externalId) { $client.externalId } else { "" }
    $name = if ($client.displayName) { $client.displayName } else { "$($client.firstname) $($client.lastname)" }
    
    Write-Host ("{0,-10} {1,-15} {2,-30} {3,-15}" -f $client.id, $client.accountNo, $name, $externalId)
}

# 4. Confirm delete
if (-not $DryRun) {
    Write-Host "`nWARNING: You are about to delete $($pendingClients.Count) clients!" -ForegroundColor Red
    Write-Host "This action cannot be undone!" -ForegroundColor Red
    
    Write-Host "`nType 'yes' to continue (yes/N): " -ForegroundColor Yellow -NoNewline
    $confirm = Read-Host
    if ($confirm -ne "yes") {
        Write-Host "Cancelled." -ForegroundColor Yellow
        exit 0
    }
}

# 5. Delete clients
Write-Host "`n4. Deleting clients..." -ForegroundColor Yellow

$successCount = 0
$failCount = 0
$errors = @()

foreach ($client in $pendingClients) {
    $clientId = $client.id
    $name = if ($client.displayName) { $client.displayName } else { "$($client.firstname) $($client.lastname)" }

    if ($DryRun) {
        Write-Host "[DRY RUN] Would delete: $clientId ($name)"
        $successCount++
        continue
    }

    try {
        Invoke-RestMethod -Uri "$FineractBaseUrl/clients/$clientId" -Method Delete -Headers $headers -ErrorAction Stop
        Write-Host "Deleted: ID=$clientId, Name=$name" -ForegroundColor Green
        $successCount++
    } catch {
        Write-Host "Failed: ID=$clientId, Name=$name" -ForegroundColor Red
        $failCount++

        $msg = "Client $clientId ($name): "
        if ($_.Exception.Response) {
            $code = [int]$_.Exception.Response.StatusCode
            $msg += "HTTP $code"
        } else {
            $msg += $_.Exception.Message
        }
        $errors += $msg
    }
}

# 6. Summary
Write-Host "`n=== SUMMARY ===" -ForegroundColor Green
Write-Host "Pending clients: $($pendingClients.Count)" -ForegroundColor Cyan
Write-Host "Deleted: $successCount" -ForegroundColor Green
Write-Host "Failed: $failCount" -ForegroundColor $(if ($failCount -gt 0) { "Red" } else { "Green" })

if ($errors.Count -gt 0) {
    Write-Host "`nErrors:" -ForegroundColor Yellow
    foreach ($err in $errors) {
        Write-Host "- $err" -ForegroundColor Red
    }
}

Write-Host "`n=== DONE ===" -ForegroundColor Green

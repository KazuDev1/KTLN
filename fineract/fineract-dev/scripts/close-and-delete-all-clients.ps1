param(
    [Parameter(Mandatory = $false)]
    [string]$KeycloakUrl = "http://localhost:9000",

    [Parameter(Mandatory = $false)]
    [string]$FineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1",

    [Parameter(Mandatory = $false)]
    [string]$Username = "mifos",

    [Parameter(Mandatory = $false)]
    [string]$Password = "password",

    [Parameter(Mandatory = $false)]
    [string]$OAuthClientId = "community-app",

    [Parameter(Mandatory = $false)]
    [switch]$DryRun = $false
)

Write-Host "=== CLOSE + DELETE ALL CLIENTS IN FINERACT (DEV ONLY) ===" -ForegroundColor Green

if ($DryRun) {
    Write-Host "`nDRY RUN: only listing/printing actions, no real close/delete" -ForegroundColor Yellow
}

# 1. Get OAuth2 token
Write-Host "`n1. Getting token ($Username)..." -ForegroundColor Yellow
$tokenUrl = "$KeycloakUrl/realms/fineract/protocol/openid-connect/token"
$tokenBody = @{
    username   = $Username
    password   = $Password
    client_id  = $OAuthClientId
    grant_type = "password"
}

try {
    $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
    $accessToken = $tokenResponse.access_token
    Write-Host "Token OK" -ForegroundColor Green
}
catch {
    Write-Host "Error getting token: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$headers = @{
    "Authorization"              = "Bearer $accessToken"
    "Content-Type"               = "application/json"
    "Fineract-Platform-TenantId" = "default"
    "Accept"                     = "application/json"
}

# 2. Load all clients (paged)
Write-Host "`n2. Loading all clients..." -ForegroundColor Yellow
try {
    $allClients = @()
    $page = 0
    $pageSize = 200

    do {
        $url = "$FineractBaseUrl/clients?limit=$pageSize&offset=$($page * $pageSize)"
        $resp = Invoke-RestMethod -Uri $url -Method Get -Headers $headers -ErrorAction Stop

        if ($resp.pageItems -and $resp.pageItems.Count -gt 0) {
            $allClients += $resp.pageItems
            $page++
        }
        else {
            break
        }
    } while ($true)

    Write-Host "Total clients found: $($allClients.Count)" -ForegroundColor Cyan
}
catch {
    Write-Host "Error loading clients: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

if ($allClients.Count -eq 0) {
    Write-Host "No clients to process" -ForegroundColor Yellow
    exit 0
}

Write-Host "`nClients to process:" -ForegroundColor Cyan
Write-Host ("{0,-6} {1,-12} {2,-30} {3,-10}" -f "ID", "Account", "Name", "Status")
Write-Host ("-" * 70)
foreach ($c in $allClients) {
    $name = if ($c.displayName) { $c.displayName } else { "$($c.firstname) $($c.lastname)" }
    Write-Host ("{0,-6} {1,-12} {2,-30} {3,-10}" -f $c.id, $c.accountNo, $name, $c.status.value)
}

if (-not $DryRun) {
    Write-Host "`nWARNING: This will try to CLOSE then DELETE *all* clients above." -ForegroundColor Red
    Write-Host "This should be used only on DEV / TEST data." -ForegroundColor Red
    Write-Host "Type 'yes' to continue: " -NoNewline
    $confirm = Read-Host
    if ($confirm -ne "yes") {
        Write-Host "Cancelled." -ForegroundColor Yellow
        exit 0
    }
}

$today = Get-Date -Format "yyyy-MM-dd"
$closedCount = 0
$deletedCount = 0
$errors = @()

# 3. For each client: close (if not closed), then delete
foreach ($client in $allClients) {
    $clientId = $client.id
    $name = if ($client.displayName) { $client.displayName } else { "$($client.firstname) $($client.lastname)" }
    $status = $client.status.value

    Write-Host "`nProcessing client ID=$clientId, Name='$name', Status=$status" -ForegroundColor Yellow

    # 3.1 Close if not Closed already
    if ($status -ne "Closed") {
        if ($DryRun) {
            Write-Host "  [DRY RUN] Would CLOSE client $clientId" -ForegroundColor Cyan
        }
        else {
            try {
                $closeBody = @{
                    locale      = "en"
                    dateFormat  = "yyyy-MM-dd"
                    closureDate = $today
                } | ConvertTo-Json

                $closeUrl = "$FineractBaseUrl/clients/$clientId?command=close"
                $closeResp = Invoke-RestMethod -Uri $closeUrl -Method Post -Headers $headers -Body $closeBody -ErrorAction Stop
                Write-Host "  Closed OK (resourceId=$($closeResp.resourceId))" -ForegroundColor Green
                $closedCount++
            }
            catch {
                $msg = "Client $clientId close failed: $($_.Exception.Message)"
                Write-Host "  ERROR closing: $msg" -ForegroundColor Red
                $errors += $msg
                # Still try delete: skip to next step
            }
        }
    }
    else {
        Write-Host "  Already Closed, skip closing." -ForegroundColor DarkYellow
    }

    # 3.2 Try delete
    if ($DryRun) {
        Write-Host "  [DRY RUN] Would DELETE client $clientId" -ForegroundColor Cyan
        continue
    }

    try {
        $deleteUrl = "$FineractBaseUrl/clients/$clientId"
        $deleteResp = Invoke-RestMethod -Uri $deleteUrl -Method Delete -Headers $headers -ErrorAction Stop
        Write-Host "  Deleted OK (resourceId=$($deleteResp.resourceId))" -ForegroundColor Green
        $deletedCount++
    }
    catch {
        $msg = "Client $clientId delete failed: $($_.Exception.Message)"
        Write-Host "  ERROR deleting: $msg" -ForegroundColor Red
        $errors += $msg
    }
}

Write-Host "`n=== SUMMARY ===" -ForegroundColor Green
Write-Host "Closed (API call success): $closedCount" -ForegroundColor Cyan
Write-Host "Deleted (API call success): $deletedCount" -ForegroundColor Cyan

if ($errors.Count -gt 0) {
    Write-Host "`nErrors:" -ForegroundColor Yellow
    foreach ($e in $errors) {
        Write-Host " - $e" -ForegroundColor Red
    }
}

Write-Host "`n=== DONE ===" -ForegroundColor Green



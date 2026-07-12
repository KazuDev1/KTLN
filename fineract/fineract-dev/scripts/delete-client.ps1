# Delete client in Fineract

param(
    [Parameter(Mandatory=$false)]
    [string]$ClientId = "",
    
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
    [switch]$ListClients = $false
)

Write-Host "=== DELETE CLIENT IN FINERACT ===" -ForegroundColor Green

# 1. Get OAuth2 Token
Write-Host "`n1. Getting token ($Username)..." -ForegroundColor Yellow
$tokenUrl = "$KeycloakUrl/realms/fineract/protocol/openid-connect/token"
$tokenBody = @{
    username = $Username
    password = $Password
    client_id = $OAuthClientId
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
    "Authorization" = "Bearer $accessToken"
    "Content-Type" = "application/json"
    "Fineract-Platform-TenantId" = "default"
    "Accept" = "application/json"
}

# 2. List clients
if ($ListClients -or [string]::IsNullOrEmpty($ClientId)) {
    Write-Host "`n2. Listing clients..." -ForegroundColor Yellow
    try {
        $clientsResponse = Invoke-RestMethod -Uri "$FineractBaseUrl/clients?limit=500" -Method Get -Headers $headers -ErrorAction Stop
        
        if ($clientsResponse.pageItems.Count -gt 0) {
            Write-Host "`nClients:" -ForegroundColor Cyan
            Write-Host ("{0,-10} {1,-15} {2,-30} {3,-15}" -f "ID", "Account", "Name", "Status")
            Write-Host ("-" * 80)
            
            foreach ($client in $clientsResponse.pageItems) {
                Write-Host ("{0,-10} {1,-15} {2,-30} {3,-15}" -f $client.id, $client.accountNo, $client.displayName, $client.status.value)
            }
        }
        else {
            Write-Host "No client found"
        }
    }
    catch {
        Write-Host "Error listing clients: $($_.Exception.Message)" -ForegroundColor Red
        exit 1
    }
    
    if ([string]::IsNullOrEmpty($ClientId)) {
        Write-Host "`nSpecify ClientId using -ClientId <id>"
        exit 0
    }
}

# 3. Get client info
Write-Host "`n3. Checking client $ClientId..." -ForegroundColor Yellow
try {
    $clientInfo = Invoke-RestMethod -Uri "$FineractBaseUrl/clients/$ClientId" -Method Get -Headers $headers -ErrorAction Stop

    Write-Host "Name: $($clientInfo.displayName)"
    Write-Host "Status: $($clientInfo.status.value)"
}
catch {
    Write-Host "Client not found"
    exit 1
}

# 4. Confirm delete
Write-Host "`nDelete client? (yes/N): " -NoNewline
$confirm = Read-Host
if ($confirm -ne "yes") { exit 0 }

# 5. Delete
Write-Host "`nDeleting..." -ForegroundColor Yellow
try {
    $deleteResponse = Invoke-RestMethod -Uri "$FineractBaseUrl/clients/$ClientId" -Method Delete -Headers $headers -ErrorAction Stop
    Write-Host "Deleted successfully!" -ForegroundColor Green
}
catch {
    Write-Host "Error deleting client: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Write-Host "`n=== DONE ===" -ForegroundColor Green

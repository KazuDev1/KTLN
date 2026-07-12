Write-Host "=== DEBUG MIFOS AUTHENTICATION ===" -ForegroundColor Green

$keycloakUrl = "http://localhost:9000"
$adminUser = "admin"
$adminPassword = "admin"
$realmName = "fineract"
$username = "mifos"
$password = "password"
$clientId = "community-app"

try {
    # 1. Get admin token
    Write-Host "`n1. Getting admin token..." -ForegroundColor Yellow
    $adminTokenBody = "client_id=admin-cli&username=$adminUser&password=$adminPassword&grant_type=password"
    $adminTokenResponse = Invoke-RestMethod -Uri "$keycloakUrl/realms/master/protocol/openid-connect/token" -Method Post -ContentType "application/x-www-form-urlencoded" -Body $adminTokenBody -ErrorAction Stop
    $adminAccessToken = $adminTokenResponse.access_token
    Write-Host "✅ Admin token OK" -ForegroundColor Green

    $adminHeaders = @{
        "Authorization" = "Bearer $adminAccessToken"
        "Content-Type"  = "application/json"
    }

    # 2. Check if user mifos exists
    Write-Host "`n2. Checking user '$username'..." -ForegroundColor Yellow
    $users = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName/users?username=$username" -Method Get -Headers $adminHeaders -ErrorAction Stop

    if ($users.Count -gt 0) {
        $user = $users[0]
        Write-Host "✅ User '$username' exists (ID: $($user.id))" -ForegroundColor Green
        Write-Host "   Enabled: $($user.enabled)" -ForegroundColor Cyan
        Write-Host "   Email: $($user.email)" -ForegroundColor Cyan
    } else {
        Write-Host "❌ User '$username' does not exist" -ForegroundColor Red
        exit 1
    }

    # 3. Check client community-app
    Write-Host "`n3. Checking client '$clientId'..." -ForegroundColor Yellow
    $clients = Invoke-RestMethod -Uri "$keycloakUrl/admin/realms/$realmName/clients" -Method Get -Headers $adminHeaders -ErrorAction Stop
    $client = $clients | Where-Object { $_.clientId -eq $clientId }

    if ($client) {
        Write-Host "✅ Client '$clientId' exists (ID: $($client.id))" -ForegroundColor Green
        Write-Host "   Enabled: $($client.enabled)" -ForegroundColor Cyan
        Write-Host "   Direct Access Grants: $($client.directAccessGrantsEnabled)" -ForegroundColor Cyan
        Write-Host "   Service Accounts: $($client.serviceAccountsEnabled)" -ForegroundColor Cyan
    } else {
        Write-Host "❌ Client '$clientId' does not exist" -ForegroundColor Red
        Write-Host "   Run: .\02-setup-keycloak.ps1" -ForegroundColor Yellow
        exit 1
    }

    # 4. Test authentication
    Write-Host "`n4. Testing authentication..." -ForegroundColor Yellow
    $tokenUrl = "$keycloakUrl/realms/$realmName/protocol/openid-connect/token"
    $tokenBody = "username=$username&password=$password&client_id=$clientId&grant_type=password"

    try {
        $tokenResponse = Invoke-RestMethod -Uri $tokenUrl -Method Post -ContentType "application/x-www-form-urlencoded" -Body $tokenBody -ErrorAction Stop
        $accessToken = $tokenResponse.access_token
        Write-Host "✅ Authentication successful!" -ForegroundColor Green
        Write-Host "   Access token length: $($accessToken.Length) characters" -ForegroundColor Cyan
        Write-Host "   Token type: $($tokenResponse.token_type)" -ForegroundColor Cyan
        Write-Host "   Expires in: $($tokenResponse.expires_in) seconds" -ForegroundColor Cyan
    } catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "❌ Authentication failed (HTTP $statusCode)" -ForegroundColor Red

        # Try to read error response
        try {
            $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
            $errorBody = $reader.ReadToEnd()
            Write-Host "   Error details: $errorBody" -ForegroundColor Red
        } catch {
            Write-Host "   Could not read error details" -ForegroundColor Yellow
        }

        if ($statusCode -eq 401) {
            Write-Host "`n   Possible causes:" -ForegroundColor Yellow
            Write-Host "   - Wrong username/password" -ForegroundColor Cyan
            Write-Host "   - User not enabled in Keycloak" -ForegroundColor Cyan
            Write-Host "   - Client not configured for password grant" -ForegroundColor Cyan
            Write-Host "   - User credentials not set properly" -ForegroundColor Cyan
        }
    }

} catch {
    Write-Host "❌ Error: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "`n=== DEBUG COMPLETE ===" -ForegroundColor Green

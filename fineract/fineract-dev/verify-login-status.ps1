# Verify Login Status
$KEYCLOAK_URL = "http://localhost:9000"
$CLIENT_ID = "community-app"
$USERNAME = "mifos"
$PASSWORD = "password"

Write-Host "=== TESTING LOGIN FOR USER: $USERNAME ===" -ForegroundColor Cyan

try {
    $body = @{
        client_id = $CLIENT_ID
        username = $USERNAME
        password = $PASSWORD
        grant_type = "password"
    }
    # Note: If client is confidential, we might need client_secret, but usually community-app is Public.
    # Trying without secret first.
    
    $response = Invoke-RestMethod -Uri "$KEYCLOAK_URL/realms/fineract/protocol/openid-connect/token" `
        -Method Post `
        -Body $body `
        -ContentType "application/x-www-form-urlencoded" `
        -ErrorAction Stop

    Write-Host "✅ LOGIN SUCCESS (Public Client)!" -ForegroundColor Green
    Write-Host "Access Token received."
    
} catch {
    Write-Host "❌ LOGIN FAILED (Public Client)" -ForegroundColor Red
    
    # Try with Secret
    Write-Host "`n=== ATTENPTING LOGIN WITH SECRET ===" -ForegroundColor Cyan
    try {
        $body = @{
            client_id = $CLIENT_ID
            username = $USERNAME
            password = $PASSWORD
            grant_type = "password"
            client_secret = "real-client-secret-123"
        }
        $response = Invoke-RestMethod -Uri "$KEYCLOAK_URL/realms/fineract/protocol/openid-connect/token" `
            -Method Post `
            -Body $body `
            -ContentType "application/x-www-form-urlencoded" `
            -ErrorAction Stop
        Write-Host "✅ LOGIN SUCCESS (with SECRET)!" -ForegroundColor Green
        Write-Host "-> Client is CONFIDENTIAL. Web App might fail if it doesn't send secret!"
    } catch {
        Write-Host "❌ LOGIN FAILED (with Secret too)" -ForegroundColor Red
         $err = $_.Exception.Response
        if ($err) {
            $stream = $err.GetResponseStream()
            $reader = New-Object System.IO.StreamReader($stream)
            $msg = $reader.ReadToEnd()
            Write-Host "Error Body: $msg" -ForegroundColor Yellow
        }
    }
}

Write-Host "`n=== CLIENT DETAILS IN KEYCLOAK ===" -ForegroundColor Cyan
try {
    $token = (Invoke-RestMethod -Uri "$KEYCLOAK_URL/realms/master/protocol/openid-connect/token" -Method Post -Body "username=admin&password=admin&grant_type=password&client_id=admin-cli").access_token
    
    $clients = Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/clients?clientId=$CLIENT_ID" -Method Get -Headers @{Authorization="Bearer $token"}
    if ($clients.Count -gt 0) {
        $c = $clients[0]
        Write-Host "ClientID: $($c.clientId)"
        Write-Host "PublicClient: $($c.publicClient)"
        Write-Host "BearerOnly: $($c.bearerOnly)"
        Write-Host "StandardFlowEnabled: $($c.standardFlowEnabled)"
        Write-Host "DirectAccessGrantsEnabled: $($c.directAccessGrantsEnabled)"
    }
} catch {
    Write-Host "Failed to get client details: $_"
}

Write-Host "`n=== USER DETAILS IN KEYCLOAK ===" -ForegroundColor Cyan
# Get Admin Token to check details
try {
    $token = (Invoke-RestMethod -Uri "$KEYCLOAK_URL/realms/master/protocol/openid-connect/token" -Method Post -Body "username=admin&password=admin&grant_type=password&client_id=admin-cli").access_token
    $user = Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/users?username=$USERNAME" -Method Get -Headers @{Authorization="Bearer $token"}
    if ($user.Count -gt 0) {
        $u = $user[0]
        Write-Host "ID: $($u.id)"
        Write-Host "Enabled: $($u.enabled)"
        Write-Host "EmailVerified: $($u.emailVerified)"
        Write-Host "RequiredActions: $(($u.requiredActions | Out-String).Trim())"
    } else {
        Write-Host "User not found via Admin API!" -ForegroundColor Red
    }
} catch {
    Write-Host "Failed to get user details: $_"
}

# Re-create Mifos User
$KEYCLOAK_URL = "http://localhost:9000"
$ADMIN_USER = "admin"
$ADMIN_PASS = "admin"
$REALM = "fineract"
$USERNAME = "mifos"
$PASSWORD = "password"

Write-Host "1. Getting Admin Token..." -ForegroundColor Yellow
$tokenResponse = Invoke-RestMethod -Uri "$KEYCLOAK_URL/realms/master/protocol/openid-connect/token" `
    -Method Post `
    -Body @{
        username = $ADMIN_USER
        password = $ADMIN_PASS
        grant_type = "password"
        client_id = "admin-cli"
    } -ErrorAction Stop
$headers = @{ "Authorization" = "Bearer $($tokenResponse.access_token)"; "Content-Type" = "application/json" }

# FIND USER
Write-Host "2. Finding user '$USERNAME'..."
$users = Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/users?username=$USERNAME" -Method Get -Headers $headers

if ($users.Count -gt 0) {
    $userId = $users[0].id
    Write-Host "   User found (ID: $userId). Deleting..." -ForegroundColor Red
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/users/$userId" -Method Delete -Headers $headers
    Write-Host "   User Deleted." -ForegroundColor Green
} else {
    Write-Host "   User not found (Clean state)."
}

# CREATE USER
Write-Host "3. Creating new user '$USERNAME'..." -ForegroundColor Cyan
$userBody = @{
    username = $USERNAME
    enabled = $true
    emailVerified = $true
    firstName = "Mifos"
    lastName = "Admin"
    email = "mifos@example.com"
    requiredActions = @()
    credentials = @(
        @{
            type = "password"
            value = $PASSWORD
            temporary = $false
        }
    )
} | ConvertTo-Json -Depth 3

try {
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/$REALM/users" -Method Post -Headers $headers -Body $userBody
    Write-Host "✅ User '$USERNAME' Re-Created Successfully!" -ForegroundColor Green
    Write-Host "   Password: $PASSWORD"
} catch {
    Write-Host "❌ Failed to create user: $_" -ForegroundColor Red
    exit 1
}

# VERIFY LOGIN IMMEDIATELY
Write-Host "`n4. Verifying Login (CLI)..."
try {
    $loginBody = @{
        client_id = "community-app"
        username = $USERNAME
        password = $PASSWORD
        grant_type = "password"
    }
    $res = Invoke-RestMethod -Uri "$KEYCLOAK_URL/realms/$REALM/protocol/openid-connect/token" `
        -Method Post `
        -Body $loginBody `
        -ContentType "application/x-www-form-urlencoded" `
        -ErrorAction Stop
    Write-Host "✅ IMMEDIATE LOGIN SUCCESS! Token received." -ForegroundColor Green
} catch {
    Write-Host "❌ IMMEDIATE LOGIN FAILED: $_" -ForegroundColor Red
}

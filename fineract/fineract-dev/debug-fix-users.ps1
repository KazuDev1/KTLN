# Debug and Fix Keycloak Users
$KEYCLOAK_URL = "http://localhost:9000"
$ADMIN_USER = "admin"
$ADMIN_PASS = "admin"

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

function Fix-User($username, $password) {
    Write-Host "`nChecking User: $username" -ForegroundColor Cyan
    $users = Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/users?username=$username" -Method Get -Headers $headers
    
    if ($users.Count -eq 0) {
        Write-Host "   User '$username' NOT FOUND!" -ForegroundColor Red
        return
    }

    $u = $users[0]
    Write-Host "   ID: $($u.id)"
    Write-Host "   Enabled: $($u.enabled)"
    Write-Host "   EmailVerified: $($u.emailVerified)"
    Write-Host "   RequiredActions: $(($u.requiredActions | Out-String).Trim())"

    # FORCE UPDATE
    Write-Host "   -> Forcefully clearing actions and setting password..." -ForegroundColor Yellow
    
    $updateBody = @{
        emailVerified = $true
        enabled = $true
        requiredActions = @()
    } | ConvertTo-Json

    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/users/$($u.id)" -Method Put -Headers $headers -Body $updateBody

    # Reset Password
    $credBody = @{
        type = "password"
        value = $password
        temporary = $false
    } | ConvertTo-Json
    Invoke-RestMethod -Uri "$KEYCLOAK_URL/admin/realms/fineract/users/$($u.id)/reset-password" -Method Put -Headers $headers -Body $credBody

    Write-Host "   ✅ User '$username' Fixed! (Password: $password, No Actions)" -ForegroundColor Green
}

# Fix 'mifos'
Fix-User "mifos" "password"

# Fix 'fineract' (if exists)
Fix-User "fineract" "password"

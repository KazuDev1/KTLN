# Script 99: Test /userdetails endpoint
Write-Host "=== TEST USERDETAILS ENDPOINT ===" -ForegroundColor Green

$fineractBaseUrl = "http://localhost:8080/fineract-provider/api/v1"

# Token từ Keycloak
$accessToken = "eyJhbGciOiJSUzI1NiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICI5WHpxMm9BTk9LR1ZfaVNtbkp1T2ZRV3dtSFQ5SU1KOVRRY0cwODdtU1NFIn0.eyJleHAiOjE3NjI0MTI4NTEsImlhdCI6MTc2MjQxMjU1MSwianRpIjoib25ydHJvOmZiZThiN2E0LWZhNjQtNDM1Ny04MWExLTdkZmFhZTdhMTIyOCIsImlzcyI6Imh0dHA6Ly8xMTguNjkuNDEuOTU6OTAwMC9yZWFsbXMvZmluZXJhY3QiLCJhdWQiOiJhY2NvdW50IiwidHlwIjoiQmVhcmVyIiwiYXpwIjoiY29tbXVuaXR5LWFwcCIsInNpZCI6ImY2YWViNTkwLTJiNTYtNDdhNi1iZjc1LWE1NjBhMjQxMWFiOSIsImFsbG93ZWQtb3JpZ2lucyI6WyIqIl0sInJlYWxtX2FjY2VzcyI6eyJyb2xlcyI6WyJkZWZhdWx0LXJvbGVzLWZpbmVyYWN0Iiwib2ZmbGluZV9hY2Nlc3MiLCJ1bWFfYXV0aG9yaXphdGlvbiJdfSwicmVzb3VyY2VfYWNjZXNzIjp7ImFjY291bnQiOnsicm9sZXMiOlsibWFuYWdlLWFjY291bnQiLCJtYW5hZ2UtYWNjb3VudC1saW5rcyIsInZpZXctcHJvZmlsZSJdfX0sInNjb3BlIjoiZW1haWwgcHJvZmlsZSIsImVtYWlsX3ZlcmlmaWVkIjp0cnVlLCJuYW1lIjoiTWlmb3MgVXNlciIsInByZWZlcnJlZF91c2VybmFtZSI6Im1pZm9zIiwiZ2l2ZW5fbmFtZSI6Ik1pZm9zIiwiZmFtaWx5X25hbWUiOiJVc2VyIiwiZW1haWwiOiJtaWZvc0BleGFtcGxlLmNvbSJ9.nlZEv-VZ-sQC_IeSh6IWBR5vlJY8N26XLT_eGy5IY2ZkA2eC4dZXoL9_rh4RGoKBphqMNCF1e43csMcD4du_pFZ862-1dJuu95oBPwDx5nZ997ffAvCjjb4AK1B4GcHWDrAUciyYom9ZW4ToJl0xNJz4s2KNol0VwL5-VX8hyHbJY7MQAZUCtyv2QXCbnZyvVuG6hAAOXoZCjorGPqEsiUTgkhIp0OuZEgTRV98OhcsSS7GGI1WsGgFP9dSp5hjJMxQoOaxa_HDiqB_UUA6hEbMOB79gHg7fVKGKsgLLc5OlmSBzDrB6jFrJ1Jg70tO8my475iXlbMZGuLOGq8VPRw"

$headers = @{
    "Authorization" = "Bearer $accessToken"
    "Fineract-Platform-TenantId" = "default"
    "Content-Type" = "application/json"
    "Accept" = "application/json"
}

# Decode JWT để xem claims
Write-Host "`n1. Decode JWT token..." -ForegroundColor Yellow
try {
    $parts = $accessToken.Split('.')
    $payload = $parts[1]
    $padding = $payload.Length % 4
    if ($padding -ne 0) {
        $payload += "=" * (4 - $padding)
    }
    $decodedBytes = [System.Convert]::FromBase64String($payload)
    $decodedJson = [System.Text.Encoding]::UTF8.GetString($decodedBytes)
    $jwtPayload = $decodedJson | ConvertFrom-Json

    Write-Host "✅ JWT decoded:" -ForegroundColor Green
    Write-Host "   - Issuer: $($jwtPayload.iss)" -ForegroundColor Cyan
    Write-Host "   - Preferred Username: $($jwtPayload.preferred_username)" -ForegroundColor Cyan
    Write-Host "   - Tenant: $($jwtPayload.tenant)" -ForegroundColor Cyan
    Write-Host "   - Audience: $($jwtPayload.aud)" -ForegroundColor Cyan
    Write-Host "   - Expires: $($jwtPayload.exp)" -ForegroundColor Cyan
} catch {
    Write-Host "❌ Error decoding JWT: $($_.Exception.Message)" -ForegroundColor Red
}

# Test /userdetails endpoint
Write-Host "`n2. Testing GET /userdetails..." -ForegroundColor Yellow
try {
    $response = Invoke-RestMethod -Uri "$fineractBaseUrl/userdetails" -Method Get -Headers $headers
    Write-Host "✅ SUCCESS - User Details:" -ForegroundColor Green
    Write-Host ($response | ConvertTo-Json) -ForegroundColor Cyan
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    Write-Host "❌ ERROR - Status Code: $statusCode" -ForegroundColor Red
    
    # Try to get error body
    try {
        $streamReader = [System.IO.StreamReader]::new($_.Exception.Response.GetResponseStream())
        $errorBody = $streamReader.ReadToEnd()
        Write-Host "Response Body: $errorBody" -ForegroundColor Yellow
    } catch {}
}

# Test /self/userdetails endpoint (self-service)
Write-Host "`n3. Testing GET /self/userdetails..." -ForegroundColor Yellow
try {
    $response = Invoke-RestMethod -Uri "$fineractBaseUrl/self/userdetails" -Method Get -Headers $headers
    Write-Host "✅ SUCCESS - Self User Details:" -ForegroundColor Green
    Write-Host ($response | ConvertTo-Json) -ForegroundColor Cyan
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    Write-Host "❌ ERROR - Status Code: $statusCode" -ForegroundColor Red
    
    try {
        $streamReader = [System.IO.StreamReader]::new($_.Exception.Response.GetResponseStream())
        $errorBody = $streamReader.ReadToEnd()
        Write-Host "Response Body: $errorBody" -ForegroundColor Yellow
    } catch {}
}

# Test /offices (simple endpoint) để xem token có hợp lệ không
Write-Host "`n4. Testing GET /offices (verify token)..." -ForegroundColor Yellow
try {
    $response = Invoke-RestMethod -Uri "$fineractBaseUrl/offices" -Method Get -Headers $headers
    Write-Host "✅ SUCCESS - Offices found" -ForegroundColor Green
    Write-Host "Count: $($response.pageItems.Count)" -ForegroundColor Cyan
} catch {
    $statusCode = $_.Exception.Response.StatusCode.value__
    Write-Host "❌ ERROR - Status Code: $statusCode" -ForegroundColor Red
    Write-Host "This means token is NOT valid or user not found in DB" -ForegroundColor Yellow
}

Write-Host "`n=== ANALYSIS ===" -ForegroundColor Green
Write-Host "Token Username: mifos" -ForegroundColor Cyan
Write-Host "Expected: User 'mifos' must exist in Fineract DB" -ForegroundColor Yellow
Write-Host "Check: SELECT * FROM m_appuser WHERE username='mifos'" -ForegroundColor Yellow


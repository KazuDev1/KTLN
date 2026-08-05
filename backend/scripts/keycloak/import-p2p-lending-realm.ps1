[CmdletBinding()]
param(
  [string]$KeycloakBaseUrl,
  [string]$AdminUsername,
  [string]$AdminPassword,
  [string]$RealmFile,
  [switch]$SkipClientSecretSync
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($RealmFile)) { $RealmFile = Join-Path $PSScriptRoot 'p2p-lending-realm.json' }

function Get-DotEnvValue {
  param([string]$Path, [string]$Name)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $line = Get-Content -LiteralPath $Path | Where-Object {
    $_ -match "^\s*$([regex]::Escape($Name))\s*="
  } | Select-Object -First 1
  if (-not $line) { return $null }
  $value = ($line -replace "^\s*$([regex]::Escape($Name))\s*=\s*", '').Trim()
  if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
    $value = $value.Substring(1, $value.Length - 2)
  }
  return $value
}

$backendEnv = Join-Path $PSScriptRoot '..\.env'
if ([string]::IsNullOrWhiteSpace($KeycloakBaseUrl)) { $KeycloakBaseUrl = Get-DotEnvValue $backendEnv 'KEYCLOAK_BASE_URL' }
if ([string]::IsNullOrWhiteSpace($KeycloakBaseUrl)) { $KeycloakBaseUrl = 'http://127.0.0.1:9002' }
$KeycloakBaseUrl = $KeycloakBaseUrl.TrimEnd('/')
if ([string]::IsNullOrWhiteSpace($AdminUsername)) { $AdminUsername = $env:KC_BOOTSTRAP_ADMIN_USERNAME }
if ([string]::IsNullOrWhiteSpace($AdminPassword)) { $AdminPassword = $env:KC_BOOTSTRAP_ADMIN_PASSWORD }
if ([string]::IsNullOrWhiteSpace($AdminUsername)) { $AdminUsername = 'admin' }
if ([string]::IsNullOrWhiteSpace($AdminPassword)) { $AdminPassword = 'admin' }

$mobileClientId = Get-DotEnvValue $backendEnv 'KEYCLOAK_CLIENT_ID'
$mobileClientSecret = Get-DotEnvValue $backendEnv 'KEYCLOAK_CLIENT_SECRET'
$adminClientId = Get-DotEnvValue $backendEnv 'KEYCLOAK_ADMIN_CLIENT_ID'
$adminClientSecret = Get-DotEnvValue $backendEnv 'KEYCLOAK_ADMIN_CLIENT_SECRET'
if ([string]::IsNullOrWhiteSpace($mobileClientId)) { $mobileClientId = 'p2p-mobile' }
if ([string]::IsNullOrWhiteSpace($adminClientId)) { $adminClientId = 'p2p-backend-admin' }

if (-not (Test-Path -LiteralPath $RealmFile)) { throw "Realm file not found: $RealmFile" }
$realmDefinition = Get-Content -LiteralPath $RealmFile -Raw | ConvertFrom-Json
$realmName = [string]$realmDefinition.realm
if ([string]::IsNullOrWhiteSpace($realmName)) { throw 'Realm JSON is missing the realm property.' }

function Invoke-Keycloak {
  param(
    [ValidateSet('GET', 'POST', 'PUT')][string]$Method,
    [string]$Uri,
    [string]$Token,
    [object]$Body,
    [switch]$AllowNotFound
  )
  $headers = @{}
  if ($Token) { $headers.Authorization = "Bearer $Token" }
  $params = @{ Method = $Method; Uri = $Uri; Headers = $headers; ErrorAction = 'Stop' }
  if ($null -ne $Body) {
    $params.ContentType = 'application/json'
    $params.Body = ($Body | ConvertTo-Json -Depth 30 -Compress)
  }
  try {
    return Invoke-RestMethod @params
  } catch {
    $status = $null
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    if ($AllowNotFound -and $status -eq 404) { return $null }
    throw
  }
}

Write-Host "Keycloak: $KeycloakBaseUrl"
Write-Host "Realm:    $realmName"

$tokenBody = [System.Collections.Generic.Dictionary[string,string]]::new()
$tokenBody['client_id'] = 'admin-cli'
$tokenBody['grant_type'] = 'password'
$tokenBody['username'] = $AdminUsername
$tokenBody['password'] = $AdminPassword
$tokenResponse = Invoke-RestMethod -Method POST `
  -Uri "$KeycloakBaseUrl/realms/master/protocol/openid-connect/token" `
  -ContentType 'application/x-www-form-urlencoded' -Body $tokenBody -ErrorAction Stop
$adminToken = $tokenResponse.access_token
if (-not $adminToken) { throw 'Unable to obtain a Keycloak admin token.' }

$realmUri = "$KeycloakBaseUrl/admin/realms/$([uri]::EscapeDataString($realmName))"
$existingRealm = Invoke-Keycloak -Method GET -Uri $realmUri -Token $adminToken -AllowNotFound
if (-not $existingRealm) {
  Invoke-Keycloak -Method POST -Uri "$KeycloakBaseUrl/admin/realms" -Token $adminToken -Body $realmDefinition | Out-Null
  Write-Host "Created realm '$realmName'."
} else {
  $realmUpdate = [ordered]@{
    realm = $realmName
    enabled = [bool]$realmDefinition.enabled
    displayName = [string]$realmDefinition.displayName
    accessTokenLifespan = [int]$realmDefinition.accessTokenLifespan
    ssoSessionIdleTimeout = [int]$realmDefinition.ssoSessionIdleTimeout
  }
  Invoke-Keycloak -Method PUT -Uri $realmUri -Token $adminToken -Body $realmUpdate | Out-Null
  Write-Host "Realm '$realmName' already exists; basic settings synchronized."
}

foreach ($role in @($realmDefinition.roles.realm)) {
  $roleName = [string]$role.name
  $roleUri = "$realmUri/roles/$([uri]::EscapeDataString($roleName))"
  $existingRole = Invoke-Keycloak -Method GET -Uri $roleUri -Token $adminToken -AllowNotFound
  if (-not $existingRole) {
    Invoke-Keycloak -Method POST -Uri "$realmUri/roles" -Token $adminToken -Body @{ name = $roleName } | Out-Null
    Write-Host "Created role '$roleName'."
  }
}

$clientDefinitions = @(
  [ordered]@{
    clientId = $mobileClientId
    enabled = $true
    publicClient = $false
    clientAuthenticatorType = 'client-secret'
    standardFlowEnabled = $false
    directAccessGrantsEnabled = $true
    serviceAccountsEnabled = $false
    redirectUris = @('http://localhost:8081/*')
    webOrigins = @('http://localhost:8081')
    secret = $mobileClientSecret
  },
  [ordered]@{
    clientId = $adminClientId
    enabled = $true
    publicClient = $false
    clientAuthenticatorType = 'client-secret'
    standardFlowEnabled = $false
    directAccessGrantsEnabled = $false
    serviceAccountsEnabled = $true
    secret = $adminClientSecret
  }
)

foreach ($clientDefinition in $clientDefinitions) {
  $clientId = [string]$clientDefinition.clientId
  $encodedClientId = [uri]::EscapeDataString($clientId)
  $clients = @(Invoke-Keycloak -Method GET -Uri "$realmUri/clients?clientId=$encodedClientId" -Token $adminToken)
  $existingClient = $clients | Select-Object -First 1

  if (-not $existingClient) {
    Invoke-Keycloak -Method POST -Uri "$realmUri/clients" -Token $adminToken -Body $clientDefinition | Out-Null
    Write-Host "Created client '$clientId'."
    $existingClient = Invoke-Keycloak -Method GET -Uri "$realmUri/clients?clientId=$encodedClientId" -Token $adminToken | Select-Object -First 1
  } else {
    $clientUpdate = [ordered]@{}
    foreach ($property in @('id','clientId','enabled','publicClient','clientAuthenticatorType','standardFlowEnabled','directAccessGrantsEnabled','serviceAccountsEnabled','redirectUris','webOrigins','secret')) {
      if ($clientDefinition.Contains($property)) { $clientUpdate[$property] = $clientDefinition[$property] }
      elseif ($null -ne $existingClient.$property) { $clientUpdate[$property] = $existingClient.$property }
    }
    $clientUpdate.id = $existingClient.id
    Invoke-Keycloak -Method PUT -Uri "$realmUri/clients/$($existingClient.id)" -Token $adminToken -Body $clientUpdate | Out-Null
    Write-Host "Synchronized client '$clientId'."
  }

  if (-not $SkipClientSecretSync -and $clientDefinition.secret -and $clientId -eq $adminClientId) {
    $verifyBody = [System.Collections.Generic.Dictionary[string,string]]::new()
    $verifyBody['client_id'] = $clientId
    $verifyBody['client_secret'] = [string]$clientDefinition.secret
    $verifyBody['grant_type'] = 'client_credentials'
    try {
      $null = Invoke-RestMethod -Method POST `
        -Uri "$KeycloakBaseUrl/realms/$([uri]::EscapeDataString($realmName))/protocol/openid-connect/token" `
        -ContentType 'application/x-www-form-urlencoded' -Body $verifyBody -ErrorAction Stop
      Write-Host "Verified client secret '$clientId'."
    } catch {
      Write-Warning "Client '$clientId' was configured, but its secret could not be verified. Check the backend KEYCLOAK_ADMIN_CLIENT_SECRET and rerun the script."
    }
  }
}

# The backend admin client must be allowed to create users and assign realm roles.
# Keycloak issues a token for a service account even when these management roles
# are missing, so explicitly configure them and fail loudly if they are absent.
$adminClient = Invoke-Keycloak -Method GET `
  -Uri "$realmUri/clients?clientId=$([uri]::EscapeDataString($adminClientId))" `
  -Token $adminToken | Select-Object -First 1
if (-not $adminClient -or -not $adminClient.id) {
  throw "Admin client '$adminClientId' was not found after import."
}
$serviceAccountUser = Invoke-Keycloak -Method GET `
  -Uri "$realmUri/clients/$($adminClient.id)/service-account-user" `
  -Token $adminToken
$managementClient = Invoke-Keycloak -Method GET `
  -Uri "$realmUri/clients?clientId=realm-management" `
  -Token $adminToken | Select-Object -First 1
if (-not $managementClient -or -not $managementClient.id) {
  throw 'Keycloak realm-management client was not found.'
}

foreach ($managementRoleName in @('manage-users', 'view-users', 'query-users', 'view-realm')) {
  $managementRole = Invoke-Keycloak -Method GET `
    -Uri "$realmUri/clients/$($managementClient.id)/roles/$([uri]::EscapeDataString($managementRoleName))" `
    -Token $adminToken -AllowNotFound
  if (-not $managementRole) {
    throw "Keycloak management role '$managementRoleName' was not found."
  }
  $roleMappingJson = ConvertTo-Json -InputObject @($managementRole) -Depth 20 -Compress
  Invoke-RestMethod -Method POST `
    -Uri "$realmUri/users/$($serviceAccountUser.id)/role-mappings/clients/$($managementClient.id)" `
    -Headers @{ Authorization = "Bearer $adminToken" } `
    -ContentType 'application/json' -Body $roleMappingJson -ErrorAction Stop | Out-Null
  Write-Host "Granted service-account role '$managementRoleName'."
}

# The backend registration DTO allows email to be omitted. Keycloak 26's
# default user profile marks email as required for the user role, which makes
# password-grant login fail with "Account is not fully set up". Keep email
# optional to match the backend contract.
$userProfileUri = "$realmUri/users/profile"
$userProfile = Invoke-Keycloak -Method GET -Uri $userProfileUri -Token $adminToken
$emailAttribute = @($userProfile.attributes) | Where-Object { $_.name -eq 'email' } | Select-Object -First 1
if ($emailAttribute -and $emailAttribute.PSObject.Properties['required']) {
  $emailAttribute.PSObject.Properties.Remove('required')
  Invoke-Keycloak -Method PUT -Uri $userProfileUri -Token $adminToken -Body $userProfile | Out-Null
  Write-Host 'Made user-profile email optional.'
}

Write-Host "Realm import completed: '$realmName'."
Write-Host "Check: $KeycloakBaseUrl/realms/$realmName/.well-known/openid-configuration"

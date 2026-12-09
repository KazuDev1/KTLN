param(
    [Parameter(Position = 0)]
    [string]$Action = ''
)

$ErrorActionPreference = 'Stop'
try { & "$env:SystemRoot\System32\chcp.com" 65001 | Out-Null } catch {}
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ComposeFile = Join-Path $Root 'backend\docker-compose.yml'
$BackendEnvPath = Join-Path $Root 'backend\.env'
$HasWt = $null -ne (Get-Command wt.exe -ErrorAction SilentlyContinue)

$Services = @(
    [ordered]@{
        Id      = 1
        Name    = 'MongoDB (Docker)'
        Port    = 27017
        Dir     = $Root
        Type    = 'docker'
    },
    [ordered]@{
        Id      = 2
        Name    = 'Credit Scoring AI'
        Port    = 8001
        Dir     = (Join-Path $Root 'credit_scoring_api')
        Type    = 'process'
        Command = '.\.venv\Scripts\python.exe -m uvicorn src.main:app --host 127.0.0.1 --port 8001'
    },
    [ordered]@{
        Id      = 3
        Name    = 'Blockchain Gateway'
        Port    = 8088
        Dir     = (Join-Path $Root 'blockchain\gateway')
        Type    = 'process'
        Command = 'npm run serve'
    },
    [ordered]@{
        Id      = 4
        Name    = 'Backend (NestJS)'
        Port    = 3000
        Dir     = (Join-Path $Root 'backend')
        Type    = 'process'
        Command = 'npm run start:dev'
    },
    [ordered]@{
        Id      = 5
        Name    = 'Admin Portal (NextJS)'
        Port    = 3001
        Dir     = (Join-Path $Root 'admin-portal')
        Type    = 'process'
        Command = 'npm run dev'
    },
    [ordered]@{
        Id      = 6
        Name    = 'Mobile (Expo)'
        Port    = 8081
        Dir     = (Join-Path $Root 'mobile')
        Type    = 'process'
        Command = 'npm start'
    }
)

function Get-ServiceById {
    param([int]$Id)
    return $Services | Where-Object { $_.Id -eq $Id } | Select-Object -First 1
}

function Test-PortOpen {
    param(
        [int]$Port,
        [int]$TimeoutMs = 250
    )
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Wait-ForPort {
    param(
        [int]$Port,
        [int]$TimeoutSeconds = 20
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-PortOpen -Port $Port) {
            return $true
        }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Get-BackendEnvValue {
    param([string]$Key)
    if (-not (Test-Path $BackendEnvPath)) { return $null }
    $line = Get-Content $BackendEnvPath -Encoding UTF8 |
        Where-Object { $_ -match "^$Key=(.*)$" } |
        Select-Object -First 1
    if ($line -and $line -match "^$Key=(.*)$") {
        return $Matches[1].Trim().Trim('"').Trim("'")
    }
    return $null
}

function Show-StatusTable {
    Write-Host ''
    Write-Host '================ KLTN DEV LAUNCHER ================' -ForegroundColor Cyan
    foreach ($svc in $Services) {
        $isUp = Test-PortOpen -Port $svc.Port
        $statusText = if ($isUp) { '[UP]' } else { '[DOWN]' }
        $color = if ($isUp) { 'Green' } else { 'DarkGray' }
        $left = ('  [{0}] {1,-23} :{2,-5}' -f $svc.Id, $svc.Name, $svc.Port)
        Write-Host -NoNewline $left
        Write-Host ('  {0}' -f $statusText) -ForegroundColor $color
    }
    Write-Host '---------------------------------------------------' -ForegroundColor DarkCyan
}

function Show-Menu {
    Show-StatusTable
    Write-Host '  [1..6] Chay le 1 hoac nhieu service (VD: 2,4,5)'
    Write-Host '  [7] Reset & Seed toan bo DB (co xac nhan)'
    Write-Host '  [A] Start ALL (1 -> 2,3 -> 4 -> 5,6)'
    Write-Host '  [W] Start Web Stack (1 -> 2,3 -> 4 -> 5)'
    Write-Host '  [M] Start Mobile Stack (1 -> 2,3 -> 4 -> 6)'
    Write-Host '  [S] Stop service (tat tat ca hoac chon ID)'
    Write-Host '  [R] Refresh trang thai    |    [0] Thoat'
    Write-Host '===================================================' -ForegroundColor Cyan
}

function Start-ServiceById {
    param([int]$Id)
    $svc = Get-ServiceById -Id $Id
    if (-not $svc) {
        Write-Host "Khong tim thay service ID: $Id" -ForegroundColor Red
        return
    }

    if (Test-PortOpen -Port $svc.Port) {
        Write-Host ("[SKIP] {0} (:{1}) dang chay san." -f $svc.Name, $svc.Port) -ForegroundColor Yellow
        return
    }

    if ($svc.Type -eq 'docker') {
        if (-not (Test-Path $ComposeFile)) {
            Write-Host "Khong tim thay docker-compose.yml tai $ComposeFile" -ForegroundColor Red
            return
        }
        Write-Host ("[START] {0} (docker compose up -d mongo mongo-init)..." -f $svc.Name) -ForegroundColor Cyan
        & docker compose -f $ComposeFile up -d mongo mongo-init
        if ($LASTEXITCODE -ne 0) {
            Write-Host "[ERR] Khoi dong MongoDB that bai (exit $LASTEXITCODE)." -ForegroundColor Red
            return
        }
        Write-Host "Dang cho MongoDB mo cong :$($svc.Port)..." -ForegroundColor DarkGray
        if (Wait-ForPort -Port $svc.Port -TimeoutSeconds 20) {
            Write-Host "[OK] MongoDB da san sang tren cong :$($svc.Port)." -ForegroundColor Green
        } else {
            Write-Host "[WARN] Qua 20s chua thay cong :$($svc.Port) mo." -ForegroundColor Yellow
        }
        return
    }

    if (-not (Test-Path $svc.Dir)) {
        Write-Host "Khong tim thay thu muc: $($svc.Dir)" -ForegroundColor Red
        return
    }

    $title = "KLTN - $($svc.Name) :$($svc.Port)"
    $envSetup = ''
    if ($svc.Id -eq 2) {
        if (-not $env:CREDIT_SCORING_INTERNAL_API_KEY) {
            $apiKey = Get-BackendEnvValue -Key 'CREDIT_SCORING_INTERNAL_API_KEY'
            if ($apiKey) {
                $escapedKey = $apiKey -replace "'", "''"
                $envSetup = "`$env:CREDIT_SCORING_INTERNAL_API_KEY = '$escapedKey'; "
            }
        }
        $venvPython = Join-Path $svc.Dir '.venv\Scripts\python.exe'
        if (-not (Test-Path $venvPython)) {
            Write-Host "[WARN] Khong thay .venv tai $venvPython" -ForegroundColor Yellow
        }
    }

    $escapedTitle = $title -replace "'", "''"
    $escapedDir = $svc.Dir -replace "'", "''"
    $psCmd = "`$Host.UI.RawUI.WindowTitle = '$escapedTitle'; Set-Location -LiteralPath '$escapedDir'; $envSetup$($svc.Command)"
    $encodedCmd = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($psCmd))

    Write-Host ("[START] {0} (:{1})..." -f $svc.Name, $svc.Port) -ForegroundColor Green
    if ($HasWt) {
        Start-Process -FilePath 'wt.exe' -ArgumentList @(
            '-w', '0', 'new-tab', '--title', $title, '-d', $svc.Dir,
            'powershell.exe', '-NoProfile', '-NoExit', '-EncodedCommand', $encodedCmd
        ) | Out-Null
    } else {
        Start-Process -FilePath 'powershell.exe' -WorkingDirectory $svc.Dir -ArgumentList @(
            '-NoProfile', '-NoExit', '-EncodedCommand', $encodedCmd
        ) | Out-Null
    }
}

function Start-ServicePreset {
    param([ValidateSet('all', 'web', 'mobile')][string]$Preset)

    Start-ServiceById -Id 1
    if (-not (Test-PortOpen -Port 27017)) {
        Write-Host '[WARN] MongoDB chua len tren :27017, van tiep tuc bat cac service con lai.' -ForegroundColor Yellow
    }

    Start-ServiceById -Id 2
    Start-ServiceById -Id 3
    Start-Sleep -Seconds 1
    Start-ServiceById -Id 4

    if ($Preset -eq 'all') {
        Start-ServiceById -Id 5
        Start-ServiceById -Id 6
    } elseif ($Preset -eq 'web') {
        Start-ServiceById -Id 5
    } elseif ($Preset -eq 'mobile') {
        Start-ServiceById -Id 6
    }
}

function Stop-ServiceById {
    param([int]$Id)
    $svc = Get-ServiceById -Id $Id
    if (-not $svc) {
        Write-Host "Khong tim thay service ID: $Id" -ForegroundColor Red
        return
    }

    if ($svc.Type -eq 'docker') {
        Write-Host "[STOP] Dang dung MongoDB container..." -ForegroundColor Yellow
        & docker compose -f $ComposeFile stop mongo
        return
    }

    $conns = Get-NetTCPConnection -LocalPort $svc.Port -State Listen -ErrorAction SilentlyContinue
    if (-not $conns) {
        Write-Host ("[SKIP] {0} (:{1}) dang tat." -f $svc.Name, $svc.Port) -ForegroundColor DarkGray
        return
    }

    $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($procId in $pids) {
        if ($procId -gt 0) {
            Write-Host ("[STOP] Dung {0} (:{1}, PID {2})..." -f $svc.Name, $svc.Port, $procId) -ForegroundColor Yellow
            & taskkill /PID $procId /T /F | Out-Null
        }
    }
}

function Parse-IdList {
    param([string]$Text)
    $ids = @()
    foreach ($part in ($Text -split '[,\s]+')) {
        $trimmed = $part.Trim()
        if ($trimmed -match '^[1-6]$') {
            $id = [int]$trimmed
            if ($ids -notcontains $id) { $ids += $id }
        } elseif ($trimmed -ne '') {
            return $null
        }
    }
    return $ids
}

function Invoke-StopFlow {
    param([string]$Target = '')
    if ([string]::IsNullOrWhiteSpace($Target)) {
        $Target = Read-Host 'Nhap ID can tat (VD: 4,5) hoac "A" de tat cac app service [2..6]'
    }
    if ([string]::IsNullOrWhiteSpace($Target)) { return }

    if ($Target.Trim().ToUpper() -eq 'A' -or $Target.Trim().ToLower() -eq 'all') {
        foreach ($id in 6, 5, 4, 3, 2) {
            Stop-ServiceById -Id $id
        }
        return
    }

    $ids = Parse-IdList -Text $Target
    if (-not $ids -or $ids.Count -eq 0) {
        Write-Host 'Lua chon khong hop le. Chi nhap so tu 1..6 hoac A.' -ForegroundColor Red
        return
    }
    foreach ($id in $ids) {
        Stop-ServiceById -Id $id
    }
}

function Format-ElapsedTime {
    param([TimeSpan]$Elapsed)
    $totalSeconds = [Math]::Max(0, [int][Math]::Floor($Elapsed.TotalSeconds))
    $hours = [Math]::Floor($totalSeconds / 3600)
    $mins = [Math]::Floor(($totalSeconds % 3600) / 60)
    $secs = $totalSeconds % 60
    if ($hours -gt 0) {
        return ('{0}h {1:D2}m {2:D2}s ({3:F1}s)' -f $hours, $mins, $secs, $Elapsed.TotalSeconds)
    }
    return ('{0}m {1:D2}s ({2:F1}s)' -f $mins, $secs, $Elapsed.TotalSeconds)
}

function Invoke-ResetAndSeed {
    $confirm = Read-Host 'CANH BAO: Thao tac nay se xoa & seed lai toan bo DB p2p_lending. Tiep tuc? (y/N)'
    if ($confirm.Trim().ToLower() -ne 'y') {
        Write-Host 'Da huy Reset & Seed DB.' -ForegroundColor Yellow
        return
    }
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    $prevSeedStartedAt = $env:SEED_ALL_STARTED_AT
    $env:SEED_ALL_STARTED_AT = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
    Push-Location $Root
    try {
        Write-Host '[1/2] Dang reset DB local...' -ForegroundColor Cyan
        & node (Join-Path $Root 'scripts\reset-local-db.cjs') '--confirm=p2p_lending'
        if ($LASTEXITCODE -ne 0) {
            $stopwatch.Stop()
            Write-Host ("[ERR] reset-local-db.cjs that bai (exit {0}) | Thoi gian da chay: {1}" -f $LASTEXITCODE, (Format-ElapsedTime $stopwatch.Elapsed)) -ForegroundColor Red
            return
        }
        Write-Host '[2/2] Dang seed toan bo du lieu...' -ForegroundColor Cyan
        & node (Join-Path $Root 'scripts\seed-all.cjs') '--apply'
        if ($LASTEXITCODE -ne 0) {
            $stopwatch.Stop()
            Write-Host ("[ERR] seed-all.cjs that bai (exit {0}) | Thoi gian da chay: {1}" -f $LASTEXITCODE, (Format-ElapsedTime $stopwatch.Elapsed)) -ForegroundColor Red
            return
        }
        $stopwatch.Stop()
        Write-Host ("[OK] Hoan tat Reset & Seed DB | Tong thoi gian thuc te: {0}" -f (Format-ElapsedTime $stopwatch.Elapsed)) -ForegroundColor Green
    } finally {
        if ($null -eq $prevSeedStartedAt) {
            Remove-Item Env:\SEED_ALL_STARTED_AT -ErrorAction SilentlyContinue
        } else {
            $env:SEED_ALL_STARTED_AT = $prevSeedStartedAt
        }
        Pop-Location
    }
}

if (-not [string]::IsNullOrWhiteSpace($Action)) {
    $norm = $Action.Trim().ToLower()
    switch ($norm) {
        'status' { Show-StatusTable; exit 0 }
        'all'    { Start-ServicePreset -Preset 'all'; Show-StatusTable; exit 0 }
        'web'    { Start-ServicePreset -Preset 'web'; Show-StatusTable; exit 0 }
        'mobile' { Start-ServicePreset -Preset 'mobile'; Show-StatusTable; exit 0 }
        'stop'   { Invoke-StopFlow -Target 'all'; Show-StatusTable; exit 0 }
        '7'      { Invoke-ResetAndSeed; exit 0 }
        'reset'  { Invoke-ResetAndSeed; exit 0 }
        default {
            $ids = Parse-IdList -Text $Action
            if ($ids -and $ids.Count -gt 0) {
                foreach ($id in $ids) { Start-ServiceById -Id $id }
                Show-StatusTable
                exit 0
            }
            Write-Host "Tham so khong hop le: '$Action'. Dung: all | web | mobile | status | stop | reset | 1..7 (VD: 2,4,5)" -ForegroundColor Red
            exit 1
        }
    }
}

while ($true) {
    Show-Menu
    $choice = Read-Host 'Chon thao tac'
    if ($null -eq $choice) { break }
    $trimmed = $choice.Trim()
    switch ($trimmed.ToUpper()) {
        '0' { Write-Host 'Tam biet!'; exit 0 }
        'Q' { Write-Host 'Tam biet!'; exit 0 }
        'R' { continue }
        'A' { Start-ServicePreset -Preset 'all' }
        'W' { Start-ServicePreset -Preset 'web' }
        'M' { Start-ServicePreset -Preset 'mobile' }
        'S' { Invoke-StopFlow }
        '7' { Invoke-ResetAndSeed }
        'D' { Invoke-ResetAndSeed }
        default {
            if ([string]::IsNullOrWhiteSpace($trimmed)) { continue }
            $ids = Parse-IdList -Text $trimmed
            if ($ids -and $ids.Count -gt 0) {
                foreach ($id in $ids) { Start-ServiceById -Id $id }
            } else {
                Write-Host "Lua chon khong hop le: '$trimmed'" -ForegroundColor Red
            }
        }
    }
}

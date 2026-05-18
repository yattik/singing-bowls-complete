# ============================================================
# start-share.ps1 - Share local servers via Cloudflare Tunnels
# ============================================================
# Run from: d:\WebDev\Singing bowls complete
#
# This script:
#   1. Starts the NestJS backend (port 3000)
#   2. Starts the Angular frontend (port 4200)
#   3. Creates Cloudflare tunnels for both ports
#   4. Auto-patches environment.ts with the backend tunnel URL
#   5. Restores environment.ts to localhost on exit
#
# Prerequisites: cloudflared (install: winget install Cloudflare.cloudflared)
# ============================================================

$ErrorActionPreference = "Continue"
$root = $PSScriptRoot

# --- Paths ---
$envFile       = Join-Path $root "Singing bowls website\src\environments\environment.ts"
$backendDir    = Join-Path $root "singing-bowls-backend"
$frontendDir   = Join-Path $root "Singing bowls website"

# --- Ensure cloudflared is installed ---
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
    Write-Host "cloudflared not found. Installing via winget..." -ForegroundColor Yellow
    winget install Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
    if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
        Write-Host "ERROR: cloudflared installation failed. Install manually from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/" -ForegroundColor Red
        exit 1
    }
}
Write-Host "cloudflared $(cloudflared --version)" -ForegroundColor DarkGray

# --- Save original environment.ts so we can restore it later ---
$originalEnv = Get-Content $envFile -Raw

function Restore-Environment {
    Write-Host "`nRestoring environment.ts to localhost..." -ForegroundColor Yellow
    Set-Content -Path $envFile -Value $originalEnv -NoNewline
    Write-Host "environment.ts restored." -ForegroundColor Green
}

# --- Helper: patch apiUrl in environment.ts ---
function Set-ApiUrl {
    param([string]$Url)
    $content = Get-Content $envFile -Raw
    $content = $content -replace "apiUrl:\s*'[^']*'", "apiUrl: '$Url'"
    Set-Content -Path $envFile -Value $content -NoNewline
}

# ============================================================
Write-Host ""
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  Singing Bowls - Cloudflare Tunnel Share Mode" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

# --- Step 1: Reset environment.ts to localhost first (clean start) ---
Set-ApiUrl "http://localhost:3000/api/v1"

# --- Step 2: Start Backend ---
Write-Host "[1/4] Starting Backend (NestJS) on port 3000..." -ForegroundColor Yellow
$backendJob = Start-Job -Name "SB_Backend" -ScriptBlock {
    Set-Location $using:backendDir
    npm run start:dev 2>&1
}

# --- Step 3: Start Backend Cloudflare tunnel ---
Write-Host "[2/4] Starting Cloudflare tunnel for Backend (port 3000)..." -ForegroundColor Yellow
$backendTunnelLog = Join-Path $env:TEMP "cf_backend_tunnel.log"
Remove-Item $backendTunnelLog -ErrorAction SilentlyContinue

$backendTunnelJob = Start-Job -Name "SB_BackendTunnel" -ScriptBlock {
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
    cloudflared tunnel --url http://localhost:3000 2>&1 | ForEach-Object {
        $_ | Out-File $using:backendTunnelLog -Append
        $_
    }
}

# --- Step 4: Wait for backend tunnel URL ---
Write-Host "  Waiting for backend tunnel URL..." -ForegroundColor DarkGray
$backendTunnelUrl = $null
$maxWait = 60
$waited = 0
while (-not $backendTunnelUrl -and $waited -lt $maxWait) {
    Start-Sleep -Seconds 2
    $waited += 2
    if (Test-Path $backendTunnelLog) {
        $logContent = Get-Content $backendTunnelLog -Raw -ErrorAction SilentlyContinue
        if ($logContent -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
            $backendTunnelUrl = $Matches[1]
        }
    }
}

if (-not $backendTunnelUrl) {
    Write-Host "ERROR: Could not get backend tunnel URL after ${maxWait}s." -ForegroundColor Red
    Write-Host "Check your internet connection and try again." -ForegroundColor Red
    Stop-Job -Name "SB_Backend","SB_BackendTunnel" -ErrorAction SilentlyContinue
    Remove-Job -Name "SB_Backend","SB_BackendTunnel" -Force -ErrorAction SilentlyContinue
    Restore-Environment
    exit 1
}

Write-Host "  Backend tunnel: $backendTunnelUrl" -ForegroundColor Green

# --- Step 5: Patch environment.ts with backend tunnel URL ---
Write-Host "[3/4] Patching environment.ts with tunnel URL..." -ForegroundColor Yellow
Set-ApiUrl "$backendTunnelUrl/api/v1"
Write-Host "  apiUrl -> $backendTunnelUrl/api/v1" -ForegroundColor Green

# --- Step 6: Start Frontend (Angular will pick up the updated environment.ts) ---
Write-Host "[4/4] Starting Frontend (Angular) on port 4200..." -ForegroundColor Yellow
$frontendJob = Start-Job -Name "SB_Frontend" -ScriptBlock {
    Set-Location $using:frontendDir
    npm start 2>&1
}

# --- Wait for frontend to be ready ---
Write-Host "  Waiting for Angular to build..." -ForegroundColor DarkGray
$waited = 0
while ($waited -lt 120) {
    Start-Sleep -Seconds 3
    $waited += 3
    $listening = netstat -ano 2>$null | Select-String ":4200 " | Select-String "LISTENING"
    if ($listening) {
        Write-Host "  Frontend ready on port 4200 (${waited}s)" -ForegroundColor Green
        break
    }
}

# --- Step 7: Start Frontend Cloudflare tunnel ---
Write-Host "  Starting Cloudflare tunnel for Frontend (port 4200)..." -ForegroundColor Yellow
$frontendTunnelLog = Join-Path $env:TEMP "cf_frontend_tunnel.log"
Remove-Item $frontendTunnelLog -ErrorAction SilentlyContinue

$frontendTunnelJob = Start-Job -Name "SB_FrontendTunnel" -ScriptBlock {
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
    cloudflared tunnel --url http://localhost:4200 2>&1 | ForEach-Object {
        $_ | Out-File $using:frontendTunnelLog -Append
        $_
    }
}

# --- Wait for frontend tunnel URL ---
$frontendTunnelUrl = $null
$waited = 0
while (-not $frontendTunnelUrl -and $waited -lt $maxWait) {
    Start-Sleep -Seconds 2
    $waited += 2
    if (Test-Path $frontendTunnelLog) {
        $logContent = Get-Content $frontendTunnelLog -Raw -ErrorAction SilentlyContinue
        if ($logContent -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
            $frontendTunnelUrl = $Matches[1]
        }
    }
}

if (-not $frontendTunnelUrl) {
    Write-Host "ERROR: Could not get frontend tunnel URL after ${maxWait}s." -ForegroundColor Red
    Stop-Job -Name "SB_Backend","SB_BackendTunnel","SB_Frontend","SB_FrontendTunnel" -ErrorAction SilentlyContinue
    Remove-Job -Name "SB_Backend","SB_BackendTunnel","SB_Frontend","SB_FrontendTunnel" -Force -ErrorAction SilentlyContinue
    Restore-Environment
    exit 1
}

# ============================================================
# All ready — show the shareable URLs
# ============================================================
Write-Host ""
Write-Host "========================================================" -ForegroundColor Green
Write-Host "  All servers and tunnels are running!" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Green
Write-Host ""
Write-Host "  SHARE THIS URL WITH YOUR TESTER:" -ForegroundColor White
Write-Host ""
Write-Host "    $frontendTunnelUrl" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Backend API tunnel:" -ForegroundColor DarkGray
Write-Host "    $backendTunnelUrl" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  Local servers:" -ForegroundColor DarkGray
Write-Host "    Backend  -> http://localhost:3000" -ForegroundColor DarkGray
Write-Host "    Frontend -> http://localhost:4200" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  Press Ctrl+C to stop everything and restore dev config." -ForegroundColor Yellow
Write-Host ""

# ============================================================
# Also copy the URL to clipboard for convenience
# ============================================================
try {
    Set-Clipboard -Value $frontendTunnelUrl
    Write-Host "  (URL copied to clipboard!)" -ForegroundColor Green
} catch {
    # Clipboard may not be available in all contexts
}

# ============================================================
# Stream output from all jobs until Ctrl+C
# Show URL reminder every 2 minutes, or type 'u' + Enter
# ============================================================
Write-Host "  TIP: Type 'u' + Enter anytime to see the URLs again." -ForegroundColor DarkGray
Write-Host ""

$urlReminderInterval = 120  # seconds
$lastUrlReminder = Get-Date

function Show-Urls {
    Write-Host ""
    Write-Host "  ========================================" -ForegroundColor Green
    Write-Host "  SHARE URL:  $frontendTunnelUrl" -ForegroundColor Cyan
    Write-Host "  BACKEND:    $backendTunnelUrl" -ForegroundColor DarkGray
    Write-Host "  ========================================" -ForegroundColor Green
    Write-Host ""
}

try {
    while ($true) {
        # Check if user typed 'u' to show URLs
        if ([Console]::KeyAvailable) {
            $key = [Console]::ReadKey($true)
            if ($key.KeyChar -eq 'u' -or $key.KeyChar -eq 'U') {
                Show-Urls
                $lastUrlReminder = Get-Date
            }
        }

        foreach ($jobInfo in @(
            @{ Job = $backendJob;        Label = "Backend "; Color = "Magenta" },
            @{ Job = $frontendJob;       Label = "Frontend"; Color = "Cyan" },
            @{ Job = $backendTunnelJob;  Label = "BkTunnel"; Color = "DarkYellow" },
            @{ Job = $frontendTunnelJob; Label = "FeTunnel"; Color = "DarkCyan" }
        )) {
            $output = Receive-Job -Job $jobInfo.Job -ErrorAction SilentlyContinue
            if ($output) {
                $output | ForEach-Object {
                    Write-Host "[$($jobInfo.Label)] $_" -ForegroundColor $jobInfo.Color
                }
            }

            if ($jobInfo.Job.State -eq 'Failed') {
                Write-Host "[$($jobInfo.Label)] JOB FAILED!" -ForegroundColor Red
                Receive-Job -Job $jobInfo.Job -ErrorAction SilentlyContinue | ForEach-Object {
                    Write-Host $_ -ForegroundColor Red
                }
            }
        }

        # Periodic URL reminder
        $elapsed = (Get-Date) - $lastUrlReminder
        if ($elapsed.TotalSeconds -ge $urlReminderInterval) {
            Show-Urls
            $lastUrlReminder = Get-Date
        }

        Start-Sleep -Milliseconds 500
    }
}
finally {
    # ============================================================
    # Cleanup: stop everything and restore environment.ts
    # ============================================================
    Write-Host ""
    Write-Host "Stopping all servers and tunnels..." -ForegroundColor Yellow

    $allJobs = @("SB_Backend", "SB_Frontend", "SB_BackendTunnel", "SB_FrontendTunnel")
    foreach ($name in $allJobs) {
        Stop-Job   -Name $name -ErrorAction SilentlyContinue
        Remove-Job -Name $name -Force -ErrorAction SilentlyContinue
    }

    # Kill any orphan cloudflared processes
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

    # Restore environment.ts to localhost
    Restore-Environment

    # Clean up temp log files
    Remove-Item $backendTunnelLog  -ErrorAction SilentlyContinue
    Remove-Item $frontendTunnelLog -ErrorAction SilentlyContinue

    Write-Host "All stopped. Environment restored to dev mode." -ForegroundColor Green
}

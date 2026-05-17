# ============================================================
# start-all.ps1 - Start servers in LOCAL DEV mode
# ============================================================
# Run from: d:\WebDev\Singing bowls complete
#
# This script:
#   1. Resets environment.ts to use localhost (dev mode)
#   2. Starts NestJS backend on port 3000
#   3. Starts Angular frontend on port 4200
#
# For sharing with remote testers, use start-share.ps1 instead.
# ============================================================

$ErrorActionPreference = "Continue"
$root = $PSScriptRoot

# --- Paths ---
$envFile     = Join-Path $root "Singing bowls website\src\environments\environment.ts"
$backendDir  = Join-Path $root "singing-bowls-backend"
$frontendDir = Join-Path $root "Singing bowls website"

# --- Kill any existing processes on ports 3000 and 4200 ---
Write-Host "Checking for processes on ports 3000 and 4200..." -ForegroundColor DarkGray
foreach ($port in @(3000, 4200)) {
    $connections = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
    if ($connections) {
        $pids = $connections | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($pid in $pids) {
            if ($pid -ne 0) {
                Write-Host "  Killing process $pid on port $port" -ForegroundColor DarkGray
                Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
            }
        }
        Start-Sleep -Seconds 1
    }
}

# --- Ensure environment.ts uses localhost (dev mode) ---
Write-Host "Ensuring dev mode configuration..." -ForegroundColor DarkGray
$envContent = Get-Content $envFile -Raw
$envContent = $envContent -replace "apiUrl:\s*'[^']*'", "apiUrl: 'http://localhost:3000/api/v1'"
Set-Content -Path $envFile -Value $envContent -NoNewline
Write-Host "  apiUrl -> http://localhost:3000/api/v1" -ForegroundColor DarkGray

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Starting Singing Bowls (Dev Mode)" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Start Backend (NestJS) as a background job
Write-Host "[1/2] Starting Backend (NestJS) server..." -ForegroundColor Yellow
$backend = Start-Job -Name "SB_Dev_Backend" -ScriptBlock {
    Set-Location $using:backendDir
    npm run start:dev 2>&1
}

# Start Frontend (Angular) as a background job
Write-Host "[2/2] Starting Frontend (Angular) server..." -ForegroundColor Yellow
$frontend = Start-Job -Name "SB_Dev_Frontend" -ScriptBlock {
    Set-Location $using:frontendDir
    npm start 2>&1
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "  Both servers are starting!" -ForegroundColor Green
Write-Host "  Backend  -> http://localhost:3000" -ForegroundColor Green
Write-Host "  Frontend -> http://localhost:4200" -ForegroundColor Green
Write-Host "  API Docs -> http://localhost:3000/api/docs" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Press Ctrl+C to stop both servers." -ForegroundColor Gray
Write-Host "To share with remote testers, use: .\start-share.ps1" -ForegroundColor DarkGray
Write-Host ""

# Stream output from both jobs until user presses Ctrl+C
try {
    while ($true) {
        # Receive and display output from backend
        $backendOutput = Receive-Job -Job $backend -ErrorAction SilentlyContinue
        if ($backendOutput) {
            $backendOutput | ForEach-Object { Write-Host "[Backend]  $_" -ForegroundColor Magenta }
        }

        # Receive and display output from frontend
        $frontendOutput = Receive-Job -Job $frontend -ErrorAction SilentlyContinue
        if ($frontendOutput) {
            $frontendOutput | ForEach-Object { Write-Host "[Frontend] $_" -ForegroundColor Cyan }
        }

        # Check if either job has failed
        if ($backend.State -eq 'Failed') {
            Write-Host "Backend job failed!" -ForegroundColor Red
            Receive-Job -Job $backend -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ -ForegroundColor Red }
        }
        if ($frontend.State -eq 'Failed') {
            Write-Host "Frontend job failed!" -ForegroundColor Red
            Receive-Job -Job $frontend -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ -ForegroundColor Red }
        }

        Start-Sleep -Milliseconds 500
    }
}
finally {
    # Cleanup: stop and remove both jobs
    Write-Host ""
    Write-Host "Stopping servers..." -ForegroundColor Yellow
    Stop-Job -Name "SB_Dev_Backend","SB_Dev_Frontend" -ErrorAction SilentlyContinue
    Remove-Job -Name "SB_Dev_Backend","SB_Dev_Frontend" -Force -ErrorAction SilentlyContinue
    Write-Host "Both servers stopped." -ForegroundColor Green
}

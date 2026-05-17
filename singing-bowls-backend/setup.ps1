# AUMSHOP Backend - Quick Start Script
# Run this script after installing Node.js to setup the project

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host "🚀 AUMSHOP Backend Setup" -ForegroundColor Green
Write-Host "=========================" -ForegroundColor Green
Write-Host ""

# Check Node.js
Write-Host "Checking Node.js installation..." -ForegroundColor Yellow
try {
    $nodeVersion = node --version
    Write-Host "✅ Node.js version: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Node.js not found! Please install Node.js from https://nodejs.org/" -ForegroundColor Red
    exit 1
}

# Check npm
try {
    $npmVersion = npm --version
    Write-Host "✅ npm version: $npmVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ npm not found!" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Step 1: Installing dependencies..." -ForegroundColor Yellow
Write-Host "(This may take 3-5 minutes)" -ForegroundColor Gray
npm install

if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Dependencies installed successfully!" -ForegroundColor Green
} else {
    Write-Host "❌ Failed to install dependencies" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Step 2: Setting up environment file..." -ForegroundColor Yellow
if (-Not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "✅ Created .env file from template" -ForegroundColor Green
    Write-Host "⚠️  Please edit .env with your database credentials" -ForegroundColor Yellow
} else {
    Write-Host "ℹ️  .env file already exists" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "Step 3: Checking PostgreSQL..." -ForegroundColor Yellow
$pgRunning = $false
try {
    $pgProcess = Get-Process postgres -ErrorAction SilentlyContinue
    if ($pgProcess) {
        Write-Host "✅ PostgreSQL is running" -ForegroundColor Green
        $pgRunning = $true
    }
} catch {
    # PostgreSQL not running
}

if (-Not $pgRunning) {
    Write-Host "⚠️  PostgreSQL not detected" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Option 1: Install PostgreSQL locally" -ForegroundColor Cyan
    Write-Host "  Download from: https://www.postgresql.org/download/windows/" -ForegroundColor Gray
    Write-Host ""
    Write-Host "Option 2: Use Docker (recommended)" -ForegroundColor Cyan
    Write-Host "  Run this command:" -ForegroundColor Gray
    Write-Host '  docker run --name singing-bowls-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=singing_bowls_db -p 5432:5432 -d postgres:15' -ForegroundColor Gray
}

Write-Host ""
Write-Host "=========================" -ForegroundColor Green
Write-Host "✅ Setup Complete!" -ForegroundColor Green
Write-Host "=========================" -ForegroundColor Green
Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "1. Edit .env file with your database credentials" -ForegroundColor White
Write-Host "2. Make sure PostgreSQL is running" -ForegroundColor White
Write-Host "3. Run: npm run start:dev" -ForegroundColor White
Write-Host "4. Visit: http://localhost:3000/api/docs" -ForegroundColor White
Write-Host ""
Write-Host "📚 Documentation:" -ForegroundColor Cyan
Write-Host "  - README.md - Quick overview" -ForegroundColor Gray
Write-Host "  - docs/SETUP_GUIDE.md - Detailed setup instructions" -ForegroundColor Gray
Write-Host "  - docs/IMPLEMENTATION_SUMMARY.md - Complete feature list" -ForegroundColor Gray
Write-Host ""
Write-Host "Need help? Check docs/SETUP_GUIDE.md for troubleshooting!" -ForegroundColor Cyan

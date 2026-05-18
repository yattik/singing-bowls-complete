# AUMSHOP Backend Startup Script
# Run this script to start the backend server

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host "🚀 Starting AUMSHOP Backend..." -ForegroundColor Green
Write-Host ""

# Check if Docker is running
Write-Host "📦 Checking Docker..." -ForegroundColor Yellow
$dockerRunning = docker ps 2>$null
if (!$dockerRunning) {
    Write-Host "❌ Docker is not running. Please start Docker Desktop first." -ForegroundColor Red
    exit 1
}

# Check if PostgreSQL container is running
Write-Host "🗄️  Checking PostgreSQL..." -ForegroundColor Yellow
$postgresRunning = docker ps | Select-String "singing-bowls-postgres"
if (!$postgresRunning) {
    Write-Host "   Starting PostgreSQL container..." -ForegroundColor Cyan
    docker start singing-bowls-postgres 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "   Creating new PostgreSQL container..." -ForegroundColor Cyan
        docker run --name singing-bowls-postgres `
            -e POSTGRES_PASSWORD=postgres `
            -e POSTGRES_DB=singing_bowls_db `
            -p 5432:5432 `
            -d postgres:15
    }
    Start-Sleep -Seconds 3
}
Write-Host "   ✅ PostgreSQL is running" -ForegroundColor Green

# Check if node_modules exists
if (!(Test-Path "node_modules")) {
    Write-Host "📚 Installing dependencies..." -ForegroundColor Yellow
    npm install
}

# Start the server
Write-Host ""
Write-Host "🚀 Starting NestJS server..." -ForegroundColor Green
Write-Host "   API: http://localhost:3000/api/v1" -ForegroundColor Cyan
Write-Host "   Docs: http://localhost:3000/api/docs" -ForegroundColor Cyan
Write-Host ""
Write-Host "Press Ctrl+C to stop the server" -ForegroundColor Gray
Write-Host ""

npm run start:dev

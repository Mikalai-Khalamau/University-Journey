@echo off
setlocal
cd /d "%~dp0"

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker Desktop is not running. Start Docker Desktop and run start.bat again.
  pause
  exit /b 1
)

docker compose up -d --build
if errorlevel 1 (
  echo Could not start the app. Check Docker Desktop and your internet connection.
  pause
  exit /b 1
)

echo Waiting for the website to become ready...
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$deadline = (Get-Date).AddMinutes(5); do { try { $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:5173/' -TimeoutSec 3; if ($response.StatusCode -eq 200) { Start-Process 'http://localhost:5173/'; exit 0 } } catch { }; Start-Sleep -Seconds 2 } while ((Get-Date) -lt $deadline); Write-Error 'The website did not become ready in 5 minutes. Run docker compose logs app to see the error.'; exit 1"
if errorlevel 1 (
  echo Startup failed. Run "docker compose logs app" from this folder to see details.
  pause
  exit /b 1
)

@echo off
setlocal
cd /d "%~dp0"
docker compose stop
if errorlevel 1 (
  echo Could not stop the app. Is Docker Desktop running?
  pause
  exit /b 1
)
echo App stopped. Its data is preserved for the next launch.

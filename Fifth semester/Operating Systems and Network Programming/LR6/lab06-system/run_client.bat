@echo off
rem Starts the client through the launcher (interactive menu; any arguments are passed on).
cd /d "%~dp0"
if not exist bin\s113_launcher.exe (
  echo bin\s113_launcher.exe not found. Build first: build_msvc.bat or build_mingw.bat
  exit /b 1
)
if "%~1"=="" (
  bin\s113_launcher.exe
) else (
  bin\s113_launcher.exe -- %*
)
exit /b %errorlevel%

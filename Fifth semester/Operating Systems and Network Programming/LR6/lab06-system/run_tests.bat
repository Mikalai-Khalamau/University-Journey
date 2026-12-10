@echo off
rem Unit tests of the DLL + self-check of the client.
cd /d "%~dp0"
if not exist bin\test_s113math.exe (
  echo Build first: build_msvc.bat or build_mingw.bat
  exit /b 1
)
set RC=0
echo ===== 1. unit tests: bin\test_s113math.exe =====
bin\test_s113math.exe || set RC=1
echo.
echo ===== 2. client self-check: s113_client.exe --mode verify =====
bin\s113_client.exe --mode verify --out data\results || set RC=1
echo.
if %RC%==0 (echo ALL TESTS PASSED) else (echo SOME TESTS FAILED)
exit /b %RC%

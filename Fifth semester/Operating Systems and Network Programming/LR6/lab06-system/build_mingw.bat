@echo off
rem Build with MinGW-w64 (g++ must be in PATH, e.g. MSYS2 UCRT64 or WinLibs). 64-bit toolchain recommended.
setlocal
cd /d "%~dp0"
where g++ >nul 2>nul
if errorlevel 1 (
  echo ERROR: g++ not found in PATH. Install MSYS2 ^(pacman -S mingw-w64-ucrt-x86_64-gcc^) or WinLibs and add it to PATH.
  exit /b 1
)
if not exist bin mkdir bin
if not exist bin\tests mkdir bin\tests

set "F=-std=c++17 -O2 -Wall -static-libgcc -static-libstdc++ -D__USE_MINGW_ANSI_STDIO=1"

echo [1/5] s113math.dll + libs113math.dll.a
g++ %F% -shared -o bin\s113math.dll src\dll\s113math.cpp -Wl,--out-implib,bin\libs113math.dll.a || goto :fail

echo [2/5] s113_client.exe (implicit linking with the import library)
g++ %F% -municode -Isrc\common -Isrc\client -o bin\s113_client.exe src\client\main.cpp src\client\config.cpp src\client\experiments.cpp src\client\export.cpp src\common\winutil.cpp bin\libs113math.dll.a || goto :fail

echo [3/5] s113_launcher.exe
g++ %F% -municode -Isrc\common -o bin\s113_launcher.exe src\launcher\launcher.cpp src\common\winutil.cpp || goto :fail

echo [4/5] test_s113math.exe
g++ %F% -o bin\test_s113math.exe tests\test_s113math.cpp bin\libs113math.dll.a || goto :fail

echo [5/5] s113math_broken.dll (test DLL without most exports)
g++ %F% -shared -o bin\tests\s113math_broken.dll tests\broken_dll\s113math_broken.cpp || goto :fail

echo.
echo BUILD OK. Files are in bin\ . Next: run_tests.bat, run_client.bat, run_experiments.bat
exit /b 0
:fail
echo.
echo BUILD FAILED.
exit /b 1

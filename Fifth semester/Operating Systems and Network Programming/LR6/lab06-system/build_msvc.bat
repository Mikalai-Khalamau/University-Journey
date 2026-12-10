@echo off
rem Build with Microsoft Visual C++ (Visual Studio 2019/2022, "Desktop development with C++").
rem Can be started from any prompt: the script finds Visual Studio itself.
setlocal
cd /d "%~dp0"

where cl >nul 2>nul
if not errorlevel 1 goto :have_cl
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" goto :no_vs
set "VSPATH="
for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSPATH=%%i"
if not defined VSPATH goto :no_vs
call "%VSPATH%\VC\Auxiliary\Build\vcvars64.bat" >nul
if errorlevel 1 goto :no_vs
:have_cl

if not exist bin mkdir bin
if not exist bin\tests mkdir bin\tests
if not exist build\msvc\dll mkdir build\msvc\dll
if not exist build\msvc\client mkdir build\msvc\client
if not exist build\msvc\launcher mkdir build\msvc\launcher
if not exist build\msvc\tests mkdir build\msvc\tests
if not exist build\msvc\broken mkdir build\msvc\broken

set "F=/nologo /EHsc /O2 /std:c++17 /utf-8 /MT /W3 /DNDEBUG"

echo [1/5] s113math.dll + s113math.lib
cl %F% /LD src\dll\s113math.cpp /Fobuild\msvc\dll\ /Febin\s113math.dll /link /IMPLIB:bin\s113math.lib || goto :fail

echo [2/5] s113_client.exe (implicit linking with s113math.lib)
cl %F% /Isrc\common /Isrc\client src\client\main.cpp src\client\config.cpp src\client\experiments.cpp src\client\export.cpp src\common\winutil.cpp bin\s113math.lib /Fobuild\msvc\client\ /Febin\s113_client.exe /link /SUBSYSTEM:CONSOLE || goto :fail

echo [3/5] s113_launcher.exe
cl %F% /Isrc\common src\launcher\launcher.cpp src\common\winutil.cpp /Fobuild\msvc\launcher\ /Febin\s113_launcher.exe /link /SUBSYSTEM:CONSOLE || goto :fail

echo [4/5] test_s113math.exe
cl %F% tests\test_s113math.cpp bin\s113math.lib /Fobuild\msvc\tests\ /Febin\test_s113math.exe || goto :fail

echo [5/5] s113math_broken.dll (test DLL without most exports)
cl %F% /LD tests\broken_dll\s113math_broken.cpp /Fobuild\msvc\broken\ /Febin\tests\s113math_broken.dll || goto :fail

echo.
echo BUILD OK. Files are in bin\ . Next: run_tests.bat, run_client.bat, run_experiments.bat
exit /b 0

:no_vs
echo ERROR: Visual Studio C++ tools were not found. Install "Desktop development with C++"
echo        or use build_mingw.bat (MinGW-w64 / MSYS2 UCRT64).
exit /b 1
:fail
echo.
echo BUILD FAILED.
exit /b 1

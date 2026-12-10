@echo off
rem Error-handling scenarios of the assignment (stage 2 of the defence):
rem   1. required DLL is missing            2. DLL has no required export function
rem   3. missing input file                 4. invalid input data
rem   5. invalid launch parameter           6. unwritable results folder
setlocal
cd /d "%~dp0"
if not exist bin\s113_client.exe (
  echo Build first: build_msvc.bat or build_mingw.bat
  exit /b 1
)
set "T=%TEMP%\s113_error_tests"
if exist "%T%" rmdir /s /q "%T%"
mkdir "%T%" || exit /b 1
copy /y bin\s113_client.exe "%T%\" >nul
copy /y bin\s113_launcher.exe "%T%\" >nul

echo ==== Scenario 1a: DLL missing, launcher checks first (expected exit code 10) ====
"%T%\s113_launcher.exe" -- --mode info
echo exit code: %errorlevel%
echo.
echo ==== Scenario 1b: DLL missing, client started anyway (--force): raw loader failure 0xC0000135 ====
"%T%\s113_launcher.exe" --force -- --mode info
echo exit code: %errorlevel%
echo.

echo ==== Scenario 2: DLL without required exports (loader error 0xC0000139) ====
if exist bin\tests\s113math_broken.dll (
  copy /y bin\tests\s113math_broken.dll "%T%\s113math.dll" >nul
  "%T%\s113_launcher.exe" --force -- --mode info
  echo exit code: %errorlevel%
) else (
  echo bin\tests\s113math_broken.dll not found - build first.
)
echo.

echo ==== Scenario 3: input file does not exist (expected exit code 3) ====
bin\s113_client.exe --mode array --input "%T%\no_such_file.txt"
echo exit code: %errorlevel%
echo.
echo ==== Scenario 4: invalid data in input file (expected exit code 2) ====
bin\s113_client.exe --mode array --input tests\data\bad_input.txt
echo exit code: %errorlevel%
echo.
echo ==== Scenario 4b: valid input file (expected exit code 0) ====
bin\s113_client.exe --mode array --input tests\data\good_input.txt
echo exit code: %errorlevel%
echo.
echo ==== Scenario 5: invalid launch parameters (expected exit code 2) ====
bin\s113_client.exe --mode bogus
echo exit code: %errorlevel%
bin\s113_client.exe --sizes 100,0,5
echo exit code: %errorlevel%
bin\s113_client.exe --runs abc
echo exit code: %errorlevel%
echo.
echo ==== Scenario 6: results folder cannot be created (expected exit code 3) ====
bin\s113_client.exe --mode verify --out "<invalid>"
echo exit code: %errorlevel%
echo.
rmdir /s /q "%T%" 2>nul
echo Done. Compare the exit codes with the expected values above.
exit /b 0

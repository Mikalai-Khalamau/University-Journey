@echo off
rem Builds graphs and tables from the newest run in data\results\Student_113 and opens the gallery.
rem   make_graphs.bat                 - newest run
rem   make_graphs.bat --run-dir DIR   - a specific Run_<id> folder
rem   make_graphs.bat --demo          - synthetic DEMO data (only to try the script)
setlocal
cd /d "%~dp0"
call _common.bat
if not defined PY (
  echo Python 3 was not found. Install it from https://www.python.org/downloads/ ^(tick "Add to PATH"^).
  exit /b 1
)
%PY% -c "import matplotlib, numpy" >nul 2>nul
if errorlevel 1 (
  echo Installing numpy and matplotlib ...
  %PY% -m pip install -r scripts\requirements.txt
  if errorlevel 1 (
    echo pip install failed. Install numpy and matplotlib manually.
    exit /b 1
  )
)
%PY% scripts\plot_results.py %*
if errorlevel 1 exit /b 1
if exist graphics\index.html start "" "graphics\index.html"
exit /b 0

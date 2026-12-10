@echo off
rem Runs all experiments (info + verify + bench), then the Python check and the graphs.
rem Extra arguments are passed to the client, e.g.:
rem   run_experiments.bat --sizes 500,5000,50000 --runs 5 --run-id teacher
setlocal
cd /d "%~dp0"
if not exist bin\s113_client.exe (
  echo Build first: build_msvc.bat or build_mingw.bat
  exit /b 1
)
bin\s113_client.exe --mode all %*
set RC=%errorlevel%
if not %RC%==0 (
  echo Client finished with code %RC% - graphs are not built.
  exit /b %RC%
)
call _common.bat
if not defined PY (
  echo Python not found: install Python 3 to build graphs ^(see README_GRAPHS.md^).
  exit /b 0
)
%PY% scripts\verify_with_python.py
call make_graphs.bat
exit /b 0

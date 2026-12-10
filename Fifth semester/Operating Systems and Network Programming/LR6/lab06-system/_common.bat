@echo off
rem Internal helper: finds Python (sets PY) - used by other .bat files.
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
exit /b 0

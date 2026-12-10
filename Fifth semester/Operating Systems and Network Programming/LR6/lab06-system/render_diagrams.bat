@echo off
rem Optional: re-renders diagrams\*.dot to diagrams\rendered\*.svg/png (needs Graphviz: https://graphviz.org/download/).
setlocal
cd /d "%~dp0diagrams"
where dot >nul 2>nul
if errorlevel 1 (
  echo Graphviz "dot" not found in PATH. Rendered files are already in diagrams\rendered\.
  exit /b 1
)
if not exist rendered mkdir rendered
dot -Tsvg architecture.dot -o rendered\architecture_graphviz.svg && dot -Tpng -Gdpi=130 architecture.dot -o rendered\architecture_graphviz.png
for %%n in (loading_sequence client_flow error_handling) do (
  dot -Tsvg %%n.dot -o rendered\%%n.svg
  dot -Tpng -Gdpi=110 %%n.dot -o rendered\%%n.png
)
cd /d "%~dp0"
call _common.bat
if defined PY %PY% scripts\build_gallery.py
echo Done.
exit /b 0

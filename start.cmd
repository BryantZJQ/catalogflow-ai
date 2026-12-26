@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
where uv >nul 2>&1
if errorlevel 1 (
  echo Install uv and Node.js 22.12 or newer, then restart. See README.md.
  goto fail
)
uv sync --frozen --inexact --no-dev --python 3.12
if errorlevel 1 goto fail
".venv\Scripts\python.exe" scripts\build_ui.py
if errorlevel 1 goto fail
if "%~1"=="" (
  ".venv\Scripts\python.exe" -m catalogflow --open
) else (
  ".venv\Scripts\python.exe" -m catalogflow %*
)
if errorlevel 1 goto fail
exit /b 0
:fail
echo CatalogFlow exited. Check the message above.
if "%~1"=="" pause
exit /b 1

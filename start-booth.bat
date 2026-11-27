@echo off
rem Double-click to start the tunnel and the server together.
title photo-booth
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [booth] Node.js is not installed. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo [booth] First run: installing packages...
  call npm install
  if errorlevel 1 (
    echo [booth] npm install failed.
    pause
    exit /b 1
  )
)

call npm run booth

echo.
echo [booth] Stopped. Press any key to close this window.
pause >nul

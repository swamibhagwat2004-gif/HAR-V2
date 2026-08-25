@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem Install Node.js LTS via PowerShell + winget if not already on PATH.
rem Right-click "Run as administrator" if winget reports an access error.

where node >nul 2>&1
if not errorlevel 1 (
    echo Node.js is already installed.
    echo.
    echo Version:
    node --version
    where npm >nul 2>&1
    if not errorlevel 1 (
        echo npm:
        call npm --version
    )
    echo.
    pause
    exit /b 0
)

where powershell >nul 2>&1
if errorlevel 1 (
    echo ERROR: PowerShell not found.
    pause
    exit /b 1
)

echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-nodejs.ps1"
set "EXITCODE=%errorlevel%"

echo.
if not "%EXITCODE%"=="0" pause
exit /b %EXITCODE%

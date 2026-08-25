@echo off
setlocal

echo ========================================
echo Human Activity Recognition - Install ^& Run
echo ========================================
echo.

echo [1/3] Checking for Node.js...
node -v >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js is not installed or not available in PATH.
    echo Install Node.js from: https://nodejs.org/
    pause
    exit /b 1
)
echo Node.js version:
node -v
echo.

echo [2/3] Installing dependencies...
call npm install
if errorlevel 1 (
    echo.
    echo ERROR: Dependency installation failed.
    pause
    exit /b 1
)
echo Dependencies installed successfully.
echo.

echo [3/3] Starting development server...
echo.
echo URL:
echo http://localhost:5173
echo.
echo A new terminal will open for Vite.
echo Press Ctrl+C in that terminal to stop the server.
echo.

start "HAR Dev Server" cmd /k "cd /d %~dp0 && npm run dev"

echo Waiting for server startup...
timeout /t 5 /nobreak >nul

echo Opening in Google Chrome...
start "" chrome "http://localhost:5173"
if errorlevel 1 (
    echo Chrome was not found in PATH. Opening in default browser instead...
    start "" "http://localhost:5173"
)

endlocal

@echo off
setlocal
title AI Workforce - Local Development

echo ==========================================
echo   AI Workforce - Local Run
echo   Development environment only
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed.
  echo Install Node.js 22 or newer, then run this file again.
  pause
  exit /b 1
)
for /f "tokens=1" %%v in ('node -p "Number(process.versions.node.split('.')[0])"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo ERROR: Node.js 22 or newer is required. Current version:
  node -v
  pause
  exit /b 1
)

where vercel >nul 2>nul
if errorlevel 1 (
  echo Installing Vercel CLI...
  call npm install -g vercel
  if errorlevel 1 goto failed
)

if not exist ".vercel\project.json" (
  echo Linking this folder to the existing ai-workforce-free project...
  call vercel link --yes --project ai-workforce-free --scope otpprovider
  if errorlevel 1 goto failed
)

echo.
echo Pulling DEVELOPMENT-only secrets. No production deployment will be made.
call vercel env pull .env.local --environment=development
if errorlevel 1 goto failed

findstr /x /c:".env.local" .gitignore >nul 2>nul
if errorlevel 1 echo .env.local>>.gitignore

echo.
echo Installing dependencies...
call npm install --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto failed

echo.
echo Starting local server at http://localhost:3000
echo Keep this window open while using the app.
echo Press Ctrl+C to stop.
call vercel dev --listen 3000
goto end

:failed
echo.
echo Local setup failed. Keep the error text and send it for diagnosis.
pause
exit /b 1

:end
endlocal

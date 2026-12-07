@echo off
setlocal enabledelayedexpansion
title Veriq All-in-One Setup

echo ==================================================
echo   Veriq All-in-One Windows Bootstrapper
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 20+ is required. Install from https://nodejs.org/ and re-run setup.bat
  pause
  exit /b 1
)

if not exist "package.json" (
  where git >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] package.json not found and git is not installed to clone the repository.
    pause
    exit /b 1
  )
  set "REPO_URL=https://github.com/apilbhandarimss/Veriq.git"
  set /p "CUSTOM_URL=GitHub repo URL [%REPO_URL%]: "
  if not "!CUSTOM_URL!"=="" set "REPO_URL=!CUSTOM_URL!"
  echo Cloning !REPO_URL! into Veriq...
  git clone "!REPO_URL!" Veriq
  if errorlevel 1 exit /b 1
  cd Veriq
) else (
  where git >nul 2>nul
  if not errorlevel 1 (
    if exist ".git" (
      set /p "DO_PULL=Pull latest changes from GitHub first? (y/N): "
      if /i "!DO_PULL!"=="y" git pull
    )
  )
)

node scripts/setup.mjs %*
if errorlevel 1 (
  echo.
  echo [ERROR] Setup failed. Review the output above.
  pause
  exit /b 1
)
endlocal

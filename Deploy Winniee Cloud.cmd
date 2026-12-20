@echo off
setlocal
title Deploy Winniee Cloud
cd /d "%~dp0"

echo This deploys CPU-only Modal functions and connects your existing Telegram bot.
echo Daily generation stays off until you send /resume in Telegram.
echo Modal compute credits can be exhausted; overage may be billed.
echo Set your Modal out-of-pocket spend limit to $0 before proceeding.
set /p "CONFIRM=Type DEPLOY after setting that limit: "
if /I not "%CONFIRM%"=="DEPLOY" (
  echo Cancelled. No deployment was run.
  exit /b 1
)

where py >nul 2>&1
if errorlevel 1 (
  echo Python launcher not found. Install Python 3.11 or newer, then retry.
  exit /b 1
)

py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3,11) else 1)"
if errorlevel 1 (
  echo Python 3.11 or newer is required.
  exit /b 1
)

py -3 -c "import modal" >nul 2>&1
if errorlevel 1 (
  echo Installing the Modal CLI...
  py -3 -m pip install --user modal
  if errorlevel 1 exit /b 1
)

py -3 -m modal setup
if errorlevel 1 exit /b 1
py -3 -m modal deploy tools/modal_cloud_pipeline.py
if errorlevel 1 exit /b 1
py -3 tools/cloud_sync.py --connect-bot
if errorlevel 1 exit /b 1

echo.
echo Deployment is complete. Check the preflight output above.
echo If ready, add product IDs with /shortlist, then enable with /resume.
echo Use /pause to stop daily drafts.
pause

@echo off
setlocal
title Winniee Cloud Review
cd /d "%~dp0"

py -3 -c "import modal" >nul 2>&1
if errorlevel 1 (
  echo Modal CLI is not installed or Python 3 is unavailable.
  echo Run "Deploy Winniee Cloud.cmd" first.
  pause
  exit /b 1
)

start "Winniee cloud sync" /min py -3 tools\cloud_sync.py --watch
npm run flow:studio

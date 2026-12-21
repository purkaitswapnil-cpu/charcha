@echo off
title Chrome for Google Flow ^& Flow Music (CDP :9222)
curl.exe -sf http://127.0.0.1:9222/json/version >nul 2>&1
if %ERRORLEVEL% EQU 0 (
  echo Chrome CDP is already running on http://127.0.0.1:9222 .
  exit /b 0
)
set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME_EXE%" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME_EXE%" set "CHROME_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME_EXE%" (
  echo Could not find Google Chrome. Set CHROMIUM in .env or install Chrome.
  pause
  exit /b 1
)
set "FLOW_PROFILE=%~dp0data\flow\chrome-cdp-profile"
if not exist "%FLOW_PROFILE%" mkdir "%FLOW_PROFILE%"
echo Launching Chrome with remote debugging on http://127.0.0.1:9222 ...
echo Sign into your Google account in both Google Flow and Google Flow Music tabs.
echo Keep this Chrome window open while running Charcha with FLOW_CDP_URL=http://127.0.0.1:9222 in .env.
start "" "%CHROME_EXE%" --remote-debugging-port=9222 --user-data-dir="%FLOW_PROFILE%" "https://flow.google.com/" "https://www.flowmusic.app/"

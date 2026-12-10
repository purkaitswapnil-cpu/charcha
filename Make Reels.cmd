@echo off
title Charcha reels
cd /d "%~dp0"
rem Starts Charcha if it isn't running, then opens the Reel studio and Google Flow in Chrome.
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing http://localhost:4848/api/reels/formats -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "Charcha" /min node server.mjs
  timeout /t 4 /nobreak >nul
)
start "" chrome "http://localhost:4848/reels/studio.html" "https://flow.google.com/"
if errorlevel 1 start "" "http://localhost:4848/reels/studio.html"

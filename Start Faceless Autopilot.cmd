@echo off
title Charcha — Automated Faceless Reels (Chrome CDP + 24/7 Bot)
cd /d "%~dp0"
echo Starting Chrome CDP (:9222) for Google Flow & Google Flow Music...
call "%~dp0Start Chrome for Flow.cmd"
echo Waiting 4 seconds for Chrome CDP to initialize...
timeout /t 4 /nobreak >nul
echo Starting Charcha Faceless Autopilot daemon (FLOW_DAILY_MODE=faceless)...
npm run flow
pause

@echo off
title Charcha — Automated Faceless Reels (Chrome CDP + 24/7 Bot)
cd /d "%~dp0"
echo Checking Chrome CDP (:9222) for Google Flow ^& Google Flow Music...
call "%~dp0Start Chrome for Flow.cmd"
timeout /t 3 /nobreak >nul
echo Starting Charcha Faceless Autopilot daemon (FLOW_DAILY_MODE=faceless)...
node lib/flow/daemon.mjs daemon
pause

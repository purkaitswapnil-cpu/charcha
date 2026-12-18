@echo off
title Charcha — Setup Flow Reel Bot
cd /d "%~dp0"
node lib/flow/daemon.mjs setup
pause

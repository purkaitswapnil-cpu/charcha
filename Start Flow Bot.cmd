@echo off
title Charcha — Google Flow Reel Bot (24/7)
cd /d "%~dp0"
node lib/flow/daemon.mjs daemon
if errorlevel 1 pause

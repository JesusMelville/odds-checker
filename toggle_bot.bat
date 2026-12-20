@echo off
title Odds Checker - Bot Switch
curl.exe -s -X POST http://localhost:3000/api/alerts/toggle
echo.
pause

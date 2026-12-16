@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-db.ps1"
echo.
pause

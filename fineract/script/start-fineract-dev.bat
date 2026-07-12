@echo off
setlocal

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-fineract-dev.ps1"
exit /b %ERRORLEVEL%

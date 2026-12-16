@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\backup.ps1" -Mode development
pause

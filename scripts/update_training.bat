@echo off
chcp 65001 >nul
cd /d "%~dp0.."
"C:\Users\Lenovo\AppData\Local\Programs\Python\Python313\python.exe" scripts\sync_garmin.py --pull --push
echo.
pause

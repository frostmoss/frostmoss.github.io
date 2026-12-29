@echo off
setlocal
chcp 65001 >nul
set "PYTHONIOENCODING=utf-8"
cd /d "%~dp0"

set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not exist "%PY_EXE%" set "PY_EXE=python"

"%PY_EXE%" "%~dp0scripts\sync_garmin.py" --pull --push
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
  echo [完成] 同步与推送成功。
) else (
  echo [失败] 执行出错（退出码 %EXIT_CODE%），请查看上方日志。
)
pause
exit /b %EXIT_CODE%

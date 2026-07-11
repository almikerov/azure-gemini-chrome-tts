@echo off
setlocal

cd /d "%~dp0"

echo.
echo === Pulling latest changes ===
git pull
if errorlevel 1 (
  echo.
  echo Git command failed.
) else (
  echo.
  echo Done.
)

echo.
pause

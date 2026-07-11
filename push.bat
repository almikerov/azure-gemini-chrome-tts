@echo off
setlocal

cd /d "%~dp0"

echo.
echo === Current changes ===
git status --short
if errorlevel 1 goto git_error

echo.
set /p COMMIT_MESSAGE=Commit name: 
if "%COMMIT_MESSAGE%"=="" (
  echo Commit name is required.
  goto done
)

git add -A
if errorlevel 1 goto git_error

git diff --cached --quiet
if not errorlevel 1 (
  echo.
  echo Nothing to commit.
  goto push
)

git commit -m "%COMMIT_MESSAGE%"
if errorlevel 1 goto git_error

:push
echo.
echo === Pushing ===
git rev-parse --abbrev-ref --symbolic-full-name @{u} >nul 2>nul
if errorlevel 1 (
  git push -u origin HEAD
) else (
  git push
)
if errorlevel 1 goto git_error

echo.
echo Done.
goto done

:git_error
echo.
echo Git command failed.

:done
echo.
pause

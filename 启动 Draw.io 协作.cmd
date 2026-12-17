@echo off
setlocal
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" (
  echo Microsoft Edge was not found. See README.md for Chrome setup.
  pause
  exit /b 1
)
start "" "%EDGE%" --user-data-dir="%~dp0.edge-user" --no-first-run --load-extension="%~dp0extension" --new-window "https://app.diagrams.net/?splash=0&local=1&offline=1&lang=zh"

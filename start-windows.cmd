@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (
  echo Node.js 22+ is required.
  pause
  exit /b 1
)
echo RoostRoom: open http://127.0.0.1:4196
node server.mjs
pause

@echo off
setlocal
cd /d "%~dp0"
where bun >nul 2>nul
if errorlevel 1 (
  echo Bun not found. Open Git Bash and check bun --version.
  pause
  exit /b 1
)
echo BBA Local: http://127.0.0.1:3131
echo SQLite: data\bba.sqlite
echo Demo data are synthetic. NO live Superset calls.
start "" "http://127.0.0.1:3131"
bun run start
pause

@echo off
setlocal
cd /d "%~dp0"
echo BBA / Amvera
echo 1. Preview only
echo 2. Generate new secrets
echo 3. Configure HTTPS address and key
echo 4. Send snapshot once
echo 5. Send every 15 minutes
choice /c 12345 /n /m "1-5: "
if errorlevel 6 exit /b 1
if errorlevel 5 (set "mode=watch") else if errorlevel 4 (set "mode=send") else if errorlevel 3 (set "mode=setup") else if errorlevel 2 (set "mode=keys") else (set "mode=preview")
powershell.exe -NoProfile -File "%~dp0BBA.ps1" %mode%
pause

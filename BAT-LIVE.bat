@echo off
chcp 65001 >nul
title LIVE-BOAT RACING TIKTOK v2.1 (Duong Birken)
cd /d "%~dp0"

if exist "%~dp0server.cjs" if exist "%~dp0LIVE-BoatRacing-Tiktok.exe" (
  start "" "%~dp0LIVE-BoatRacing-Tiktok.exe"
  exit /b 0
)

rem Port Guard: Giai phong tien trinh cu treo tren cong 3010 truoc khi khoi dong moi
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":3010 " ^| findstr "LISTENING"') do (
  if not "%%p"=="0" (
    echo [Port Guard] Dang dong tien trinh cu tren cong 3010 ^(PID %%p^)...
    taskkill /F /PID %%p >nul 2>&1
  )
)

if not exist node_modules (
  echo [1/2] Lan dau chay: dang cai thu vien Node.js, doi 1-2 phut...
  call npm install
)

echo Dang khoi dong LIVE-BOAT RACING TIKTOK v2.1 + Giong doc AI WebAudio 24/7...
echo Link cho TikTok LIVE Studio / OBS: http://lvh.me:3010/?view=stage  ^(1080 x 1920^)
set NODE_ENV=development
set LIVE_MODE=1
set PORT=3010

start "" cmd /c "timeout /t 4 >nul & if exist ""%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"" (start """" ""%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"" --app=http://localhost:3010 --start-maximized) else (start http://localhost:3010)"
npm run dev
pause

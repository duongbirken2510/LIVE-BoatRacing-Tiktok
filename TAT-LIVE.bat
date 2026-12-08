@echo off
chcp 65001 >nul
title TAT LIVE-BOAT RACING TIKTOK (Port 3010)
echo Dang dong trinh quan ly LIVE-BoatRacing-Tiktok.exe va giai phong cong 3010...
taskkill /F /IM "LIVE-BoatRacing-Tiktok.exe" >nul 2>&1
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":3010 " ^| findstr "LISTENING"') do (
  if not "%%p"=="0" (
    echo Dang tat tien trinh may chu PID %%p tren cong 3010...
    taskkill /F /PID %%p >nul 2>&1
  )
)
echo Da tat hoan toan LIVE-BOAT RACING TIKTOK!
timeout /t 2 >nul

@echo off
chcp 65001 >nul
cd /d "%~dp0"
title RoommateMatch - Web Server
where node >nul 2>&1
if errorlevel 1 goto node_missing
node -e "process.exit(Math.sign(Number(process.versions.node.split('.')[0]) - 24) === -1 ? 1 : 0)"
if errorlevel 1 goto node_missing

echo [1/3] Cai thu vien npm...
call npm ci
if errorlevel 1 goto failed
echo [2/3] Bien dich TypeScript...
call npm run build
if errorlevel 1 goto failed
echo [3/3] Mo http://127.0.0.1:8000 khi may chu bao da chay.
echo Nhan Ctrl+C de dung.
call npm start
exit /b %errorlevel%

:node_missing
echo Can cai Node.js 24 tro len: https://nodejs.org/
pause
exit /b 1

:failed
echo Khoi dong that bai. Xem loi o phia tren.
pause
exit /b 1

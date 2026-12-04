@echo off
setlocal EnableExtensions
cd /d "%~dp0" || exit /b 1

if not "%~1"=="" set "STUDIO_PORT=%~1"
if not defined STUDIO_PORT set "STUDIO_PORT=38426"
if not exist "tests\studio-demo.cjs" (
  echo Hay giai nen toan bo goi RAR truoc khi chay file nay.
  pause
  exit /b 1
)
node -e "process.exit(process.versions.node.split('.')[0]==='24'?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Can Node.js 24. Cai Node.js roi mo lai CMD.
  pause
  exit /b 1
)
node -e "const p=process.env.STUDIO_PORT;process.exit(/^[1-9][0-9]{0,4}$/.test(p)&&Number(p)<65536?0:1)"
if errorlevel 1 (
  echo Cong khong hop le. Vi du: mo-local.cmd 38427
  pause
  exit /b 2
)

set "URL=http://127.0.0.1:%STUDIO_PORT%/student"
node -e "fetch('http://127.0.0.1:'+process.env.STUDIO_PORT+'/demo-blackbox',{signal:AbortSignal.timeout(1000)}).then(r=>{process.exitCode=r.status===405?0:2}).catch(()=>{process.exitCode=1})"
if errorlevel 2 (
  echo Cong %STUDIO_PORT% dang ban. Thu: mo-local.cmd 38427
  pause
  exit /b 1
)
if not errorlevel 1 (
  echo Demo dang chay tai %URL%
  if not "%ICT12_NO_BROWSER%"=="1" start "" "%URL%"
  exit /b 0
)

echo Dang khoi dong %URL%
echo Cho dong "Demo ready" roi mo dia chi tren. Nhan Ctrl+C de dung.
node tests\studio-demo.cjs --preview
if errorlevel 1 (
  pause
  exit /b 1
)

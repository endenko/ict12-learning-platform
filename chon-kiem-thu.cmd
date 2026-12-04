@echo off
setlocal EnableExtensions
cd /d "%~dp0" || exit /b 1

if not "%~1"=="" set "STUDIO_PORT=%~1"
if not defined STUDIO_PORT set "STUDIO_PORT=38426"
if not exist "tests\demo-radar.cjs" (
  echo Hay giai nen toan bo goi RAR truoc khi chay file nay.
  pause
  exit /b 1
)
node -e "process.exit(process.versions.node.split('.')[0]==='24'?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Can Node.js 24 de chay kiem thu.
  pause
  exit /b 1
)
node -e "const p=process.env.STUDIO_PORT;process.exit(/^[1-9][0-9]{0,4}$/.test(p)&&Number(p)<65536?0:1)"
if errorlevel 1 exit /b 2

set "BASE=http://127.0.0.1:%STUDIO_PORT%"
echo %BASE% - Mat khau demo: ICT12-Local-2026
if /i "%~2"=="--auto" goto auto
if /i "%~2"=="--custom-preview" (
  node tests\custom-demo.cjs --preview
  exit /b
)
if /i "%~2"=="--custom-apply" (
  node tests\custom-demo.cjs --apply
  exit /b
)
:menu
echo.
echo 1. Hoc ly thuyet va kiem tra nhanh
echo 2. Tu lam va nop de trac nghiem
echo 3. Xem tien do, diem va loi sai
echo 4. Doi chieu radar khoi 10 voi bo 41 cau
echo 5. Bao cao lop va nhan xet bai
echo 6. Giao vien chi duoc xem bao cao
echo 7. Bai da cham nhung chua cong bo dap an
echo 8. Chay bo kiem thu tu dong
echo 9. Sua du lieu demo bang file JavaScript
echo 0. Thoat
choice /c 1234567890 /n /m "Chon muc: "
if errorlevel 255 exit /b 1
if errorlevel 10 exit /b 0
if errorlevel 9 goto custom
if errorlevel 8 goto auto
if errorlevel 7 goto hidden
if errorlevel 6 goto viewer
if errorlevel 5 goto teacher
if errorlevel 4 goto radar
if errorlevel 3 goto progress
if errorlevel 2 goto exam
if errorlevel 1 goto lesson
exit /b 1

:lesson
echo hs19 - Mo Hoc, xem tien do ly thuyet va lam Kiem tra nhanh.
goto student
:exam
echo hs13 hoac hs14 - Mo Bai duoc giao, lam de 12 cau A, B va D, roi xem bao cao.
goto student
:progress
echo hs05 hoac hs11 - Mo Tien do, chon Xem radar va ma tran danh gia.
goto student
:radar
echo hs-radar10 - Chon Khoi 10. Doi chieu 80%%, 66,7%%, 100%%, 100%%, 100%%, 50%%.
goto student
:teacher
echo gv-demo - Mo Bao cao va danh gia, chon lop 12A1 Demo, roi xem Nhan xet bai.
goto staff
:viewer
echo gv-xem - Mo bao cao lop 12A1 Demo va kiem tra quyen giao de.
goto staff
:hidden
echo hs18 - Kiem tra diem da hien trong lich su va bai chua tinh vao radar.
goto student
:student
echo %BASE%/student
goto menu
:staff
echo %BASE%/teacher
goto menu

:custom
echo.
echo 1. Mo tuy-chinh-kiem-thu.cjs trong Notepad
echo 2. Xem truoc thay doi
echo 3. Ap dung len demo local
echo 0. Ve menu chinh
choice /c 1230 /n /m "Chon: "
if errorlevel 255 exit /b 1
if errorlevel 4 goto menu
if errorlevel 3 goto apply_custom
if errorlevel 2 goto preview_custom
if not errorlevel 1 goto menu
start "" /wait notepad.exe "%~dp0tuy-chinh-kiem-thu.cjs"
goto custom

:preview_custom
node tests\custom-demo.cjs --preview
goto custom

:apply_custom
node tests\custom-demo.cjs --preview
if errorlevel 1 goto custom
choice /c YN /n /m "Ghi cac thay doi nay len demo local? [Y/N] "
if errorlevel 2 goto custom
if not errorlevel 1 goto custom
node tests\custom-demo.cjs --apply
goto custom

:auto
node --test --test-isolation=none tests\assessment.js
if errorlevel 1 goto failed
node tests\studio-demo.cjs --blackbox
if errorlevel 1 goto failed
node tests\demo-radar.cjs
if errorlevel 1 goto failed
echo Da chay xong ba nhom kiem thu.
if /i "%~2"=="--auto" exit /b 0
goto menu
:failed
echo Co kiem thu chua dat. Neu chua mo demo, chay mo-local.cmd %STUDIO_PORT%.
if /i "%~2"=="--auto" exit /b 1
goto menu

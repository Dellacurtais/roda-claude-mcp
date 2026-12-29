@echo off
setlocal
node.exe "%~dp0instalar.cjs" --instalar
if errorlevel 1 (
  pause
  exit /b 1
)
node.exe "%~dp0instalar.cjs" --conferir
if errorlevel 1 (
  pause
  exit /b 1
)
call "%~dp0Abrir Roda.cmd"

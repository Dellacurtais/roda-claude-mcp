@echo off
setlocal
set "RODA=%LOCALAPPDATA%\RodaMCP\roda.cjs"
if not exist "%RODA%" set "RODA=%~dp0roda.cjs"
node.exe --disable-warning=ExperimentalWarning "%RODA%" --abrir
if errorlevel 1 pause

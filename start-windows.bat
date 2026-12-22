@echo off
rem Double-click to start String Portal on Windows.
setlocal
cd /d "%~dp0"
title String Portal
if not exist "src\main.js" goto not_unzipped
py -3 -c "" >nul 2>&1 && (py -3 serve.py %* & goto done)
python -c "" >nul 2>&1 && (python serve.py %* & goto done)
echo Python was not found, so this copy cannot start.
echo Install it from https://www.python.org/downloads/ and try again.
goto done
:not_unzipped
echo Unzip the folder first: right-click string-portal-main.zip, choose Extract All,
echo then double-click start-windows in the folder it creates.
:done
echo.
pause

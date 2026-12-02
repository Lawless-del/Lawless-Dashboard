@echo off
REM Double-click to start the dashboard. First run installs dependencies.
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies, this takes a minute the first time...
  call npm install
)
call npm start

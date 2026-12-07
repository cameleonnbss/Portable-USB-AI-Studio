@echo off
rem Portable AI Studio - command line launcher for the portable .tar.gz bundle.
rem
rem   studio.cmd serve --port 1420
rem   studio.cmd status
rem   studio.cmd models --kind text
rem   studio.cmd update check
rem
rem Requires Node.js 18 or newer.

setlocal
set "DIR=%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18+ is required to run Portable AI Studio from this bundle. 1>&2
  echo Install it from https://nodejs.org, or download the single executable instead. 1>&2
  exit /b 127
)
node "%DIR%scripts\exe\entry.cjs" %*
exit /b %errorlevel%

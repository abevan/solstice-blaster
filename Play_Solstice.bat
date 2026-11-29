@echo off
cd /d "%~dp0"
set PORT=8080
echo Starting SOLSTICE on http://localhost:%PORT% ...
echo Close this window to stop when you're done playing.
start "" "http://localhost:%PORT%"
where python >nul 2>nul
if %ERRORLEVEL%==0 (
  python -m http.server %PORT% --directory dist
) else (
  npx -y serve dist -l %PORT%
)
pause

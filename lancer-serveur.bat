@echo off
chcp 65001 >nul
rem ============================================================
rem Ancients Arena - serveur local (parties entre amis)
rem  - Lien Internet Cloudflare : les amis ouvrent juste un lien https://xxx.trycloudflare.com
rem    (cloudflared requis chez l'hote : winget install Cloudflare.cloudflared)
rem  - ou Hamachi, ZeroTier, Radmin VPN, meme box : adresses affichees au demarrage
rem Prerequis : Node.js installe (https://nodejs.org). Double-cliquer ce fichier pour lancer.
rem ============================================================
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe : telecharge-le sur https://nodejs.org puis relance ce fichier.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Premiere utilisation : installation des dependances...
  call npm install --omit=dev
)
echo.
choice /c ON /n /m "Partager par lien Internet (Cloudflare) ? [O/N] "
if errorlevel 2 goto start
set "AA_CLOUDFLARED="
for /f "delims=" %%i in ('where cloudflared 2^>nul') do if not defined AA_CLOUDFLARED set "AA_CLOUDFLARED=%%i"
if not defined AA_CLOUDFLARED if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" set "AA_CLOUDFLARED=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
if not defined AA_CLOUDFLARED if exist "%ProgramFiles%\cloudflared\cloudflared.exe" set "AA_CLOUDFLARED=%ProgramFiles%\cloudflared\cloudflared.exe"
if not defined AA_CLOUDFLARED if exist "%LOCALAPPDATA%\cloudflared\cloudflared.exe" set "AA_CLOUDFLARED=%LOCALAPPDATA%\cloudflared\cloudflared.exe"
if not defined AA_CLOUDFLARED if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\cloudflared.exe" set "AA_CLOUDFLARED=%LOCALAPPDATA%\Microsoft\WinGet\Links\cloudflared.exe"
if not defined AA_CLOUDFLARED (
  echo.
  echo cloudflared n'est pas installe. Pour l'installer, ouvre un terminal et tape :
  echo     winget install Cloudflare.cloudflared
  echo puis relance ce fichier. En attendant, le serveur demarre sans lien Internet.
  goto start
)
set "AA_TUNNEL=1"
echo Le lien Internet s'affichera dans quelques secondes...
:start
echo.
echo Laisse cette fenetre ouverte pendant la partie. Ferme-la pour arreter le serveur.
echo.
node server.js
pause

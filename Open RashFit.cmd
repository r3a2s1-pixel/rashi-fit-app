@echo off
setlocal DisableDelayedExpansion
if "%~1"=="" (
  echo Drag your RashFit Actions ZIP or RashFit.ipa.sealed onto this file.
  pause
  exit /b 1
)
set "RASHFIT_INPUT=%~f1"
set "RASHFIT_OUTPUT=%~dp1RashFit.ipa"
set "RASHFIT_SCRIPT=%~dp0scripts\private-ipa.mjs"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference='Stop'; $node = (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source;" ^
  "if (!$node) { $runtime = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1; if ($runtime) { $node = Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe' } };" ^
  "if (!$node -or !(Test-Path -LiteralPath $node)) { throw 'Install Node.js 24 or reopen Codex on the original PC.' };" ^
  "& $node $env:RASHFIT_SCRIPT open $env:RASHFIT_INPUT $env:RASHFIT_OUTPUT; exit $LASTEXITCODE"
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%

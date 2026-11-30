@echo off
rem PixelPhant Studio from the command line: renders a project to a video file without the window.
rem Type "pixelphant --help" for the choices. It runs "PixelPhant Studio.exe" (in this folder) and
rem waits for it, so the exit code comes back here.
"%~dp0PixelPhant Studio.exe" --cli %*
exit /b %ERRORLEVEL%

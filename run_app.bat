@echo off
setlocal
cd /d "%~dp0"
if not defined YOLO_IMGSZ set "YOLO_IMGSZ=768"
uv run python app.py
pause

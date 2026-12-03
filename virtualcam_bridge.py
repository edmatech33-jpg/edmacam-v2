"""
EdmaCam Pro - High-Speed Virtual Camera Bridge Engine (60 FPS DirectShow Zero-Lag Pipeline)
Transmits real-time processed canvas frames via WebSocket to the Windows DirectShow Virtual Camera device.
Enables Wondershare Filmora, Zoom, Google Meet, OBS, Discord, and Teams to receive live video with
AI background removal, beauty filters, overlays, and color grading with ZERO LAG.
"""

import asyncio
import io
import json
import os
import sys
import threading
import time
import numpy as np
from PIL import Image

try:
    import pyvirtualcam
except ImportError:
    print("[ERROR] pyvirtualcam no esta instalado. Ejecuta: pip install pyvirtualcam", flush=True)
    sys.exit(1)

try:
    import websockets
except ImportError:
    print("[ERROR] websockets no esta instalado. Ejecuta: pip install websockets", flush=True)
    sys.exit(1)

PORT = 9876
running = True
vcam_ready = False
active_cam_name = "Camara Virtual"

vcam = None
vcam_lock = threading.Lock()
last_live_frame_time = 0.0
standby_frame = None

def init_virtual_camera():
    global vcam, vcam_ready, active_cam_name, standby_frame
    width = 1280
    height = 720
    fps = 60

    print("[V-CAM] Buscando backend de camara virtual en Windows (60 FPS)...", flush=True)

    try:
        # Request native 60 FPS RGBA stream (Matches UnityCapture native DirectShow 32-bit format)
        vcam = pyvirtualcam.Camera(width=width, height=height, fps=fps, fmt=pyvirtualcam.PixelFormat.RGBA)
        active_cam_name = vcam.device
        vcam_ready = True
        print(f"[V-CAM LISTO] Dispositivo: {vcam.device} | Backend: {vcam.backend} | Resolucion: {width}x{height} @ {fps}FPS (RGBA 32-bit)", flush=True)

        standby_img = Image.new('RGBA', (width, height), color=(15, 23, 42, 255))
        standby_frame = np.array(standby_img, dtype=np.uint8)
        with vcam_lock:
            vcam.send(standby_frame)
    except Exception as e:
        print(f"[V-CAM ERROR] No se pudo inicializar la camara virtual: {e}", flush=True)
        vcam_ready = False

def standby_watchdog():
    """
    Heartbeat watchdog: ONLY sends standby frame when EdmaCam Pro has stopped transmitting
    for more than 600ms, ensuring Filmora doesn't disconnect or freeze.
    When live frames are actively arriving, this watchdog does NOTHING (0% CPU, 0% latency).
    """
    global running, vcam, last_live_frame_time, standby_frame
    while running:
        time.sleep(0.1) # 100ms tick
        now = time.time()
        if vcam is not None and vcam_ready and (now - last_live_frame_time > 0.6):
            with vcam_lock:
                try:
                    if standby_frame is not None:
                        vcam.send(standby_frame)
                except Exception:
                    pass

async def ws_handler(websocket):
    global last_live_frame_time, vcam, vcam_ready, active_cam_name
    print("[WS CONECTADO] EdmaCam Pro conectado al puente de Camara Virtual (Zero-Lag Direct Pipeline)", flush=True)
    try:
        async for message in websocket:
            if isinstance(message, bytes):
                # Binary JPEG frame from EdmaCam Pro
                try:
                    # Fast in-memory JPEG decode and convert to 32-bit RGBA for DirectShow
                    img = Image.open(io.BytesIO(message))
                    if img.mode != 'RGBA':
                        img = img.convert('RGBA')
                    if img.size != (1280, 720):
                        img = img.resize((1280, 720), Image.Resampling.BILINEAR)
                    frame_arr = np.asarray(img)

                    # Direct instant dispatch into DirectShow shared memory (<0.01ms memcpy)
                    if vcam is not None and vcam_ready:
                        with vcam_lock:
                            vcam.send(frame_arr)
                        last_live_frame_time = time.time()
                except Exception:
                    pass
            elif isinstance(message, str):
                if message == 'status':
                    await websocket.send(json.dumps({
                        "ready": vcam_ready,
                        "device": active_cam_name
                    }))
                elif message == 'ping':
                    await websocket.send('pong')
    except websockets.exceptions.ConnectionClosed:
        print("[WS DESCONECTADO] EdmaCam Pro cerro la conexion", flush=True)

async def main():
    init_virtual_camera()
    t = threading.Thread(target=standby_watchdog, daemon=True)
    t.start()

    print(f"[PUENTE INICIADO] Escuchando en ws://127.0.0.1:{PORT}", flush=True)
    async with websockets.serve(ws_handler, "127.0.0.1", PORT, max_size=15 * 1024 * 1024):
        await asyncio.Future()

if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        running = False
        if vcam is not None:
            try:
                vcam.close()
            except Exception:
                pass
        print("[PUENTE DETENIDO]", flush=True)

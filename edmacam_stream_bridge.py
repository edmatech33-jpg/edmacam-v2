"""
EdmaCam Pro - High-Speed DirectShow Stream Bridge (60 FPS Zero-Lag Pipeline)
Transmits live processed video frames via WebSocket to the 'edmacam PRO' Windows camera device.
"""

import asyncio
import io
import json
import sys
import threading
import time
import numpy as np
from PIL import Image

try:
    import pyvirtualcam
except ImportError:
    print("[ERROR] Falta libreria de salida de video (pyvirtualcam).", flush=True)
    sys.exit(1)

try:
    import websockets
except ImportError:
    print("[ERROR] Falta libreria websockets.", flush=True)
    sys.exit(1)

PORT = 9876
running = True
output_ready = False
active_cam_name = "edmacam PRO"

cam_out = None
cam_lock = threading.Lock()
last_live_frame_time = 0.0
standby_frame = None


# ARCHITECTURE LOCK: Keep 30 FPS + PixelFormat.RGB so Python avoids per-frame
# RGB->RGBA software conversion overhead while keeping external DirectShow crisp.
def init_camera_output():
    global cam_out, output_ready, active_cam_name, standby_frame
    width = 1280
    height = 720
    fps = 30

    print("[EDMACAM] Inicializando salida de transmision (edmacam PRO @ 30 FPS)...", flush=True)

    try:
        cam_out = pyvirtualcam.Camera(
            width=width,
            height=height,
            fps=fps,
            fmt=pyvirtualcam.PixelFormat.RGB,
            backend='unitycapture'
        )
        active_cam_name = cam_out.device or "edmacam PRO"
        output_ready = True
        print(
            f"[EDMACAM LISTO] Dispositivo: {active_cam_name} | Resolucion: {width}x{height} @ {fps}FPS",
            flush=True
        )

        standby_img = Image.new('RGB', (width, height), color=(15, 23, 42))
        standby_frame = np.array(standby_img, dtype=np.uint8)
        with cam_lock:
            cam_out.send(standby_frame)
    except Exception as e:
        print(f"[EDMACAM ERROR] No se pudo inicializar el dispositivo de transmision: {e}", flush=True)
        output_ready = False


def standby_watchdog():
    global running, cam_out, last_live_frame_time, standby_frame
    while running:
        time.sleep(0.25)
        now = time.time()
        if cam_out is not None and output_ready and (now - last_live_frame_time > 0.8):
            with cam_lock:
                try:
                    if standby_frame is not None:
                        cam_out.send(standby_frame)
                except Exception:
                    pass


async def ws_handler(websocket):
    global last_live_frame_time, cam_out, output_ready, active_cam_name
    print("[WS CONECTADO] EdmaCam Pro conectado al flujo de transmision", flush=True)
    expected_rgb_bytes = 1280 * 720 * 3
    try:
        async for message in websocket:
            if isinstance(message, bytes):
                try:
                    if cam_out is not None and output_ready:
                        if len(message) == expected_rgb_bytes:
                            frame_arr = np.frombuffer(message, dtype=np.uint8).reshape((720, 1280, 3))
                        else:
                            img = Image.open(io.BytesIO(message))
                            if img.mode != 'RGB':
                                img = img.convert('RGB')
                            if img.size != (1280, 720):
                                img = img.resize((1280, 720), Image.Resampling.BILINEAR)
                            frame_arr = np.asarray(img)
                        with cam_lock:
                            cam_out.send(frame_arr)
                        last_live_frame_time = time.time()
                except Exception:
                    pass
            elif isinstance(message, str):
                if message == 'status':
                    await websocket.send(json.dumps({
                        "ready": output_ready,
                        "device": active_cam_name
                    }))
                elif message == 'ping':
                    await websocket.send('pong')
    except websockets.exceptions.ConnectionClosed:
        print("[WS DESCONECTADO] Conexion de transmision cerrada", flush=True)


async def main():
    init_camera_output()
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
        if cam_out is not None:
            try:
                cam_out.close()
            except Exception:
                pass
        print("[PUENTE DETENIDO]", flush=True)

"""
EdmaCam Pro - Universal Dual Virtual Camera Stream Bridge (DirectShow + Media Foundation)
Transmits live processed video frames via WebSocket to the 'edmacam PRO' Windows camera device
so Filmora, CapCut, OBS, Zoom, Chrome, Edge, Teams, Discord, and Windows Camera can receive
the signal in real time at any moment.
"""

import asyncio
import ctypes
import io
import json
import os
import sys
import threading
import time
import numpy as np
from PIL import Image, ImageDraw

try:
    import pyvirtualcam
except ImportError:
    pyvirtualcam = None

try:
    import websockets
except ImportError:
    print("[ERROR] Falta libreria websockets.", flush=True)
    sys.exit(1)

PORT = 9876
WIDTH = 1280
HEIGHT = 720
FPS = 30

running = True
output_ready = False
active_cam_name = "edmacam PRO"

cam_out = None
mf_dll = None
mf_ready = False
mf_retry_at = 0.0
mf_warned = False

frame_lock = threading.Lock()
dshow_event = threading.Event()
mf_event = threading.Event()
latest_frame = None
latest_seq = 0
last_live_frame_time = 0.0


def build_standby_frame():
    img = Image.new('RGB', (WIDTH, HEIGHT), color=(15, 23, 42))
    draw = ImageDraw.Draw(img)
    # Subtle studio card so apps opened before starting camera receive a crisp valid frame
    draw.rounded_rectangle([390, 290, 890, 430], radius=20, fill=(30, 41, 59), outline=(99, 102, 241), width=3)
    draw.rectangle([430, 342, 850, 348], fill=(99, 102, 241))
    draw.text((535, 365), "EDMACAM PRO  -  EN ESPERA", fill=(226, 232, 240))
    return np.ascontiguousarray(np.array(img, dtype=np.uint8))


standby_frame = build_standby_frame()


def load_mf_virtual_camera():
    global mf_dll, mf_ready, mf_retry_at, mf_warned
    if mf_ready:
        return True
    now = time.time()
    if now < mf_retry_at:
        return False
    mf_retry_at = now + 3.0

    try:
        base_dir = os.path.dirname(os.path.abspath(__file__))
        dll_path = os.path.join(base_dir, 'driver', 'EdmaCamMFSource.dll')
        staging_path = os.path.join(base_dir, 'driver', 'EdmaCamMFSource_staging.dll')
        if os.path.exists(staging_path):
            try:
                os.replace(staging_path, dll_path)
            except OSError:
                pass
        if not os.path.exists(dll_path):
            return False
        if mf_dll is None:
            mf_dll = ctypes.WinDLL(dll_path)
            mf_dll.EdmaCamMF_StartVirtualCamera.argtypes = [ctypes.c_int]
            mf_dll.EdmaCamMF_StartVirtualCamera.restype = ctypes.c_int
            mf_dll.EdmaCamMF_SendRGB.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int]
            mf_dll.EdmaCamMF_SendRGB.restype = ctypes.c_int
            mf_dll.EdmaCamMF_StopVirtualCamera.argtypes = []
            mf_dll.EdmaCamMF_StopVirtualCamera.restype = None

        hr = mf_dll.EdmaCamMF_StartVirtualCamera(0)
        if hr == 0:
            mf_ready = True
            mf_warned = False
            print("[EDMACAM MF LISTO] Camara Media Foundation 'edmacam PRO' activa (CapCut/Chrome/Zoom/Win11)", flush=True)
            return True
        else:
            if not mf_warned:
                mf_warned = True
                print(
                    f"[EDMACAM MF AVISO] Pendiente de registrar driver Universal en Windows (hr=0x{hr & 0xFFFFFFFF:08x}). "
                    "Haz clic en 'Activar Universal' dentro de EdmaCam Pro.",
                    flush=True
                )
            return False
    except Exception as e:
        if not mf_warned:
            mf_warned = True
            print(f"[EDMACAM MF ERROR] {e}", flush=True)
        return False


# ARCHITECTURE LOCK: Keep 30 FPS + PixelFormat.RGB for zero per-frame RGB->RGBA overhead
def init_camera_output():
    global cam_out, output_ready, active_cam_name, mf_ready

    width = WIDTH
    height = HEIGHT
    fps = 30

    print("[EDMACAM] Inicializando salida universal de transmision (edmacam PRO @ 30 FPS)...", flush=True)

    dshow_ok = False
    if pyvirtualcam is not None:
        try:
            cam_out = pyvirtualcam.Camera(
                width=width,
                height=height,
                fps=fps,
                fmt=pyvirtualcam.PixelFormat.RGB,
                backend='unitycapture'
            )
            active_cam_name = cam_out.device or "edmacam PRO"
            dshow_ok = True
            cam_out.send(standby_frame)
            print(
                f"[EDMACAM DSHOW LISTO] Dispositivo: {active_cam_name} | Resolucion: {width}x{height} @ {fps}FPS",
                flush=True
            )
        except Exception as e:
            print(f"[EDMACAM DSHOW AVISO] DirectShow no disponible aun: {e}", flush=True)
            cam_out = None
    else:
        print("[EDMACAM AVISO] pyvirtualcam no instalado; intentando salida Media Foundation.", flush=True)

    mf_ok = load_mf_virtual_camera()
    output_ready = bool(dshow_ok or mf_ok)


def dshow_sender_worker():
    global running, last_live_frame_time
    last_sent_seq = 0
    last_standby_push = 0.0

    while running:
        dshow_event.wait(timeout=0.45)
        dshow_event.clear()
        if not running:
            break
        if cam_out is None:
            continue

        frame_to_send = None
        seq_now = 0
        with frame_lock:
            if latest_seq != last_sent_seq and latest_frame is not None:
                frame_to_send = latest_frame
                seq_now = latest_seq

        if frame_to_send is not None:
            try:
                cam_out.send(frame_to_send)
            except Exception:
                pass
            last_sent_seq = seq_now
            last_live_frame_time = time.time()
        else:
            now = time.time()
            if (now - last_live_frame_time > 2.5) and (now - last_standby_push >= 0.5):
                try:
                    cam_out.send(standby_frame)
                except Exception:
                    pass
                last_standby_push = now


def mf_sender_worker():
    global running, output_ready, last_live_frame_time
    last_sent_seq = 0
    last_standby_push = 0.0

    while running:
        mf_event.wait(timeout=0.45)
        mf_event.clear()
        if not running:
            break

        if not mf_ready:
            if load_mf_virtual_camera():
                output_ready = True
            else:
                continue

        frame_to_send = None
        seq_now = 0
        with frame_lock:
            if latest_seq != last_sent_seq and latest_frame is not None:
                frame_to_send = latest_frame
                seq_now = latest_seq

        if frame_to_send is not None and mf_dll is not None:
            try:
                mf_dll.EdmaCamMF_SendRGB(frame_to_send.ctypes.data, WIDTH, HEIGHT)
            except Exception:
                pass
            last_sent_seq = seq_now
            last_live_frame_time = time.time()
        else:
            now = time.time()
            if mf_dll is not None and (now - last_live_frame_time > 2.5) and (now - last_standby_push >= 0.5):
                try:
                    mf_dll.EdmaCamMF_SendRGB(standby_frame.ctypes.data, WIDTH, HEIGHT)
                except Exception:
                    pass
                last_standby_push = now


def stdin_shutdown_watcher():
    global running
    try:
        for line in sys.stdin:
            if line.strip().upper() == 'QUIT':
                running = False
                dshow_event.set()
                mf_event.set()
                break
    except Exception:
        pass


async def ws_handler(websocket):
    global latest_frame, latest_seq, running
    print("[WS CONECTADO] EdmaCam Pro conectado al flujo de transmision", flush=True)
    expected_rgb_bytes = WIDTH * HEIGHT * 3
    try:
        async for message in websocket:
            if not running:
                break
            if isinstance(message, bytes):
                try:
                    if len(message) == expected_rgb_bytes:
                        frame_arr = np.ascontiguousarray(
                            np.frombuffer(message, dtype=np.uint8).reshape((HEIGHT, WIDTH, 3))
                        )
                    else:
                        img = Image.open(io.BytesIO(message))
                        if img.mode != 'RGB':
                            img = img.convert('RGB')
                        if img.size != (WIDTH, HEIGHT):
                            img = img.resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR)
                        frame_arr = np.ascontiguousarray(np.asarray(img, dtype=np.uint8))

                    with frame_lock:
                        latest_frame = frame_arr
                        latest_seq += 1
                    dshow_event.set()
                    mf_event.set()
                except Exception:
                    pass
            elif isinstance(message, str):
                if message == 'status':
                    await websocket.send(json.dumps({
                        "ready": output_ready,
                        "dshow": cam_out is not None,
                        "mf": mf_ready,
                        "device": active_cam_name
                    }))
                elif message == 'ping':
                    await websocket.send('pong')
                elif message == 'shutdown':
                    running = False
                    dshow_event.set()
                    mf_event.set()
                    break
    except websockets.exceptions.ConnectionClosed:
        print("[WS DESCONECTADO] Conexion de transmision cerrada", flush=True)


def cleanup():
    global running, cam_out, mf_dll, mf_ready
    running = False
    dshow_event.set()
    mf_event.set()
    if mf_ready and mf_dll is not None:
        try:
            mf_dll.EdmaCamMF_StopVirtualCamera()
        except Exception:
            pass
        mf_ready = False
    if cam_out is not None:
        try:
            cam_out.close()
        except Exception:
            pass
        cam_out = None


async def main():
    init_camera_output()
    threading.Thread(target=dshow_sender_worker, daemon=True).start()
    threading.Thread(target=mf_sender_worker, daemon=True).start()
    threading.Thread(target=stdin_shutdown_watcher, daemon=True).start()

    print(f"[PUENTE INICIADO] Escuchando en ws://127.0.0.1:{PORT}", flush=True)
    async with websockets.serve(ws_handler, "127.0.0.1", PORT, max_size=15 * 1024 * 1024):
        while running:
            await asyncio.sleep(0.25)


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
    finally:
        cleanup()
        print("[PUENTE DETENIDO]", flush=True)

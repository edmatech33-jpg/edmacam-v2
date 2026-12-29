package com.edmacam.camera;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

public class StreamServer {

    public interface ControlListener {
        void onToggleCamera();
        void onToggleTorch();
        void onChangeResolution(int width, int height);
        void onSetRotation(int degrees);
        void onToggleMirror();
        void onSetJpegQuality(int quality);
        void onSetZoomScale(float scale);
        void onSetExposureStep(int step);
        void onTriggerAutoFocus();
        void onToggleDimmer();
        String getStatusJson();
        /** First H.264 client arrived or the last one left. */
        void onH264DemandChanged();
        void onH264KeyFrameNeeded();
        /** A client could not keep up with the stream. */
        void onH264Congestion();
        long getClockUs();
    }

    private final int port;
    private final ControlListener listener;
    private ServerSocket serverSocket;
    private Thread acceptThread;
    private ExecutorService clientPool;
    private volatile boolean isRunning = false;

    private final Object frameLock = new Object();
    private byte[] latestJpeg = null;
    private long latestJpegCaptureUs = 0;
    private final AtomicInteger activeClients = new AtomicInteger(0);

    // H.264 packets: 32-byte big-endian header + Annex B payload (parsed by main.js on the PC)
    private static final int H264_HEADER_BYTES = 32;
    private static final int H264_MAGIC = 0x45483634; // "EH64"
    private static final byte H264_KEY = 1;
    private static final byte H264_DELTA = 2;
    private static final byte H264_HEARTBEAT = 3;
    // Short Wi-Fi pauses are normal: the backlog is kept and sent at once when the network returns.
    // Dropping it would freeze the picture until the next key frame.
    private static final int H264_CONGESTED_QUEUE = 6; // ~200 ms at 30 FPS: lower the bitrate
    private static final int H264_MAX_QUEUED = 45;     // ~1.5 s at 30 FPS: give up and wait for a key frame
    private final CopyOnWriteArrayList<H264Client> h264Clients = new CopyOnWriteArrayList<H264Client>();

    private static final class H264Client {
        private final ArrayDeque<byte[]> queue = new ArrayDeque<byte[]>();
        private boolean waitingForKey = true;
        private boolean closed = false;

        synchronized void offer(byte[] packet, boolean isKey) {
            if (closed) return;
            if (isKey) {
                queue.clear(); // a key frame makes every older pending frame useless
                waitingForKey = false;
            } else if (queue.size() >= H264_MAX_QUEUED) {
                queue.clear();
                waitingForKey = true;
            }
            if (!waitingForKey) queue.add(packet);
            notifyAll();
        }

        synchronized boolean isCongested() { return queue.size() >= H264_CONGESTED_QUEUE; }

        synchronized boolean needsKeyFrame() { return waitingForKey && !closed; }

        /** Next packet, or null after timeoutMs without video. */
        synchronized byte[] poll(long timeoutMs) throws InterruptedException {
            if (queue.isEmpty() && !closed) wait(timeoutMs);
            return queue.poll();
        }

        synchronized void close() {
            closed = true;
            queue.clear();
            notifyAll();
        }

        synchronized boolean isClosed() { return closed; }
    }

    public StreamServer(int port, ControlListener listener) {
        this.port = port;
        this.listener = listener;
    }

    public synchronized void start() throws IOException {
        if (isRunning) return;
        isRunning = true;
        clientPool = Executors.newCachedThreadPool();
        serverSocket = new ServerSocket(port);
        serverSocket.setReuseAddress(true);

        acceptThread = new Thread(new Runnable() {
            @Override
            public void run() {
                while (isRunning && !serverSocket.isClosed()) {
                    try {
                        final Socket socket = serverSocket.accept();
                        if (clientPool != null && !clientPool.isShutdown()) {
                            clientPool.execute(new Runnable() {
                                @Override
                                public void run() {
                                    handleClient(socket);
                                }
                            });
                        } else {
                            socket.close();
                        }
                    } catch (IOException e) {
                        if (!isRunning) break;
                    }
                }
            }
        }, "EdmaCam-AcceptThread");
        acceptThread.start();
    }

    public synchronized void stop() {
        isRunning = false;
        try {
            if (serverSocket != null && !serverSocket.isClosed()) {
                serverSocket.close();
            }
        } catch (IOException ignored) {}

        if (clientPool != null) {
            clientPool.shutdownNow();
        }
        closeH264Clients();

        synchronized (frameLock) {
            frameLock.notifyAll();
        }
    }

    public void updateFrame(byte[] jpegBytes, long captureUs) {
        synchronized (frameLock) {
            this.latestJpeg = jpegBytes;
            this.latestJpegCaptureUs = captureUs;
            frameLock.notifyAll();
        }
    }

    public int getClientCount() {
        return activeClients.get();
    }

    public boolean hasH264Clients() {
        return !h264Clients.isEmpty();
    }

    /** Disconnects H.264 clients; the PC then falls back to /video. */
    public void closeH264Clients() {
        for (H264Client client : h264Clients) client.close();
    }

    public void sendH264(byte[] annexB, boolean isKey, long captureUs, int width, int height,
                         int rotation, boolean mirror) {
        if (h264Clients.isEmpty()) return;
        byte[] packet = buildH264Packet(isKey ? H264_KEY : H264_DELTA, annexB, captureUs, width, height, rotation, mirror);
        boolean congested = false;
        boolean needsKeyFrame = false;
        for (H264Client client : h264Clients) {
            client.offer(packet, isKey);
            congested |= client.isCongested();
            needsKeyFrame |= client.needsKeyFrame();
        }
        if (listener == null) return;
        if (congested) listener.onH264Congestion();
        if (needsKeyFrame) listener.onH264KeyFrameNeeded(); // repeated until it arrives; the encoder limits the rate
    }

    private static byte[] buildH264Packet(byte type, byte[] payload, long captureUs, int width, int height,
                                          int rotation, boolean mirror) {
        ByteBuffer b = ByteBuffer.allocate(H264_HEADER_BYTES + payload.length);
        b.putInt(H264_MAGIC);
        b.put(type);
        b.put((byte) (mirror ? 1 : 0));
        b.putShort((short) rotation);
        b.putInt(payload.length);
        b.putShort((short) width);
        b.putShort((short) height);
        b.putLong(captureUs);
        b.putLong(0L); // reserved
        b.put(payload);
        return b.array();
    }

    private void streamH264(Socket socket, OutputStream out) throws IOException {
        H264Client client = new H264Client();
        activeClients.incrementAndGet();
        h264Clients.add(client);
        try {
            socket.setSendBufferSize(65536); // a large socket buffer would only hide delay
            String header = "HTTP/1.0 200 OK\r\n" +
                    "Server: EdmaCam Mobile Server\r\n" +
                    "Connection: close\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "Content-Type: application/x-edmacam-h264\r\n\r\n";
            out.write(header.getBytes("UTF-8"));
            out.flush();
            if (listener != null) {
                listener.onH264DemandChanged();
                listener.onH264KeyFrameNeeded();
            }
            byte[] heartbeat = buildH264Packet(H264_HEARTBEAT, new byte[0], 0, 0, 0, 0, false);
            while (isRunning && !client.isClosed()) {
                byte[] packet = client.poll(1000);
                if (client.isClosed()) break;
                out.write(packet != null ? packet : heartbeat);
                out.flush();
            }
        } catch (InterruptedException ignored) {
        } finally {
            h264Clients.remove(client);
            activeClients.decrementAndGet();
            if (listener != null) listener.onH264DemandChanged();
        }
    }

    private void sendClock(OutputStream out) throws IOException {
        long us = listener != null ? listener.getClockUs() : 0;
        String response = "HTTP/1.0 200 OK\r\n" +
                "Content-Type: application/json\r\n" +
                "Cache-Control: no-store\r\n" +
                "Access-Control-Allow-Origin: *\r\n\r\n" +
                "{\"clockUs\":" + us + "}";
        out.write(response.getBytes("UTF-8"));
        out.flush();
    }

    private void handleClient(final Socket socket) {
        try {
            socket.setSoTimeout(12000);
            socket.setTcpNoDelay(true);
            socket.setSendBufferSize(262144); // Tuned for low-latency 1080p/4K JPEG bursts
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream();

            StringBuilder reqBuilder = new StringBuilder();
            int c;
            while ((c = in.read()) != -1) {
                reqBuilder.append((char) c);
                if (reqBuilder.indexOf("\r\n\r\n") != -1 || reqBuilder.length() > 4096) break;
            }

            String req = reqBuilder.toString();
            if (req.startsWith("OPTIONS ")) {
                sendOptionsResponse(out);
                return;
            }

            String path = "/";
            if (req.startsWith("GET ")) {
                int end = req.indexOf(" ", 4);
                if (end > 4) {
                    path = req.substring(4, end);
                }
            }

            if (path.startsWith("/video") || path.startsWith("/mjpeg") || path.startsWith("/live")) {
                streamMjpeg(out);
            } else if (path.startsWith("/h264")) {
                streamH264(socket, out);
            } else if (path.startsWith("/clock")) {
                sendClock(out);
            } else if (path.startsWith("/frame") || path.startsWith("/snapshot")) {
                sendSnapshot(out);
            } else if (path.startsWith("/status") || path.startsWith("/ping")) {
                sendStatus(out);
            } else if (path.startsWith("/control")) {
                handleControl(path, out);
            } else {
                sendWebDashboard(out);
            }
        } catch (Exception ignored) {
        } finally {
            try { socket.close(); } catch (IOException ignored) {}
        }
    }

    private void sendOptionsResponse(OutputStream out) throws IOException {
        String header = "HTTP/1.1 204 No Content\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n" +
                "Access-Control-Allow-Headers: *\r\n" +
                "Connection: close\r\n\r\n";
        out.write(header.getBytes("UTF-8"));
        out.flush();
    }

    private void streamMjpeg(OutputStream out) throws IOException {
        activeClients.incrementAndGet();
        try {
            // Standard RFC 2046 multipart boundary
            String header = "HTTP/1.0 200 OK\r\n" +
                    "Server: EdmaCam Mobile Server\r\n" +
                    "Connection: close\r\n" +
                    "Cache-Control: no-cache, no-store, must-revalidate\r\n" +
                    "Pragma: no-cache\r\n" +
                    "Expires: 0\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Content-Type: multipart/x-mixed-replace; boundary=jpgboundary\r\n\r\n";
            out.write(header.getBytes("UTF-8"));
            out.flush();

            byte[] lastSentFrame = null;
            while (isRunning) {
                byte[] frameToSend;
                long captureUs;
                synchronized (frameLock) {
                    while (isRunning && (latestJpeg == null || latestJpeg == lastSentFrame)) {
                        try {
                            frameLock.wait(100);
                        } catch (InterruptedException e) {
                            return;
                        }
                    }
                    frameToSend = latestJpeg;
                    captureUs = latestJpegCaptureUs;
                }

                if (!isRunning || frameToSend == null) break;
                lastSentFrame = frameToSend;

                String partHeader = "--jpgboundary\r\n" +
                        "Content-Type: image/jpeg\r\n" +
                        "X-Capture-Us: " + captureUs + "\r\n" +
                        "Content-Length: " + frameToSend.length + "\r\n\r\n";
                out.write(partHeader.getBytes("UTF-8"));
                out.write(frameToSend);
                out.write("\r\n".getBytes("UTF-8"));
                out.flush();
            }
        } finally {
            activeClients.decrementAndGet();
        }
    }

    private void sendSnapshot(OutputStream out) throws IOException {
        byte[] frame;
        synchronized (frameLock) {
            frame = latestJpeg;
        }
        if (frame == null) {
            String res = "HTTP/1.0 503 Service Unavailable\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-store\r\n\r\nIniciando cámara...";
            out.write(res.getBytes("UTF-8"));
            out.flush();
            return;
        }
        String header = "HTTP/1.0 200 OK\r\n" +
                "Server: EdmaCam Mobile\r\n" +
                "Content-Type: image/jpeg\r\n" +
                "Content-Length: " + frame.length + "\r\n" +
                "Cache-Control: no-store\r\n" +
                "Access-Control-Allow-Origin: *\r\n\r\n";
        out.write(header.getBytes("UTF-8"));
        out.write(frame);
        out.flush();
    }

    private void sendStatus(OutputStream out) throws IOException {
        String json = listener != null ? listener.getStatusJson() : "{\"status\":\"ok\"}";
        byte[] jsonBytes = json.getBytes("UTF-8");
        String header = "HTTP/1.0 200 OK\r\n" +
                "Server: EdmaCam Mobile\r\n" +
                "Content-Type: application/json; charset=utf-8\r\n" +
                "Content-Length: " + jsonBytes.length + "\r\n" +
                "Cache-Control: no-store\r\n" +
                "Access-Control-Allow-Origin: *\r\n\r\n";
        out.write(header.getBytes("UTF-8"));
        out.write(jsonBytes);
        out.flush();
    }

    private String getQueryParam(String path, String key) {
        int qIdx = path.indexOf('?');
        if (qIdx == -1) return null;
        String query = path.substring(qIdx + 1);
        String[] pairs = query.split("&");
        for (String pair : pairs) {
            int eq = pair.indexOf('=');
            if (eq > 0 && pair.substring(0, eq).equals(key)) {
                return pair.substring(eq + 1);
            }
        }
        return null;
    }

    private void handleControl(String path, OutputStream out) throws IOException {
        if (listener != null) {
            String action = getQueryParam(path, "action");
            if ("switch".equals(action)) {
                listener.onToggleCamera();
            } else if ("torch".equals(action)) {
                listener.onToggleTorch();
            } else if ("focus".equals(action)) {
                listener.onTriggerAutoFocus();
            } else if ("mirror".equals(action)) {
                listener.onToggleMirror();
            } else if ("dimmer".equals(action)) {
                listener.onToggleDimmer();
            } else if ("keyframe".equals(action)) {
                listener.onH264KeyFrameNeeded();
            }

            String quality = getQueryParam(path, "quality");
            if ("2160".equals(quality) || "4k".equalsIgnoreCase(quality)) {
                listener.onChangeResolution(3840, 2160);
            } else if ("1080".equals(quality)) {
                listener.onChangeResolution(1920, 1080);
            } else if ("720".equals(quality)) {
                listener.onChangeResolution(1280, 720);
            } else if ("480".equals(quality)) {
                listener.onChangeResolution(640, 480);
            }

            String rotate = getQueryParam(path, "rotate");
            if (rotate != null) {
                if ("next".equals(rotate)) {
                    listener.onSetRotation(-1);
                } else {
                    try {
                        listener.onSetRotation(Integer.parseInt(rotate));
                    } catch (NumberFormatException ignored) {}
                }
            }

            String jpeg = getQueryParam(path, "jpeg");
            if (jpeg != null) {
                try {
                    listener.onSetJpegQuality(Integer.parseInt(jpeg));
                } catch (NumberFormatException ignored) {}
            }

            String zoom = getQueryParam(path, "zoom");
            if (zoom != null) {
                try {
                    listener.onSetZoomScale(Float.parseFloat(zoom));
                } catch (NumberFormatException ignored) {}
            }

            String ev = getQueryParam(path, "ev");
            if (ev != null) {
                try {
                    listener.onSetExposureStep(Integer.parseInt(ev));
                } catch (NumberFormatException ignored) {}
            }
        }
        sendStatus(out);
    }

    private void sendWebDashboard(OutputStream out) throws IOException {
        String html = "<!DOCTYPE html><html lang='es'><head><meta charset='utf-8'>" +
                "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
                "<title>EdmaCam Mobile v1.7 • Consola Remota</title>" +
                "<style>" +
                ":root{--bg:#07090e;--card:rgba(14,18,29,0.86);--border:rgba(255,255,255,0.12);--primary:#6366f1;--cyan:#06b6d4;--green:#10b981;}" +
                "*{box-sizing:border-box;margin:0;padding:0;}" +
                "body{background:radial-gradient(circle at 15% 10%,rgba(99,102,241,0.14),transparent 45%),var(--bg);color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;min-height:100vh;display:flex;justify-content:center;padding:20px;}" +
                ".wrap{max-width:780px;width:100%;display:flex;flex-direction:column;gap:14px;}" +
                ".card{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:16px;backdrop-filter:blur(16px);}" +
                ".top{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;}" +
                ".brand{display:flex;align-items:center;gap:10px;}" +
                ".logo{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#6366f1,#a855f7);display:flex;align-items:center;justify-content:center;font-weight:800;}" +
                ".tag{background:#6366f1;font-size:10px;padding:2px 6px;border-radius:5px;font-weight:700;letter-spacing:.05em;}" +
                ".pills{display:flex;gap:8px;flex-wrap:wrap;}" +
                ".pill{background:rgba(255,255,255,0.06);border:1px solid var(--border);padding:5px 10px;border-radius:999px;font-size:12px;color:#cbd5e1;}" +
                ".pill.live{background:rgba(16,185,129,0.15);border-color:rgba(16,185,129,0.45);color:#34d399;font-weight:600;}" +
                ".stage{background:#000;border-radius:14px;overflow:hidden;border:1px solid rgba(6,182,212,0.35);display:flex;justify-content:center;max-height:480px;}" +
                "img{max-width:100%;max-height:480px;object-fit:contain;}" +
                ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;}" +
                ".btn{background:rgba(255,255,255,0.07);color:#f8fafc;border:1px solid var(--border);padding:10px 12px;border-radius:12px;font-weight:600;font-size:13px;cursor:pointer;transition:.15s;}" +
                ".btn:hover{background:rgba(99,102,241,0.28);border-color:rgba(99,102,241,0.7);}" +
                ".btn.pri{background:linear-gradient(135deg,#6366f1,#4f46e5);border-color:#818cf8;}" +
                ".hint{color:#94a3b8;font-size:12px;text-align:center;line-height:1.5;}" +
                "code{background:rgba(255,255,255,0.08);padding:2px 6px;border-radius:6px;color:#22d3ee;}" +
                "</style></head><body><div class='wrap'>" +
                "<div class='card top'>" +
                "<div class='brand'><div class='logo'>📷</div><div><b>EDMACAM</b> <span class='tag'>MOBILE v1.7</span></div></div>" +
                "<div class='pills'><span class='pill live' id='st'>● CONECTADO</span><span class='pill' id='fps'>-- FPS</span><span class='pill' id='res'>1280×720</span><span class='pill' id='bat'>100%</span></div>" +
                "</div>" +
                "<div class='card stage'><img src='/video' alt='EdmaCam Stream'></div>" +
                "<div class='card grid'>" +
                "<button class='btn pri' onclick=\"cmd('action=switch')\">🔄 Cambiar Cámara</button>" +
                "<button class='btn' onclick=\"cmd('action=torch')\">💡 Flash</button>" +
                "<button class='btn' onclick=\"cmd('action=focus')\">🎯 Autoenfoque</button>" +
                "<button class='btn' onclick=\"cmd('rotate=next')\">↻ Rotar Stream</button>" +
                "<button class='btn' onclick=\"cmd('action=mirror')\">🪞 Espejo</button>" +
                "<button class='btn' onclick=\"cmd('quality=720')\">⚡ 720p HD</button>" +
                "<button class='btn' onclick=\"cmd('quality=1080')\">🎬 1080p FHD</button>" +
                "<button class='btn' onclick=\"cmd('quality=2160')\">🎥 4K UHD</button>" +
                "<button class='btn' onclick=\"cmd('zoom=1.0')\">🔍 Zoom 1x</button>" +
                "<button class='btn' onclick=\"cmd('zoom=1.5')\">🔍 Zoom 1.5x</button>" +
                "<button class='btn' onclick=\"cmd('zoom=2.0')\">🔍 Zoom 2x</button>" +
                "<button class='btn' onclick=\"cmd('jpeg=50')\">📶 Fluido 50%</button>" +
                "<button class='btn' onclick=\"cmd('jpeg=85')\">✨ Nítido 85%</button>" +
                "</div>" +
                "<p class='hint'>URL USB: <code>http://localhost:8080/video</code> &nbsp;•&nbsp; En EdmaCam Pro PC puedes conectar por <b>USB (1 Clic)</b> o por <b>Wi-Fi Auto-Discovery</b>.</p>" +
                "</div><script>" +
                "function cmd(q){fetch('/control?'+q).then(r=>r.json()).then(upd).catch(()=>{});}" +
                "function upd(d){if(!d)return;document.getElementById('fps').textContent=d.fps+' FPS';document.getElementById('res').textContent=d.width+'×'+d.height+' ('+d.rotation+'°)';document.getElementById('bat').textContent='🔋 '+d.battery+'%';}" +
                "setInterval(()=>fetch('/status').then(r=>r.json()).then(upd).catch(()=>{}),1500);" +
                "</script></body></html>";

        byte[] b = html.getBytes("UTF-8");
        String header = "HTTP/1.0 200 OK\r\n" +
                "Server: EdmaCam Mobile\r\n" +
                "Content-Type: text/html; charset=utf-8\r\n" +
                "Content-Length: " + b.length + "\r\n" +
                "Access-Control-Allow-Origin: *\r\n\r\n";
        out.write(header.getBytes("UTF-8"));
        out.write(b);
        out.flush();
    }
}

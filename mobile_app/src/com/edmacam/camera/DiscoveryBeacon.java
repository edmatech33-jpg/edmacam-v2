package com.edmacam.camera;

import android.content.Context;
import android.net.wifi.WifiManager;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DiscoveryBeacon {

    private static final int DISCOVERY_PORT = 8889;
    private static final String BEACON_PREFIX = "EDMACAM_BEACON|";
    private final int httpPort;
    private final Context context;
    private volatile boolean isRunning = false;
    private Thread broadcastThread;
    private Thread listenThread;
    private DatagramSocket socket;
    private WifiManager.MulticastLock multicastLock;
    private ExecutorService oneShotExecutor;

    public DiscoveryBeacon(Context context, int httpPort) {
        this.context = context;
        this.httpPort = httpPort;
    }

    public synchronized void start() {
        if (isRunning) return;
        isRunning = true;
        oneShotExecutor = Executors.newSingleThreadExecutor();

        try {
            WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                multicastLock = wm.createMulticastLock("EdmaCamMulticastLock");
                multicastLock.setReferenceCounted(true);
                multicastLock.acquire();
            }
        } catch (Exception ignored) {}

        openSocket();

        // Periodic Broadcast Thread (Heartbeat every 1.5 seconds)
        broadcastThread = new Thread(new Runnable() {
            @Override
            public void run() {
                while (isRunning) {
                    sendBroadcastPacket();
                    try {
                        Thread.sleep(1500);
                    } catch (InterruptedException e) {
                        break;
                    }
                }
            }
        }, "EdmaCam-DiscoveryBroadcast");
        broadcastThread.start();

        // Listen Thread for instant PC Ping response
        listenThread = new Thread(new Runnable() {
            @Override
            public void run() {
                byte[] buf = new byte[256];
                while (isRunning) {
                    try {
                        if (socket == null || socket.isClosed()) {
                            Thread.sleep(1000);
                            continue;
                        }
                        DatagramPacket incoming = new DatagramPacket(buf, buf.length);
                        socket.receive(incoming);
                        String msg = new String(incoming.getData(), 0, incoming.getLength());
                        if (msg.startsWith("EDMACAM_PING")) {
                            byte[] reply = buildPayload();
                            DatagramPacket out = new DatagramPacket(
                                    reply, reply.length,
                                    incoming.getAddress(),
                                    incoming.getPort()
                            );
                            socket.send(out);
                        }
                    } catch (Exception ignored) {
                        if (!isRunning) break;
                    }
                }
            }
        }, "EdmaCam-DiscoveryListen");
        listenThread.start();
    }

    private synchronized void openSocket() {
        try {
            if (socket != null && !socket.isClosed()) return;
            socket = new DatagramSocket(DISCOVERY_PORT);
            socket.setBroadcast(true);
            socket.setReuseAddress(true);
        } catch (Exception e) {
            try {
                socket = new DatagramSocket();
                socket.setBroadcast(true);
            } catch (Exception ignored) {}
        }
    }

    private byte[] buildPayload() {
        return (BEACON_PREFIX + httpPort + "|EdmaCam Celular v1.6.0").getBytes();
    }

    private void sendBroadcastPacket() {
        try {
            if (socket == null || socket.isClosed()) {
                openSocket();
            }
            if (socket != null && !socket.isClosed()) {
                byte[] data = buildPayload();
                DatagramPacket packet = new DatagramPacket(
                        data, data.length,
                        InetAddress.getByName("255.255.255.255"),
                        DISCOVERY_PORT
                );
                socket.send(packet);
            }
        } catch (Exception ignored) {}
    }

    /** Immediately broadcasts presence (called when Wi-Fi connects or user taps refresh). */
    public void triggerBeaconNow() {
        if (!isRunning || oneShotExecutor == null || oneShotExecutor.isShutdown()) return;
        oneShotExecutor.execute(new Runnable() {
            @Override
            public void run() {
                sendBroadcastPacket();
            }
        });
    }

    public synchronized void stop() {
        isRunning = false;
        if (broadcastThread != null) {
            broadcastThread.interrupt();
        }
        if (listenThread != null) {
            listenThread.interrupt();
        }
        if (oneShotExecutor != null) {
            oneShotExecutor.shutdownNow();
        }
        try {
            if (socket != null && !socket.isClosed()) {
                socket.close();
            }
        } catch (Exception ignored) {}

        if (multicastLock != null && multicastLock.isHeld()) {
            try {
                multicastLock.release();
            } catch (Exception ignored) {}
        }
    }
}

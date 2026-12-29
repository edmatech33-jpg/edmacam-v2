package com.edmacam.camera;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.MeteringRectangle;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaCodec;
import android.net.ConnectivityManager;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Range;
import android.util.Size;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends Activity implements SurfaceHolder.Callback, StreamServer.ControlListener {

    private static final int PORT = 8080;
    private static final int PERMISSION_REQ_CODE = 1001;
    private static final String ACTION_USB_STATE = "android.hardware.usb.action.USB_STATE";

    // Preview & Overlay Views
    private FrameLayout previewContainer;
    private SurfaceView cameraSurface;
    private SurfaceHolder surfaceHolder;
    private volatile boolean isSurfaceValid = false;
    private View thirdsGridOverlay;
    private View focusRing;

    // Studio HUD Views
    private View uiContainer;
    private View topHeaderCard;
    private View minimalHudPill;
    private View minimalStatusDot;
    private TextView minimalHudText;
    private View bottomControlsContainer;

    // Header & Telemetry
    private TextView camLensBadge;
    private View statusPill;
    private View statusDot;
    private TextView statusBadge;
    private View btnRefreshNet;
    private View btnToggleHud;
    private TextView fpsText;
    private TextView resText;
    private TextView clientsText;
    private TextView batteryText;

    // Dual Connection Cards
    private View usbConnCard;
    private TextView usbStatusLabel;
    private TextView usbUrlText;
    private View wifiConnCard;
    private TextView wifiStatusLabel;
    private TextView wifiUrlText;

    // Quick Tuning Strip
    private TextView zoomChip1;
    private TextView zoomChip15;
    private TextView zoomChip2;
    private TextView btnQuality;
    private TextView btnExposure;
    private View btnMirror;
    private View btnGrid;

    // Primary Studio Dock
    private View btnSwitchCam;
    private TextView txtSwitchCam;
    private View btnTorch;
    private TextView txtTorch;
    private View btnResolution;
    private TextView txtResolution;
    private View btnRotate;
    private TextView txtRotate;
    private View btnDimmer;

    // OLED Dimmer Overlay
    private View dimmerOverlay;
    private TextView dimmerStatusText;

    // Camera2 State
    private CameraManager cameraManager;
    private HandlerThread cameraThread;
    private Handler cameraHandler;
    private final Object cameraLock = new Object();
    private CameraDevice cameraDevice;
    private CameraCaptureSession captureSession;
    private CaptureRequest.Builder previewRequestBuilder;
    private ImageReader imageReader;
    private final AtomicInteger cameraGen = new AtomicInteger(0);

    private boolean isFrontCamera = false;
    private String activeCameraId = null;
    private int sensorOrientation = 90;
    private boolean hasFlashUnit = false;
    private Rect activeArraySize = null;
    private int previewWidth = 1280;
    private int previewHeight = 720;

    private boolean isTorchOn = false;
    private boolean isDimmed = false;
    private boolean isHudMinimal = false;
    private boolean isGridVisible = false;
    private boolean isMirrored = false;
    private int streamRotation = 0; // 0, 90, 180, 270

    private int requestedWidth = 1280;
    private int requestedHeight = 720;
    private int targetWidth = 1280;
    private int targetHeight = 720;
    private int jpegQuality = 70; // 50 (Fluido), 70 (Balance), 85 (Nítido)

    // Zoom & Exposure State
    private boolean zoomSupported = false;
    private float maxDigitalZoom = 1.0f;
    private float currentZoomScale = 1.0f;
    private int minExposure = 0;
    private int maxExposure = 0;
    private int currentExposure = 0;
    private int activeAfMode = CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO;
    private boolean supportsAfTrigger = false;

    // Pipeline Buffers & Executors (Zero-GC at up to 4K 3840x2160)
    private final ExecutorService compressExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isCompressing = new AtomicBoolean(false);
    private final ByteArrayOutputStream jpegOutputStream = new ByteArrayOutputStream(524288);
    private byte[] nv21Buffer = null;
    private byte[] transformedBuffer = null;
    private byte[] rowTempY = null;
    private byte[] rowTempU = null;
    private byte[] rowTempV = null;

    // Hardware H.264 (used while a PC is connected to /h264; JPEG otherwise)
    private volatile H264Encoder h264Encoder = null;
    private String h264FailedFor = null; // camera + size this phone could not encode
    private volatile int h264Bitrate = 0;
    private volatile int h264TargetBitrate = 0;
    private volatile long lastCongestionMs = 0;
    private final AtomicInteger h264FramesInSession = new AtomicInteger(0);

    // Network, USB, Battery & Power Locks
    private StreamServer streamServer;
    private DiscoveryBeacon discoveryBeacon;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private WifiManager.WifiLock wifiLowLatencyLock;

    private volatile boolean isUsbConnected = false;
    private volatile String currentWifiIp = null;
    private volatile int batteryLevel = 100;
    private volatile boolean isCharging = false;
    private boolean receiverRegistered = false;
    private int statsTickCount = 0;

    // FPS Counter
    private long lastFpsTime = System.currentTimeMillis();
    private int frameCounter = 0;
    private int currentFps = 0;

    // Touch / Pinch Gestures
    private ScaleGestureDetector scaleGestureDetector;
    private float touchDownX = 0f;
    private float touchDownY = 0f;
    private boolean wasScaling = false;

    private final BroadcastReceiver systemReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            String action = intent.getAction();
            if (ACTION_USB_STATE.equals(action)) {
                isUsbConnected = intent.getBooleanExtra("connected", false);
                updateNetworkInfo();
            } else if (ConnectivityManager.CONNECTIVITY_ACTION.equals(action)) {
                updateNetworkInfo();
                if (discoveryBeacon != null) {
                    discoveryBeacon.triggerBeaconNow();
                }
            } else if (Intent.ACTION_BATTERY_CHANGED.equals(action)) {
                updateBatteryFromIntent(intent);
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_main);

        cameraManager = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
        startCameraThread();

        bindViews();
        setupListeners();
        setupTouchGestures();
        acquirePowerLocks();
        registerSystemReceivers();

        try {
            streamServer = new StreamServer(PORT, this);
            streamServer.start();

            discoveryBeacon = new DiscoveryBeacon(this, PORT);
            discoveryBeacon.start();
        } catch (Exception e) {
            Toast.makeText(this, "Error iniciando servidor: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }

        updateNetworkInfo();
        updateTuningUI();
        startStatsTimer();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(android.Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.CAMERA}, PERMISSION_REQ_CODE);
                return;
            }
        }

        surfaceHolder = cameraSurface.getHolder();
        surfaceHolder.addCallback(this);
    }

    private void startCameraThread() {
        if (cameraThread == null) {
            cameraThread = new HandlerThread("EdmaCam-Camera2");
            cameraThread.start();
            cameraHandler = new Handler(cameraThread.getLooper());
        }
    }

    private void stopCameraThread() {
        if (cameraThread != null) {
            cameraThread.quitSafely();
            try {
                cameraThread.join(600);
            } catch (InterruptedException ignored) {}
            cameraThread = null;
            cameraHandler = null;
        }
    }

    private void bindViews() {
        previewContainer = (FrameLayout) findViewById(R.id.previewContainer);
        cameraSurface = (SurfaceView) findViewById(R.id.cameraSurface);
        thirdsGridOverlay = findViewById(R.id.thirdsGridOverlay);
        focusRing = findViewById(R.id.focusRing);

        uiContainer = findViewById(R.id.uiContainer);
        topHeaderCard = findViewById(R.id.topHeaderCard);
        minimalHudPill = findViewById(R.id.minimalHudPill);
        minimalStatusDot = findViewById(R.id.minimalStatusDot);
        minimalHudText = (TextView) findViewById(R.id.minimalHudText);
        bottomControlsContainer = findViewById(R.id.bottomControlsContainer);

        camLensBadge = (TextView) findViewById(R.id.camLensBadge);
        statusPill = findViewById(R.id.statusPill);
        statusDot = findViewById(R.id.statusDot);
        statusBadge = (TextView) findViewById(R.id.statusBadge);
        btnRefreshNet = findViewById(R.id.btnRefreshNet);
        btnToggleHud = findViewById(R.id.btnToggleHud);

        fpsText = (TextView) findViewById(R.id.fpsText);
        resText = (TextView) findViewById(R.id.resText);
        clientsText = (TextView) findViewById(R.id.clientsText);
        batteryText = (TextView) findViewById(R.id.batteryText);

        usbConnCard = findViewById(R.id.usbConnCard);
        usbStatusLabel = (TextView) findViewById(R.id.usbStatusLabel);
        usbUrlText = (TextView) findViewById(R.id.usbUrlText);
        wifiConnCard = findViewById(R.id.wifiConnCard);
        wifiStatusLabel = (TextView) findViewById(R.id.wifiStatusLabel);
        wifiUrlText = (TextView) findViewById(R.id.wifiUrlText);

        zoomChip1 = (TextView) findViewById(R.id.zoomChip1);
        zoomChip15 = (TextView) findViewById(R.id.zoomChip15);
        zoomChip2 = (TextView) findViewById(R.id.zoomChip2);
        btnQuality = (TextView) findViewById(R.id.btnQuality);
        btnExposure = (TextView) findViewById(R.id.btnExposure);
        btnMirror = findViewById(R.id.btnMirror);
        btnGrid = findViewById(R.id.btnGrid);

        btnSwitchCam = findViewById(R.id.btnSwitchCam);
        txtSwitchCam = (TextView) findViewById(R.id.txtSwitchCam);
        btnTorch = findViewById(R.id.btnTorch);
        txtTorch = (TextView) findViewById(R.id.txtTorch);
        btnResolution = findViewById(R.id.btnResolution);
        txtResolution = (TextView) findViewById(R.id.txtResolution);
        btnRotate = findViewById(R.id.btnRotate);
        txtRotate = (TextView) findViewById(R.id.txtRotate);
        btnDimmer = findViewById(R.id.btnDimmer);

        dimmerOverlay = findViewById(R.id.dimmerOverlay);
        dimmerStatusText = (TextView) findViewById(R.id.dimmerStatusText);
    }

    private void setupListeners() {
        btnSwitchCam.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { onToggleCamera(); }
        });

        btnTorch.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { onToggleTorch(); }
        });

        btnResolution.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { cycleResolution(); }
        });

        btnRotate.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { onSetRotation(-1); }
        });

        btnDimmer.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { toggleDimmer(true); }
        });

        dimmerOverlay.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { toggleDimmer(false); }
        });

        btnRefreshNet.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                updateNetworkInfo();
                if (discoveryBeacon != null) {
                    discoveryBeacon.triggerBeaconNow();
                }
                Toast.makeText(MainActivity.this, "Red y señal Wi-Fi/USB actualizadas", Toast.LENGTH_SHORT).show();
            }
        });

        btnToggleHud.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { toggleMinimalHud(true); }
        });

        minimalHudPill.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { toggleMinimalHud(false); }
        });

        usbConnCard.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                copyToClipboard("URL USB EdmaCam", "http://localhost:" + PORT + "/video");
            }
        });

        wifiConnCard.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (currentWifiIp != null && !currentWifiIp.isEmpty()) {
                    copyToClipboard("URL Wi-Fi EdmaCam", "http://" + currentWifiIp + ":" + PORT + "/video");
                } else {
                    Toast.makeText(MainActivity.this, "Sin Wi-Fi activo. Usa el cable USB (1 Clic en PC).", Toast.LENGTH_SHORT).show();
                }
            }
        });

        zoomChip1.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { onSetZoomScale(1.0f); }
        });
        zoomChip15.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { onSetZoomScale(1.5f); }
        });
        zoomChip2.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { onSetZoomScale(2.0f); }
        });

        btnQuality.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (jpegQuality <= 55) {
                    onSetJpegQuality(70);
                } else if (jpegQuality <= 75) {
                    onSetJpegQuality(85);
                } else {
                    onSetJpegQuality(50);
                }
            }
        });

        btnExposure.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (maxExposure <= minExposure) {
                    Toast.makeText(MainActivity.this, "Exposición manual no soportada en este lente", Toast.LENGTH_SHORT).show();
                    return;
                }
                int step = Math.max(1, (maxExposure - minExposure) / 4);
                int next = currentExposure + step;
                if (next > maxExposure) next = minExposure;
                onSetExposureStep(next);
            }
        });

        btnMirror.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { onToggleMirror(); }
        });

        btnGrid.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                isGridVisible = !isGridVisible;
                thirdsGridOverlay.setVisibility(isGridVisible ? View.VISIBLE : View.GONE);
                btnGrid.setBackgroundResource(isGridVisible ? R.drawable.bg_btn_cyan : R.drawable.bg_zoom_chip);
            }
        });
    }

    private void setupTouchGestures() {
        scaleGestureDetector = new ScaleGestureDetector(this, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override
            public boolean onScaleBegin(ScaleGestureDetector detector) {
                wasScaling = true;
                return true;
            }

            @Override
            public boolean onScale(ScaleGestureDetector detector) {
                if (zoomSupported) {
                    float factor = detector.getScaleFactor();
                    float nextScale = Math.max(1.0f, Math.min(maxDigitalZoom, currentZoomScale * factor));
                    applyZoomScaleInternal(nextScale);
                }
                return true;
            }
        });

        previewContainer.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent event) {
                scaleGestureDetector.onTouchEvent(event);
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        touchDownX = event.getX();
                        touchDownY = event.getY();
                        wasScaling = false;
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!wasScaling && event.getPointerCount() == 1) {
                            float dx = Math.abs(event.getX() - touchDownX);
                            float dy = Math.abs(event.getY() - touchDownY);
                            if (dx < 24 && dy < 24) {
                                triggerTouchFocus(event.getX(), event.getY());
                            }
                        }
                        return true;
                }
                return true;
            }
        });
    }

    private void acquirePowerLocks() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "EdmaCam:StreamWakeLock");
                wakeLock.acquire();
            }
        } catch (Exception ignored) {}

        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "EdmaCam:WifiPerfLock");
                wifiLock.acquire();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    // Fewer Wi-Fi pauses while the app is on screen; wifiLock covers the rest
                    wifiLowLatencyLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_LOW_LATENCY, "EdmaCam:WifiLowLatency");
                    wifiLowLatencyLock.acquire();
                }
            }
        } catch (Exception ignored) {}
    }

    private void registerSystemReceivers() {
        IntentFilter filter = new IntentFilter();
        filter.addAction(ACTION_USB_STATE);
        filter.addAction(ConnectivityManager.CONNECTIVITY_ACTION);
        filter.addAction(Intent.ACTION_BATTERY_CHANGED);
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(systemReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                registerReceiver(systemReceiver, filter);
            }
            receiverRegistered = true;
        } catch (Exception ignored) {}

        try {
            Intent usbSticky = registerReceiver(null, new IntentFilter(ACTION_USB_STATE));
            if (usbSticky != null) {
                isUsbConnected = usbSticky.getBooleanExtra("connected", false);
            }
            Intent batSticky = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (batSticky != null) {
                updateBatteryFromIntent(batSticky);
            }
        } catch (Exception ignored) {}
    }

    private void updateBatteryFromIntent(Intent intent) {
        int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        if (level >= 0 && scale > 0) {
            batteryLevel = (int) ((level * 100f) / scale);
        }
        isCharging = (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);

        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                String prefix = isCharging ? "⚡ " : "";
                batteryText.setText(prefix + batteryLevel + "%");
                if (batteryLevel <= 20 && !isCharging) {
                    batteryText.setTextColor(0xFFEF4444);
                } else if (isCharging) {
                    batteryText.setTextColor(0xFF22D3EE);
                } else {
                    batteryText.setTextColor(0xFF10B981);
                }
            }
        });
    }

    private void copyToClipboard(String label, String text) {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText(label, text));
                Toast.makeText(this, "Copiado: " + text, Toast.LENGTH_SHORT).show();
            }
        } catch (Exception ignored) {}
    }

    private void toggleMinimalHud(boolean minimal) {
        isHudMinimal = minimal;
        if (minimal) {
            topHeaderCard.setVisibility(View.GONE);
            bottomControlsContainer.setVisibility(View.GONE);
            minimalHudPill.setVisibility(View.VISIBLE);
        } else {
            topHeaderCard.setVisibility(View.VISIBLE);
            bottomControlsContainer.setVisibility(View.VISIBLE);
            minimalHudPill.setVisibility(View.GONE);
        }
    }

    private void toggleDimmer(boolean dim) {
        isDimmed = dim;
        if (dim) {
            dimmerOverlay.setVisibility(View.VISIBLE);
            uiContainer.setVisibility(View.GONE);
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.screenBrightness = 0.01f;
            getWindow().setAttributes(lp);
        } else {
            dimmerOverlay.setVisibility(View.GONE);
            uiContainer.setVisibility(View.VISIBLE);
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.screenBrightness = -1f;
            getWindow().setAttributes(lp);
        }
    }

    private void cycleResolution() {
        if (requestedWidth == 1280) {
            onChangeResolution(1920, 1080);
        } else if (requestedWidth == 1920) {
            onChangeResolution(3840, 2160);
        } else if (requestedWidth >= 3000) {
            onChangeResolution(640, 480);
        } else {
            onChangeResolution(1280, 720);
        }
    }

    private void updateNetworkInfo() {
        currentWifiIp = getLocalIpAddress();

        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (isUsbConnected) {
                    usbConnCard.setBackgroundResource(R.drawable.bg_conn_chip_usb_on);
                    usbStatusLabel.setText("USB • CONECTADO");
                    usbStatusLabel.setTextColor(0xFF10B981);
                } else {
                    usbConnCard.setBackgroundResource(R.drawable.bg_conn_chip);
                    usbStatusLabel.setText("USB • LISTO");
                    usbStatusLabel.setTextColor(0xFFCBD5E1);
                }
                usbUrlText.setText("localhost:" + PORT + "/video");

                if (currentWifiIp != null && !currentWifiIp.isEmpty()) {
                    wifiConnCard.setBackgroundResource(R.drawable.bg_conn_chip_wifi_on);
                    wifiStatusLabel.setText("WI-FI • ACTIVO");
                    wifiStatusLabel.setTextColor(0xFF22D3EE);
                    wifiUrlText.setText(currentWifiIp + ":" + PORT + "/video");
                } else {
                    wifiConnCard.setBackgroundResource(R.drawable.bg_conn_chip);
                    wifiStatusLabel.setText("WI-FI • SIN RED");
                    wifiStatusLabel.setTextColor(0xFF8896AB);
                    wifiUrlText.setText("Usa cable USB");
                }
            }
        });
    }

    private void startStatsTimer() {
        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                long now = System.currentTimeMillis();
                long elapsed = now - lastFpsTime;
                if (elapsed >= 1000) {
                    currentFps = (int) ((frameCounter * 1000L) / elapsed);
                    frameCounter = 0;
                    lastFpsTime = now;

                    int clients = streamServer != null ? streamServer.getClientCount() : 0;

                    if (isDimmed) {
                        if (clients > 0) {
                            dimmerStatusText.setText("● TRANSMITIENDO (" + clients + " PC) • " + currentFps + " FPS");
                            dimmerStatusText.setTextColor(0x8810B981);
                        } else {
                            dimmerStatusText.setText("● MODO AHORRO OLED • " + currentFps + " FPS");
                            dimmerStatusText.setTextColor(0x6606B6D4);
                        }
                    } else {
                        fpsText.setText(currentFps + " FPS");
                        fpsText.setTextColor(currentFps >= 24 ? 0xFF10B981 : 0xFFF59E0B);

                        int outW = (streamRotation == 90 || streamRotation == 270) ? targetHeight : targetWidth;
                        int outH = (streamRotation == 90 || streamRotation == 270) ? targetWidth : targetHeight;
                        resText.setText(outW + "×" + outH);
                        clientsText.setText(clients + (clients == 1 ? " PC" : " PCs"));

                        if (clients > 0) {
                            statusPill.setBackgroundResource(R.drawable.bg_status_live);
                            statusDot.setBackgroundResource(R.drawable.dot_live);
                            statusBadge.setText("EN VIVO (" + clients + ")");
                            statusBadge.setTextColor(0xFF22C55E);

                            minimalStatusDot.setBackgroundResource(R.drawable.dot_live);
                            minimalHudText.setText("EN VIVO (" + clients + ") • " + currentFps + " FPS • Mostrar");
                        } else {
                            statusPill.setBackgroundResource(R.drawable.bg_status_ready);
                            statusDot.setBackgroundResource(R.drawable.dot_ready);
                            statusBadge.setText("LISTO");
                            statusBadge.setTextColor(0xFF22D3EE);

                            minimalStatusDot.setBackgroundResource(R.drawable.dot_ready);
                            minimalHudText.setText("LISTO • " + currentFps + " FPS • Mostrar");
                        }
                    }
                }
                statsTickCount++;
                recoverH264Bitrate();
                if (statsTickCount % 3 == 0) {
                    try {
                        Intent usbSticky = registerReceiver(null, new IntentFilter(ACTION_USB_STATE));
                        if (usbSticky != null) {
                            isUsbConnected = usbSticky.getBooleanExtra("connected", false);
                        }
                    } catch (Exception ignored) {}
                    updateNetworkInfo();
                }
                mainHandler.postDelayed(this, 1000);
            }
        }, 1000);
    }

    private String resolveCameraId(boolean frontFacing) throws CameraAccessException {
        if (cameraManager == null) return null;
        String[] ids = cameraManager.getCameraIdList();
        if (ids == null || ids.length == 0) return null;
        int wantedFacing = frontFacing
                ? CameraCharacteristics.LENS_FACING_FRONT
                : CameraCharacteristics.LENS_FACING_BACK;
        for (String id : ids) {
            CameraCharacteristics cc = cameraManager.getCameraCharacteristics(id);
            Integer facing = cc.get(CameraCharacteristics.LENS_FACING);
            if (facing != null && facing == wantedFacing) {
                return id;
            }
        }
        return ids[0];
    }

    private Size selectBestYuvSize(Size[] sizes, int reqW, int reqH) {
        if (sizes == null || sizes.length == 0) return new Size(1280, 720);
        for (Size s : sizes) {
            if (s.getWidth() == reqW && s.getHeight() == reqH) {
                return s;
            }
        }
        if (reqW >= 3000) {
            // Prefer 4K UHD (3840x2160) or DCI 4K (4096x2160), avoiding oversized still-photo sizes (>4096w)
            Size bestUhd = null;
            int minDiff = Integer.MAX_VALUE;
            for (Size s : sizes) {
                int w = s.getWidth();
                int h = s.getHeight();
                if (w >= 3840 && w <= 4096 && h >= 2000 && h <= 2304) {
                    int diff = Math.abs(w - 3840) + Math.abs(h - 2160);
                    if (diff < minDiff) {
                        minDiff = diff;
                        bestUhd = s;
                    }
                }
            }
            if (bestUhd != null) return bestUhd;
        }

        // Closest size <= 4096x2304 (prefers >= target if matching ratio, else largest supported <= req)
        Size best = null;
        int minDiff = Integer.MAX_VALUE;
        for (Size s : sizes) {
            int w = s.getWidth();
            int h = s.getHeight();
            if (w > 4096 || h > 2304) continue;
            int diff = Math.abs(w - reqW) + Math.abs(h - reqH);
            if (diff < minDiff) {
                minDiff = diff;
                best = s;
            }
        }
        return best != null ? best : sizes[0];
    }

    private Size selectBestPreviewSize(Size[] sizes, int streamW, int streamH) {
        if (sizes == null || sizes.length == 0) return new Size(1280, 720);
        float targetRatio = (float) streamW / Math.max(1f, (float) streamH);
        Size bestMatch = null;
        int bestArea = 0;
        for (Size s : sizes) {
            int w = s.getWidth();
            int h = s.getHeight();
            if (w > 1920 || h > 1080) continue; // Phone screen preview capped at 1080p for 4K headroom
            float ratio = (float) w / Math.max(1f, (float) h);
            if (Math.abs(ratio - targetRatio) < 0.06f) {
                int area = w * h;
                if (area > bestArea) {
                    bestArea = area;
                    bestMatch = s;
                }
            }
        }
        if (bestMatch != null) return bestMatch;
        for (Size s : sizes) {
            if (s.getWidth() <= 1920 && s.getHeight() <= 1080) {
                return s;
            }
        }
        return sizes[0];
    }

    private Range<Integer> pickBestFpsRange(CameraCharacteristics cc, boolean limitTo30) {
        try {
            Range<Integer>[] ranges = cc.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            if (ranges == null || ranges.length == 0) return null;
            Range<Integer> best = ranges[0];
            int capUpper = limitTo30 ? 30 : 60;
            for (Range<Integer> r : ranges) {
                int upper = r.getUpper();
                int lower = r.getLower();
                if (upper > capUpper) continue;
                int bestUpper = best.getUpper();
                int bestLower = best.getLower();
                if (bestUpper > capUpper || upper > bestUpper || (upper == bestUpper && lower > bestLower)) {
                    best = r;
                }
            }
            return best;
        } catch (Exception ignored) {
            return null;
        }
    }

    private void startCamera() {
        stopCamera();
        startCameraThread();
        final int gen = cameraGen.incrementAndGet();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                    checkSelfPermission(android.Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            if (cameraManager == null) return;

            final String camId = resolveCameraId(isFrontCamera);
            if (camId == null) {
                Toast.makeText(this, "No se detectó cámara en el dispositivo", Toast.LENGTH_SHORT).show();
                return;
            }
            activeCameraId = camId;

            final CameraCharacteristics cc = cameraManager.getCameraCharacteristics(camId);
            Integer orient = cc.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensorOrientation = (orient != null) ? orient : 90;
            Boolean flashAvail = cc.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            hasFlashUnit = Boolean.TRUE.equals(flashAvail);

            activeArraySize = cc.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
            Float maxZoomVal = cc.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM);
            maxDigitalZoom = (maxZoomVal != null && maxZoomVal > 1.0f) ? Math.min(4.0f, maxZoomVal) : 1.0f;
            zoomSupported = (activeArraySize != null && maxDigitalZoom > 1.05f);
            if (currentZoomScale > maxDigitalZoom) currentZoomScale = 1.0f;

            Range<Integer> aeRange = cc.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_RANGE);
            if (aeRange != null) {
                minExposure = aeRange.getLower();
                maxExposure = aeRange.getUpper();
            } else {
                minExposure = 0;
                maxExposure = 0;
            }
            if (currentExposure < minExposure || currentExposure > maxExposure) {
                currentExposure = 0;
            }

            int[] afModes = cc.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
            activeAfMode = CaptureRequest.CONTROL_AF_MODE_OFF;
            supportsAfTrigger = false;
            if (afModes != null) {
                for (int m : afModes) {
                    if (m == CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO) {
                        activeAfMode = m;
                        break;
                    } else if (m == CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE) {
                        activeAfMode = m;
                    } else if (m == CaptureRequest.CONTROL_AF_MODE_AUTO && activeAfMode == CaptureRequest.CONTROL_AF_MODE_OFF) {
                        activeAfMode = m;
                    }
                }
                for (int m : afModes) {
                    if (m == CaptureRequest.CONTROL_AF_MODE_AUTO) {
                        supportsAfTrigger = true;
                        break;
                    }
                }
            }

            StreamConfigurationMap map = cc.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            if (map == null) return;

            Size yuvSize = selectBestYuvSize(map.getOutputSizes(ImageFormat.YUV_420_888), requestedWidth, requestedHeight);
            targetWidth = yuvSize.getWidth();
            targetHeight = yuvSize.getHeight();

            final Surface h264Surface = startH264IfRequested(map, camId, gen);

            Size pSize = selectBestPreviewSize(map.getOutputSizes(SurfaceHolder.class), targetWidth, targetHeight);
            previewWidth = pSize.getWidth();
            previewHeight = pSize.getHeight();

            if (requestedWidth >= 3000 && targetWidth < 3000) {
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        Toast.makeText(MainActivity.this,
                                "Esta cámara soporta máx " + targetWidth + "×" + targetHeight,
                                Toast.LENGTH_SHORT).show();
                    }
                });
            }

            // Prepare ImageReader for full stream (up to 4K 3840x2160)
            final int w = targetWidth;
            final int h = targetHeight;
            final ImageReader reader = h264Surface != null ? null : ImageReader.newInstance(w, h, ImageFormat.YUV_420_888, 3);
            if (reader != null) reader.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
                @Override
                public void onImageAvailable(ImageReader r) {
                    if (gen != cameraGen.get()) return;
                    final Image image;
                    try {
                        image = r.acquireLatestImage();
                    } catch (Exception e) {
                        return;
                    }
                    if (image == null) return;

                    if (!isCompressing.compareAndSet(false, true)) {
                        image.close();
                        return;
                    }

                    final int q = jpegQuality;
                    final int rot = streamRotation;
                    final boolean mir = isMirrored;
                    final long captureUs = H264Encoder.toElapsedRealtimeUs(image.getTimestamp());

                    compressExecutor.execute(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                if (gen != cameraGen.get() || streamServer == null) return;
                                int neededSize = (w * h * 3) / 2;
                                if (nv21Buffer == null || nv21Buffer.length != neededSize) {
                                    nv21Buffer = new byte[neededSize];
                                }
                                yuv420ToNv21(image, nv21Buffer, w, h);
                                image.close();

                                byte[] encodeBytes = nv21Buffer;
                                int outW = w;
                                int outH = h;

                                if (rot != 0 || mir) {
                                    if (transformedBuffer == null || transformedBuffer.length != neededSize) {
                                        transformedBuffer = new byte[neededSize];
                                    }
                                    transformNV21(nv21Buffer, transformedBuffer, w, h, rot, mir);
                                    encodeBytes = transformedBuffer;
                                    if (rot == 90 || rot == 270) {
                                        outW = h;
                                        outH = w;
                                    }
                                }

                                YuvImage yuv = new YuvImage(encodeBytes, ImageFormat.NV21, outW, outH, null);
                                jpegOutputStream.reset();
                                yuv.compressToJpeg(new Rect(0, 0, outW, outH), q, jpegOutputStream);
                                streamServer.updateFrame(jpegOutputStream.toByteArray(), captureUs);
                                frameCounter++;
                            } catch (Exception ignored) {
                            } finally {
                                try { image.close(); } catch (Exception ignored) {}
                                isCompressing.set(false);
                            }
                        }
                    });
                }
            }, cameraHandler);

            synchronized (cameraLock) {
                imageReader = reader;
            }

            // Size SurfaceView & buffer on UI thread before opening session
            if (surfaceHolder != null && isSurfaceValid) {
                surfaceHolder.setFixedSize(previewWidth, previewHeight);
            }
            adjustPreviewAspectRatio();
            updateCameraControlsUI();

            // H.264 at 1080p and up runs at 30 FPS, the same rate the PC records
            final Range<Integer> fpsRange = pickBestFpsRange(cc, targetWidth >= (h264Surface != null ? 1900 : 3000));
            final Surface streamSurface = h264Surface != null ? h264Surface : reader.getSurface();

            cameraManager.openCamera(camId, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice device) {
                    if (gen != cameraGen.get()) {
                        device.close();
                        return;
                    }
                    synchronized (cameraLock) {
                        cameraDevice = device;
                    }
                    createCaptureSessionInternal(device, streamSurface, fpsRange, gen);
                }

                @Override
                public void onDisconnected(CameraDevice device) {
                    device.close();
                    synchronized (cameraLock) {
                        if (cameraDevice == device) cameraDevice = null;
                    }
                }

                @Override
                public void onError(CameraDevice device, int error) {
                    device.close();
                    synchronized (cameraLock) {
                        if (cameraDevice == device) cameraDevice = null;
                    }
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(MainActivity.this, "Error de cámara (" + error + ")", Toast.LENGTH_SHORT).show();
                        }
                    });
                }
            }, cameraHandler);

        } catch (Exception e) {
            Toast.makeText(this, "Error abriendo cámara: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private void createCaptureSessionInternal(final CameraDevice device, final Surface streamSurface,
                                              final Range<Integer> fpsRange, final int gen) {
        try {
            if (gen != cameraGen.get() || streamSurface == null) return;
            List<Surface> targets = new ArrayList<Surface>();
            final Surface previewSurface = (surfaceHolder != null && isSurfaceValid && surfaceHolder.getSurface() != null && surfaceHolder.getSurface().isValid())
                    ? surfaceHolder.getSurface()
                    : null;
            if (previewSurface != null) {
                targets.add(previewSurface);
            }
            targets.add(streamSurface);

            final CaptureRequest.Builder builder = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            if (previewSurface != null) {
                builder.addTarget(previewSurface);
            }
            builder.addTarget(streamSurface);

            applyCommonRequestParams(builder, fpsRange);

            device.createCaptureSession(targets, new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession session) {
                    if (gen != cameraGen.get()) {
                        session.close();
                        return;
                    }
                    synchronized (cameraLock) {
                        if (cameraDevice != device) {
                            session.close();
                            return;
                        }
                        captureSession = session;
                        previewRequestBuilder = builder;
                    }
                    try {
                        session.setRepeatingRequest(builder.build(), null, cameraHandler);
                    } catch (Exception ignored) {}
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession session) {
                    if (h264Encoder != null && gen == cameraGen.get()) {
                        fallBackToJpeg(gen);
                        return;
                    }
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(MainActivity.this, "No se pudo configurar sesión de cámara", Toast.LENGTH_SHORT).show();
                        }
                    });
                }
            }, cameraHandler);
        } catch (Exception ignored) {}
    }

    private void applyCommonRequestParams(CaptureRequest.Builder builder, Range<Integer> fpsRange) {
        builder.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
        builder.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);
        if (activeAfMode != CaptureRequest.CONTROL_AF_MODE_OFF) {
            builder.set(CaptureRequest.CONTROL_AF_MODE, activeAfMode);
        }
        if (fpsRange != null) {
            builder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, fpsRange);
        }
        if (hasFlashUnit && !isFrontCamera && isTorchOn) {
            builder.set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_TORCH);
        } else {
            builder.set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_OFF);
        }
        if (maxExposure > minExposure) {
            builder.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION, currentExposure);
        }
        applyZoomToBuilder(builder);
    }

    private void applyZoomToBuilder(CaptureRequest.Builder builder) {
        if (!zoomSupported || activeArraySize == null) return;
        float clamped = Math.max(1.0f, Math.min(maxDigitalZoom, currentZoomScale));
        int cropW = Math.round(activeArraySize.width() / clamped);
        int cropH = Math.round(activeArraySize.height() / clamped);
        int cx = activeArraySize.left + (activeArraySize.width() - cropW) / 2;
        int cy = activeArraySize.top + (activeArraySize.height() - cropH) / 2;
        builder.set(CaptureRequest.SCALER_CROP_REGION, new Rect(cx, cy, cx + cropW, cy + cropH));
    }

    private void updateRepeatingRequest() {
        synchronized (cameraLock) {
            if (captureSession == null || previewRequestBuilder == null) return;
            try {
                if (hasFlashUnit && !isFrontCamera && isTorchOn) {
                    previewRequestBuilder.set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_TORCH);
                } else {
                    previewRequestBuilder.set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_OFF);
                }
                if (maxExposure > minExposure) {
                    previewRequestBuilder.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION, currentExposure);
                }
                applyZoomToBuilder(previewRequestBuilder);
                captureSession.setRepeatingRequest(previewRequestBuilder.build(), null, cameraHandler);
            } catch (Exception ignored) {}
        }
    }

    private void stopCamera() {
        cameraGen.incrementAndGet();
        synchronized (cameraLock) {
            if (captureSession != null) {
                try {
                    captureSession.stopRepeating();
                    captureSession.abortCaptures();
                    captureSession.close();
                } catch (Exception ignored) {}
                captureSession = null;
            }
            previewRequestBuilder = null;
            if (cameraDevice != null) {
                try {
                    cameraDevice.close();
                } catch (Exception ignored) {}
                cameraDevice = null;
            }
            if (imageReader != null) {
                try {
                    imageReader.close();
                } catch (Exception ignored) {}
                imageReader = null;
            }
        }
        H264Encoder encoder = h264Encoder;
        h264Encoder = null;
        if (encoder != null) encoder.stop();
    }

    // ==================== Hardware H.264 ====================

    /** Starts the encoder at targetWidth x targetHeight when a PC asked for it; null means "use JPEG". */
    private Surface startH264IfRequested(StreamConfigurationMap map, String camId, final int gen) {
        if (streamServer == null || !streamServer.hasH264Clients()) return null;
        String key = camId + ":" + requestedWidth + "x" + requestedHeight;
        if (key.equals(h264FailedFor)) {
            streamServer.closeH264Clients();
            return null;
        }
        Size[] sizes = map.getOutputSizes(MediaCodec.class);
        if (sizes != null && sizes.length > 0) {
            Size size = selectBestYuvSize(sizes, requestedWidth, requestedHeight);
            final int w = size.getWidth();
            final int h = size.getHeight();
            final int fps = w >= 1900 ? 30 : 60;
            final int bitrate = w >= 3000 ? 35000000 : (w >= 1900 ? 14000000 : (w >= 1200 ? 9000000 : 4000000));
            H264Encoder encoder = new H264Encoder(new H264Encoder.Sink() {
                @Override
                public void onAccessUnit(byte[] annexB, boolean isKeyFrame, long captureUs) {
                    if (gen != cameraGen.get()) return;
                    frameCounter++;
                    h264FramesInSession.incrementAndGet();
                    streamServer.sendH264(annexB, isKeyFrame, captureUs, w, h, streamRotation, isMirrored);
                }

                @Override
                public void onEncoderFailed() {
                    fallBackToJpeg(gen);
                }
            });
            Surface surface = encoder.start(w, h, fps, bitrate);
            if (surface != null) {
                targetWidth = w;
                targetHeight = h;
                h264Bitrate = bitrate;
                h264TargetBitrate = bitrate;
                h264FramesInSession.set(0);
                h264Encoder = encoder;
                mainHandler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        if (gen == cameraGen.get() && h264FramesInSession.get() == 0) fallBackToJpeg(gen);
                    }
                }, 3500);
                return surface;
            }
        }
        h264FailedFor = key;
        streamServer.closeH264Clients();
        return null;
    }

    private void fallBackToJpeg(final int gen) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (gen != cameraGen.get()) return;
                h264FailedFor = activeCameraId + ":" + requestedWidth + "x" + requestedHeight;
                if (streamServer != null) streamServer.closeH264Clients();
                startCamera();
            }
        });
    }

    @Override
    public void onH264DemandChanged() {
        // Waiting a little before going back to JPEG avoids restarting the camera on a quick reconnect
        boolean wanted = streamServer != null && streamServer.hasH264Clients();
        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (!isSurfaceValid || streamServer == null) return;
                if (streamServer.hasH264Clients() != (h264Encoder != null)) startCamera();
            }
        }, wanted ? 0 : 1500);
    }

    @Override
    public void onH264KeyFrameNeeded() {
        H264Encoder encoder = h264Encoder;
        if (encoder != null) encoder.requestKeyFrame();
    }

    @Override
    public void onH264Congestion() {
        long now = SystemClock.elapsedRealtime();
        H264Encoder encoder = h264Encoder;
        if (encoder == null || now - lastCongestionMs < 1000) return;
        lastCongestionMs = now;
        h264Bitrate = Math.max(h264TargetBitrate / 5, (int) (h264Bitrate * 0.7f));
        encoder.setBitrate(h264Bitrate);
    }

    private void recoverH264Bitrate() {
        H264Encoder encoder = h264Encoder;
        if (encoder == null || h264Bitrate >= h264TargetBitrate) return;
        if (SystemClock.elapsedRealtime() - lastCongestionMs < 8000) return;
        h264Bitrate = Math.min(h264TargetBitrate, (int) (h264Bitrate * 1.05f));
        encoder.setBitrate(h264Bitrate);
    }

    @Override
    public long getClockUs() {
        return SystemClock.elapsedRealtimeNanos() / 1000L;
    }

    /** Fast row-buffered YUV_420_888 -> NV21 conversion (handles any Qualcomm/Exynos/MTK stride). */
    private void yuv420ToNv21(Image image, byte[] nv21, int width, int height) {
        Image.Plane[] planes = image.getPlanes();
        ByteBuffer yBuf = planes[0].getBuffer();
        ByteBuffer uBuf = planes[1].getBuffer();
        ByteBuffer vBuf = planes[2].getBuffer();

        int yRowStride = planes[0].getRowStride();
        int yPixelStride = planes[0].getPixelStride();
        int ySize = width * height;

        yBuf.rewind();
        if (yRowStride == width && yPixelStride == 1) {
            yBuf.get(nv21, 0, ySize);
        } else {
            if (rowTempY == null || rowTempY.length < yRowStride) {
                rowTempY = new byte[yRowStride];
            }
            int pos = 0;
            int cap = yBuf.remaining();
            for (int row = 0; row < height; row++) {
                int toRead = Math.min(yRowStride, cap - yBuf.position());
                if (toRead <= 0) break;
                yBuf.get(rowTempY, 0, toRead);
                if (yPixelStride == 1) {
                    System.arraycopy(rowTempY, 0, nv21, pos, Math.min(width, toRead));
                    pos += width;
                } else {
                    for (int col = 0; col < width; col++) {
                        nv21[pos++] = rowTempY[col * yPixelStride];
                    }
                }
            }
        }

        int uvWidth = width >> 1;
        int uvHeight = height >> 1;
        int uRowStride = planes[1].getRowStride();
        int uPixelStride = planes[1].getPixelStride();
        int vRowStride = planes[2].getRowStride();
        int vPixelStride = planes[2].getPixelStride();

        uBuf.rewind();
        vBuf.rewind();
        if (rowTempU == null || rowTempU.length < uRowStride) {
            rowTempU = new byte[uRowStride];
        }
        if (rowTempV == null || rowTempV.length < vRowStride) {
            rowTempV = new byte[vRowStride];
        }

        int uvPos = ySize;
        int uCap = uBuf.remaining();
        int vCap = vBuf.remaining();
        for (int row = 0; row < uvHeight; row++) {
            int uRead = Math.min(uRowStride, uCap - uBuf.position());
            int vRead = Math.min(vRowStride, vCap - vBuf.position());
            if (uRead <= 0 || vRead <= 0) break;
            uBuf.get(rowTempU, 0, uRead);
            vBuf.get(rowTempV, 0, vRead);
            for (int col = 0; col < uvWidth; col++) {
                int vIdx = col * vPixelStride;
                int uIdx = col * uPixelStride;
                nv21[uvPos++] = (vIdx < vRead) ? rowTempV[vIdx] : (byte) 128;
                nv21[uvPos++] = (uIdx < uRead) ? rowTempU[uIdx] : (byte) 128;
            }
        }
    }

    /** Sizes SurfaceView & grid overlay to exact camera aspect ratio inside previewContainer. */
    private void adjustPreviewAspectRatio() {
        previewContainer.post(new Runnable() {
            @Override
            public void run() {
                int cw = previewContainer.getWidth();
                int ch = previewContainer.getHeight();
                if (cw <= 0 || ch <= 0) return;

                boolean swapped = (sensorOrientation == 90 || sensorOrientation == 270);
                float videoW = swapped ? previewHeight : previewWidth;
                float videoH = swapped ? previewWidth : previewHeight;
                float videoRatio = videoW / Math.max(1f, videoH);
                float containerRatio = (float) cw / (float) ch;

                int fitW, fitH;
                if (containerRatio > videoRatio) {
                    fitH = ch;
                    fitW = Math.round(ch * videoRatio);
                } else {
                    fitW = cw;
                    fitH = Math.round(cw / videoRatio);
                }

                ViewGroup.LayoutParams sParams = cameraSurface.getLayoutParams();
                if (sParams.width != fitW || sParams.height != fitH) {
                    sParams.width = fitW;
                    sParams.height = fitH;
                    cameraSurface.setLayoutParams(sParams);
                }

                FrameLayout.LayoutParams gParams = (FrameLayout.LayoutParams) thirdsGridOverlay.getLayoutParams();
                if (gParams.width != fitW || gParams.height != fitH) {
                    gParams.width = fitW;
                    gParams.height = fitH;
                    gParams.gravity = android.view.Gravity.CENTER;
                    thirdsGridOverlay.setLayoutParams(gParams);
                }
            }
        });
    }

    private void updateCameraControlsUI() {
        camLensBadge.setText(isFrontCamera ? "FRONTAL" : "TRASERA");
        txtSwitchCam.setText(isFrontCamera ? "Frontal" : "Trasera");

        if (isTorchOn && !isFrontCamera && hasFlashUnit) {
            btnTorch.setBackgroundResource(R.drawable.bg_btn_amber);
            txtTorch.setText("Flash ON");
            txtTorch.setTextColor(0xFFFBBF24);
        } else {
            btnTorch.setBackgroundResource(R.drawable.bg_btn_glass);
            txtTorch.setText("Flash");
            txtTorch.setTextColor(0xFFF8FAFC);
        }

        if (targetWidth >= 3000) {
            txtResolution.setText("4K");
        } else if (targetWidth >= 1920) {
            txtResolution.setText("1080p");
        } else if (targetWidth >= 1280) {
            txtResolution.setText("720p");
        } else {
            txtResolution.setText("480p");
        }

        int outW = (streamRotation == 90 || streamRotation == 270) ? targetHeight : targetWidth;
        int outH = (streamRotation == 90 || streamRotation == 270) ? targetWidth : targetHeight;
        resText.setText(outW + "×" + outH);

        txtRotate.setText("Rotar " + streamRotation + "°");
        btnRotate.setBackgroundResource(streamRotation != 0 ? R.drawable.bg_btn_cyan : R.drawable.bg_btn_glass);
        updateTuningUI();
    }

    private void updateTuningUI() {
        zoomChip1.setBackgroundResource(currentZoomScale < 1.25f ? R.drawable.bg_zoom_chip_active : R.drawable.bg_zoom_chip);
        zoomChip1.setTextColor(currentZoomScale < 1.25f ? 0xFFFFFFFF : 0xFF8896AB);

        zoomChip15.setBackgroundResource(currentZoomScale >= 1.25f && currentZoomScale < 1.75f ? R.drawable.bg_zoom_chip_active : R.drawable.bg_zoom_chip);
        zoomChip15.setTextColor(currentZoomScale >= 1.25f && currentZoomScale < 1.75f ? 0xFFFFFFFF : 0xFF8896AB);

        zoomChip2.setBackgroundResource(currentZoomScale >= 1.75f ? R.drawable.bg_zoom_chip_active : R.drawable.bg_zoom_chip);
        zoomChip2.setTextColor(currentZoomScale >= 1.75f ? 0xFFFFFFFF : 0xFF8896AB);

        if (jpegQuality <= 55) {
            btnQuality.setText("Fluido 50%");
            btnQuality.setTextColor(0xFF10B981);
        } else if (jpegQuality <= 75) {
            btnQuality.setText("Balance 70%");
            btnQuality.setTextColor(0xFF22D3EE);
        } else {
            btnQuality.setText("Nítido 85%");
            btnQuality.setTextColor(0xFFA855F7);
        }

        String evLabel = currentExposure > 0 ? ("EV +" + currentExposure) : ("EV " + currentExposure);
        btnExposure.setText(evLabel);
        btnExposure.setTextColor(currentExposure != 0 ? 0xFFF59E0B : 0xFFCBD5E1);

        btnMirror.setBackgroundResource(isMirrored ? R.drawable.bg_btn_cyan : R.drawable.bg_zoom_chip);
    }

    private void applyZoomScaleInternal(float scale) {
        currentZoomScale = Math.max(1.0f, Math.min(maxDigitalZoom, scale));
        updateRepeatingRequest();
        updateTuningUI();
    }

    private void triggerTouchFocus(float viewX, float viewY) {
        float ringSize = focusRing.getWidth() > 0
                ? focusRing.getWidth()
                : (56f * getResources().getDisplayMetrics().density);
        focusRing.setX(viewX - ringSize / 2f);
        focusRing.setY(viewY - ringSize / 2f);
        focusRing.setVisibility(View.VISIBLE);
        focusRing.setAlpha(1f);
        focusRing.setScaleX(1.35f);
        focusRing.setScaleY(1.35f);
        focusRing.animate().scaleX(1.0f).scaleY(1.0f).alpha(0f).setDuration(750).withEndAction(new Runnable() {
            @Override
            public void run() {
                focusRing.setVisibility(View.GONE);
            }
        }).start();

        if (!supportsAfTrigger || activeArraySize == null) return;

        int vw = previewContainer.getWidth();
        int vh = previewContainer.getHeight();
        if (vw <= 0 || vh <= 0) return;

        float nx = Math.max(0f, Math.min(1f, viewX / vw));
        float ny = Math.max(0f, Math.min(1f, viewY / vh));
        if (isFrontCamera) {
            nx = 1.0f - nx;
        }

        float sx, sy;
        if (sensorOrientation == 90) {
            sx = ny;
            sy = 1.0f - nx;
        } else if (sensorOrientation == 270) {
            sx = 1.0f - ny;
            sy = nx;
        } else if (sensorOrientation == 180) {
            sx = 1.0f - nx;
            sy = 1.0f - ny;
        } else {
            sx = nx;
            sy = ny;
        }

        int cx = activeArraySize.left + Math.round(sx * activeArraySize.width());
        int cy = activeArraySize.top + Math.round(sy * activeArraySize.height());
        int halfW = Math.max(60, activeArraySize.width() / 12);
        int halfH = Math.max(60, activeArraySize.height() / 12);
        Rect focusRect = new Rect(
                Math.max(activeArraySize.left, cx - halfW),
                Math.max(activeArraySize.top, cy - halfH),
                Math.min(activeArraySize.right, cx + halfW),
                Math.min(activeArraySize.bottom, cy + halfH)
        );
        MeteringRectangle[] regions = new MeteringRectangle[]{
                new MeteringRectangle(focusRect, MeteringRectangle.METERING_WEIGHT_MAX)
        };

        synchronized (cameraLock) {
            if (captureSession == null || previewRequestBuilder == null) return;
            try {
                previewRequestBuilder.set(CaptureRequest.CONTROL_AF_REGIONS, regions);
                previewRequestBuilder.set(CaptureRequest.CONTROL_AE_REGIONS, regions);
                previewRequestBuilder.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_AUTO);
                previewRequestBuilder.set(CaptureRequest.CONTROL_AF_TRIGGER, CaptureRequest.CONTROL_AF_TRIGGER_START);
                captureSession.capture(previewRequestBuilder.build(), null, cameraHandler);

                previewRequestBuilder.set(CaptureRequest.CONTROL_AF_TRIGGER, CaptureRequest.CONTROL_AF_TRIGGER_IDLE);
                captureSession.setRepeatingRequest(previewRequestBuilder.build(), null, cameraHandler);

                final int genSnapshot = cameraGen.get();
                mainHandler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        if (genSnapshot != cameraGen.get()) return;
                        synchronized (cameraLock) {
                            if (captureSession == null || previewRequestBuilder == null) return;
                            try {
                                previewRequestBuilder.set(CaptureRequest.CONTROL_AF_MODE, activeAfMode);
                                previewRequestBuilder.set(CaptureRequest.CONTROL_AF_TRIGGER, CaptureRequest.CONTROL_AF_TRIGGER_IDLE);
                                captureSession.setRepeatingRequest(previewRequestBuilder.build(), null, cameraHandler);
                            } catch (Exception ignored) {}
                        }
                    }
                }, 1800);
            } catch (Exception ignored) {}
        }
    }

    /** Fast zero-allocation NV21 rotation (0/90/180/270) + horizontal mirror. */
    private static void transformNV21(byte[] src, byte[] dst, int w, int h, int rot, boolean mirror) {
        final int outW = (rot == 90 || rot == 270) ? h : w;
        final int outH = (rot == 90 || rot == 270) ? w : h;
        final int srcYSize = w * h;
        final int dstYSize = outW * outH;
        final int halfW = w >> 1;
        final int halfH = h >> 1;
        final int outHalfW = outW >> 1;
        final int outHalfH = outH >> 1;

        if (rot == 0) {
            for (int oy = 0; oy < outH; oy++) {
                int dstRow = oy * outW;
                int srcRow = oy * w;
                for (int ox = 0; ox < outW; ox++) {
                    dst[dstRow + ox] = src[srcRow + (w - 1 - ox)];
                }
            }
            for (int ocy = 0; ocy < outHalfH; ocy++) {
                int dstUvRow = dstYSize + ocy * outW;
                int srcUvRow = srcYSize + ocy * w;
                for (int ocx = 0; ocx < outHalfW; ocx++) {
                    int sx = (halfW - 1 - ocx) << 1;
                    int dx = ocx << 1;
                    dst[dstUvRow + dx] = src[srcUvRow + sx];
                    dst[dstUvRow + dx + 1] = src[srcUvRow + sx + 1];
                }
            }
        } else if (rot == 90) {
            for (int oy = 0; oy < outH; oy++) {
                int dstRow = oy * outW;
                for (int ox = 0; ox < outW; ox++) {
                    int fx = mirror ? (outW - 1 - ox) : ox;
                    dst[dstRow + ox] = src[(h - 1 - fx) * w + oy];
                }
            }
            for (int ocy = 0; ocy < outHalfH; ocy++) {
                int dstUvRow = dstYSize + ocy * outW;
                int scx2 = ocy << 1;
                for (int ocx = 0; ocx < outHalfW; ocx++) {
                    int fcx = mirror ? (outHalfW - 1 - ocx) : ocx;
                    int scy = halfH - 1 - fcx;
                    int srcIdx = srcYSize + scy * w + scx2;
                    int dstIdx = dstUvRow + (ocx << 1);
                    dst[dstIdx] = src[srcIdx];
                    dst[dstIdx + 1] = src[srcIdx + 1];
                }
            }
        } else if (rot == 180) {
            for (int oy = 0; oy < outH; oy++) {
                int dstRow = oy * outW;
                int srcRow = (h - 1 - oy) * w;
                for (int ox = 0; ox < outW; ox++) {
                    int fx = mirror ? (outW - 1 - ox) : ox;
                    dst[dstRow + ox] = src[srcRow + (w - 1 - fx)];
                }
            }
            for (int ocy = 0; ocy < outHalfH; ocy++) {
                int dstUvRow = dstYSize + ocy * outW;
                int srcUvRow = srcYSize + (halfH - 1 - ocy) * w;
                for (int ocx = 0; ocx < outHalfW; ocx++) {
                    int fcx = mirror ? (outHalfW - 1 - ocx) : ocx;
                    int sx = (halfW - 1 - fcx) << 1;
                    int dx = ocx << 1;
                    dst[dstUvRow + dx] = src[srcUvRow + sx];
                    dst[dstUvRow + dx + 1] = src[srcUvRow + sx + 1];
                }
            }
        } else { // 270
            for (int oy = 0; oy < outH; oy++) {
                int dstRow = oy * outW;
                int sx = w - 1 - oy;
                for (int ox = 0; ox < outW; ox++) {
                    int fx = mirror ? (outW - 1 - ox) : ox;
                    dst[dstRow + ox] = src[fx * w + sx];
                }
            }
            for (int ocy = 0; ocy < outHalfH; ocy++) {
                int dstUvRow = dstYSize + ocy * outW;
                int scx2 = (halfW - 1 - ocy) << 1;
                for (int ocx = 0; ocx < outHalfW; ocx++) {
                    int fcx = mirror ? (outHalfW - 1 - ocx) : ocx;
                    int srcIdx = srcYSize + fcx * w + scx2;
                    int dstIdx = dstUvRow + (ocx << 1);
                    dst[dstIdx] = src[srcIdx];
                    dst[dstIdx + 1] = src[srcIdx + 1];
                }
            }
        }
    }

    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        surfaceHolder = holder;
        isSurfaceValid = true;
        startCamera();
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
        surfaceHolder = holder;
        isSurfaceValid = true;
        adjustPreviewAspectRatio();
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) {
        isSurfaceValid = false;
        stopCamera();
    }

    // ==================== ControlListener Implementations ====================

    @Override
    public void onToggleCamera() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                try {
                    String[] ids = cameraManager != null ? cameraManager.getCameraIdList() : null;
                    if (ids != null && ids.length > 1) {
                        isFrontCamera = !isFrontCamera;
                        isTorchOn = false;
                        currentZoomScale = 1.0f;
                        startCamera();
                    }
                } catch (Exception ignored) {}
            }
        });
    }

    @Override
    public void onToggleTorch() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (isFrontCamera || !hasFlashUnit) {
                    Toast.makeText(MainActivity.this, "El flash solo funciona en cámara trasera", Toast.LENGTH_SHORT).show();
                    return;
                }
                isTorchOn = !isTorchOn;
                updateRepeatingRequest();
                updateCameraControlsUI();
            }
        });
    }

    @Override
    public void onChangeResolution(final int width, final int height) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                requestedWidth = width;
                requestedHeight = height;
                targetWidth = width;
                targetHeight = height;
                startCamera();
            }
        });
    }

    @Override
    public void onSetRotation(final int degrees) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (degrees < 0) {
                    streamRotation = (streamRotation + 90) % 360;
                } else {
                    int norm = ((degrees % 360) + 360) % 360;
                    streamRotation = (norm / 90) * 90;
                }
                updateCameraControlsUI();
                Toast.makeText(MainActivity.this, "Orientación del stream: " + streamRotation + "°", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    public void onToggleMirror() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                isMirrored = !isMirrored;
                updateTuningUI();
                Toast.makeText(MainActivity.this, isMirrored ? "Espejo activado" : "Espejo desactivado", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    public void onSetJpegQuality(final int quality) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                jpegQuality = Math.max(30, Math.min(95, quality));
                updateTuningUI();
            }
        });
    }

    @Override
    public void onSetZoomScale(final float scale) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                applyZoomScaleInternal(scale);
            }
        });
    }

    @Override
    public void onSetExposureStep(final int step) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (maxExposure <= minExposure) return;
                currentExposure = Math.max(minExposure, Math.min(maxExposure, step));
                updateRepeatingRequest();
                updateTuningUI();
            }
        });
    }

    @Override
    public void onTriggerAutoFocus() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                triggerTouchFocus(previewContainer.getWidth() / 2f, previewContainer.getHeight() / 2f);
            }
        });
    }

    @Override
    public void onToggleDimmer() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                toggleDimmer(!isDimmed);
            }
        });
    }

    @Override
    public String getStatusJson() {
        int clients = streamServer != null ? streamServer.getClientCount() : 0;
        String cam = isFrontCamera ? "front" : "rear";
        int outW = (streamRotation == 90 || streamRotation == 270) ? targetHeight : targetWidth;
        int outH = (streamRotation == 90 || streamRotation == 270) ? targetWidth : targetHeight;
        String wifi = currentWifiIp != null ? currentWifiIp : "";
        return "{\"status\":\"ok\",\"app\":\"EdmaCam Mobile\",\"version\":\"1.7.1\",\"camera\":\"" + cam +
                "\",\"torch\":" + isTorchOn +
                ",\"width\":" + outW +
                ",\"height\":" + outH +
                ",\"rotation\":" + streamRotation +
                ",\"mirror\":" + isMirrored +
                ",\"jpegQuality\":" + jpegQuality +
                ",\"zoom\":" + currentZoomScale +
                ",\"ev\":" + currentExposure +
                ",\"codec\":\"" + (h264Encoder != null ? "h264" : "mjpeg") + "\"" +
                ",\"bitrate\":" + (h264Encoder != null ? h264Bitrate : 0) +
                ",\"fps\":" + currentFps +
                ",\"clients\":" + clients +
                ",\"usbConnected\":" + isUsbConnected +
                ",\"wifiIp\":\"" + wifi + "\"" +
                ",\"battery\":" + batteryLevel +
                ",\"charging\":" + isCharging + "}";
    }

    /** Detects local Wi-Fi / LAN / USB-tethering IPv4 while ignoring cellular carrier interfaces. */
    private String getLocalIpAddress() {
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null && wm.isWifiEnabled()) {
                WifiInfo wi = wm.getConnectionInfo();
                int ipInt = wi != null ? wi.getIpAddress() : 0;
                if (ipInt != 0) {
                    return String.format("%d.%d.%d.%d",
                            (ipInt & 0xff), (ipInt >> 8 & 0xff),
                            (ipInt >> 16 & 0xff), (ipInt >> 24 & 0xff));
                }
            }

            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            if (interfaces != null) {
                for (NetworkInterface nif : Collections.list(interfaces)) {
                    if (nif.isLoopback() || !nif.isUp()) continue;
                    String name = nif.getName().toLowerCase();
                    if (name.contains("rmnet") || name.contains("ccmni") || name.contains("pdp")
                            || name.contains("seth") || name.contains("tun")) {
                        continue;
                    }
                    Enumeration<InetAddress> addrs = nif.getInetAddresses();
                    for (InetAddress addr : Collections.list(addrs)) {
                        if (!addr.isLoopbackAddress() && addr.getAddress().length == 4) {
                            return addr.getHostAddress();
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERMISSION_REQ_CODE) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                surfaceHolder = cameraSurface.getHolder();
                surfaceHolder.addCallback(this);
                startCamera();
            } else {
                Toast.makeText(this, "Permiso de cámara requerido para transmitir video", Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        mainHandler.removeCallbacksAndMessages(null);
        if (receiverRegistered) {
            try { unregisterReceiver(systemReceiver); } catch (Exception ignored) {}
            receiverRegistered = false;
        }
        stopCamera();
        stopCameraThread();
        compressExecutor.shutdownNow();
        if (streamServer != null) streamServer.stop();
        if (discoveryBeacon != null) discoveryBeacon.stop();
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception ignored) {}
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            try { wifiLock.release(); } catch (Exception ignored) {}
        }
        if (wifiLowLatencyLock != null && wifiLowLatencyLock.isHeld()) {
            try { wifiLowLatencyLock.release(); } catch (Exception ignored) {}
        }
    }
}

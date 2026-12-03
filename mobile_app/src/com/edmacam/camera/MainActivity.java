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
import android.hardware.Camera;
import android.net.ConnectivityManager;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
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
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

@SuppressWarnings("deprecation")
public class MainActivity extends Activity implements SurfaceHolder.Callback, Camera.PreviewCallback, StreamServer.ControlListener {

    private static final int PORT = 8080;
    private static final int PERMISSION_REQ_CODE = 1001;
    private static final String ACTION_USB_STATE = "android.hardware.usb.action.USB_STATE";

    // Preview & Overlay Views
    private FrameLayout previewContainer;
    private SurfaceView cameraSurface;
    private SurfaceHolder surfaceHolder;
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

    // Camera & Stream State
    private Camera camera;
    private final AtomicInteger cameraGen = new AtomicInteger(0);
    private int currentCameraId = Camera.CameraInfo.CAMERA_FACING_BACK;
    private boolean isTorchOn = false;
    private boolean isDimmed = false;
    private boolean isHudMinimal = false;
    private boolean isGridVisible = false;
    private boolean isMirrored = false;
    private int streamRotation = 0; // 0, 90, 180, 270

    private int targetWidth = 1280;
    private int targetHeight = 720;
    private int jpegQuality = 70; // 50 (Fluido), 70 (Balance), 85 (Nítido)

    // Zoom & Exposure State
    private boolean zoomSupported = false;
    private int maxZoomIndex = 0;
    private List<Integer> zoomRatios = null;
    private float currentZoomScale = 1.0f;
    private int minExposure = 0;
    private int maxExposure = 0;
    private int currentExposure = 0;

    // Pipeline Buffers & Executors
    private final ExecutorService compressExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isCompressing = new AtomicBoolean(false);
    private final ByteArrayOutputStream jpegOutputStream = new ByteArrayOutputStream(98304);
    private byte[] transformedBuffer = null;

    // Network, USB, Battery & Power Locks
    private StreamServer streamServer;
    private DiscoveryBeacon discoveryBeacon;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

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

        bindViews();
        setupListeners();
        setupTouchGestures();
        acquirePowerLocks();
        registerSystemReceivers();

        // Start internal streaming server and auto-discovery beacon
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
                    float nextScale = Math.max(1.0f, Math.min(4.0f, currentZoomScale * factor));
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

        // Read sticky USB & Battery states immediately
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
            lp.screenBrightness = -1f; // system default
            getWindow().setAttributes(lp);
        }
    }

    private void cycleResolution() {
        if (targetWidth == 1280) {
            onChangeResolution(1920, 1080);
        } else if (targetWidth == 1920) {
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

    private synchronized void startCamera() {
        stopCamera();
        final int gen = cameraGen.incrementAndGet();
        try {
            camera = Camera.open(currentCameraId);
            Camera.Parameters params = camera.getParameters();

            // 1. Find best matching preview size
            List<Camera.Size> sizes = params.getSupportedPreviewSizes();
            Camera.Size bestSize = null;
            for (Camera.Size s : sizes) {
                if (s.width == targetWidth && s.height == targetHeight) {
                    bestSize = s;
                    break;
                }
            }
            if (bestSize == null) {
                int minDiff = Integer.MAX_VALUE;
                for (Camera.Size s : sizes) {
                    int diff = Math.abs(s.width - targetWidth) + Math.abs(s.height - targetHeight);
                    if (diff < minDiff) {
                        minDiff = diff;
                        bestSize = s;
                    }
                }
            }
            if (bestSize != null) {
                targetWidth = bestSize.width;
                targetHeight = bestSize.height;
                params.setPreviewSize(targetWidth, targetHeight);
            }

            params.setPreviewFormat(ImageFormat.NV21);
            params.setRecordingHint(true);

            // 2. Pick highest smooth FPS range
            try {
                List<int[]> fpsRanges = params.getSupportedPreviewFpsRange();
                if (fpsRanges != null && !fpsRanges.isEmpty()) {
                    int[] bestRange = fpsRanges.get(0);
                    for (int[] r : fpsRanges) {
                        if (r[1] > bestRange[1] || (r[1] == bestRange[1] && r[0] > bestRange[0])) {
                            bestRange = r;
                        }
                    }
                    params.setPreviewFpsRange(bestRange[0], bestRange[1]);
                }
            } catch (Exception ignored) {}

            // 3. Focus mode
            List<String> focusModes = params.getSupportedFocusModes();
            if (focusModes != null && focusModes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO)) {
                params.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO);
            } else if (focusModes != null && focusModes.contains(Camera.Parameters.FOCUS_MODE_AUTO)) {
                params.setFocusMode(Camera.Parameters.FOCUS_MODE_AUTO);
            }

            // 4. Flash / Torch mode
            if (isTorchOn && currentCameraId == Camera.CameraInfo.CAMERA_FACING_BACK) {
                List<String> flashModes = params.getSupportedFlashModes();
                if (flashModes != null && flashModes.contains(Camera.Parameters.FLASH_MODE_TORCH)) {
                    params.setFlashMode(Camera.Parameters.FLASH_MODE_TORCH);
                }
            } else {
                List<String> flashModes = params.getSupportedFlashModes();
                if (flashModes != null && flashModes.contains(Camera.Parameters.FLASH_MODE_OFF)) {
                    params.setFlashMode(Camera.Parameters.FLASH_MODE_OFF);
                }
            }

            // 5. Read Zoom & Exposure capabilities
            zoomSupported = params.isZoomSupported();
            if (zoomSupported) {
                maxZoomIndex = params.getMaxZoom();
                zoomRatios = params.getZoomRatios();
                int zIdx = findZoomIndexForScale(currentZoomScale);
                params.setZoom(zIdx);
            } else {
                maxZoomIndex = 0;
                zoomRatios = null;
            }

            minExposure = params.getMinExposureCompensation();
            maxExposure = params.getMaxExposureCompensation();
            if (currentExposure < minExposure || currentExposure > maxExposure) {
                currentExposure = 0;
            }
            if (maxExposure > minExposure) {
                params.setExposureCompensation(currentExposure);
            }

            camera.setParameters(params);

            // 6. Standard camera display orientation for portrait UI
            Camera.CameraInfo info = new Camera.CameraInfo();
            Camera.getCameraInfo(currentCameraId, info);
            int displayOrientation;
            if (info.facing == Camera.CameraInfo.CAMERA_FACING_FRONT) {
                displayOrientation = (360 - (info.orientation % 360)) % 360;
            } else {
                displayOrientation = (info.orientation + 360) % 360;
            }
            camera.setDisplayOrientation(displayOrientation);

            if (surfaceHolder != null && surfaceHolder.getSurface() != null && surfaceHolder.getSurface().isValid()) {
                camera.setPreviewDisplay(surfaceHolder);
            } else {
                try {
                    camera.setPreviewTexture(new android.graphics.SurfaceTexture(10));
                } catch (Exception ignored) {}
            }

            // 7. Zero-GC Callback Buffer Pool (2 buffers)
            int bitsPerPixel = ImageFormat.getBitsPerPixel(ImageFormat.NV21);
            int bufferSize = (targetWidth * targetHeight * bitsPerPixel) / 8;
            camera.setPreviewCallbackWithBuffer(this);
            camera.addCallbackBuffer(new byte[bufferSize]);
            camera.addCallbackBuffer(new byte[bufferSize]);

            camera.startPreview();

            // Update UI indicators
            adjustPreviewAspectRatio();
            updateCameraControlsUI();

        } catch (Exception e) {
            Toast.makeText(this, "Error abriendo cámara: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private synchronized void stopCamera() {
        cameraGen.incrementAndGet();
        if (camera != null) {
            try {
                camera.setPreviewCallbackWithBuffer(null);
                camera.stopPreview();
                camera.release();
            } catch (Exception ignored) {}
            camera = null;
        }
    }

    private synchronized void safeRequeueBuffer(Camera cam, byte[] data, int gen) {
        if (camera != null && camera == cam && cameraGen.get() == gen && data != null) {
            try {
                cam.addCallbackBuffer(data);
            } catch (Exception ignored) {}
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

                // Preview on portrait screen shows camera height x width
                float videoW = targetHeight;
                float videoH = targetWidth;
                float videoRatio = videoW / videoH;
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
        camLensBadge.setText(currentCameraId == Camera.CameraInfo.CAMERA_FACING_BACK ? "TRASERA" : "FRONTAL");
        txtSwitchCam.setText(currentCameraId == Camera.CameraInfo.CAMERA_FACING_BACK ? "Trasera" : "Frontal");

        if (isTorchOn && currentCameraId == Camera.CameraInfo.CAMERA_FACING_BACK) {
            btnTorch.setBackgroundResource(R.drawable.bg_btn_amber);
            txtTorch.setText("Flash ON");
            txtTorch.setTextColor(0xFFFBBF24);
        } else {
            btnTorch.setBackgroundResource(R.drawable.bg_btn_glass);
            txtTorch.setText("Flash");
            txtTorch.setTextColor(0xFFF8FAFC);
        }

        if (targetWidth >= 1920) {
            txtResolution.setText("1080p");
        } else if (targetWidth >= 1280) {
            txtResolution.setText("720p");
        } else {
            txtResolution.setText("480p");
        }

        txtRotate.setText("Rotar " + streamRotation + "°");
        btnRotate.setBackgroundResource(streamRotation != 0 ? R.drawable.bg_btn_cyan : R.drawable.bg_btn_glass);
        updateTuningUI();
    }

    private void updateTuningUI() {
        // Zoom chips highlight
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

    private int findZoomIndexForScale(float targetScale) {
        if (!zoomSupported || maxZoomIndex <= 0) return 0;
        if (zoomRatios == null || zoomRatios.isEmpty()) {
            return Math.min(maxZoomIndex, Math.max(0, Math.round((targetScale - 1.0f) * maxZoomIndex / 3.0f)));
        }
        int targetRatio = Math.round(targetScale * 100f);
        int bestIdx = 0;
        int minDiff = Integer.MAX_VALUE;
        for (int i = 0; i < zoomRatios.size(); i++) {
            int diff = Math.abs(zoomRatios.get(i) - targetRatio);
            if (diff < minDiff) {
                minDiff = diff;
                bestIdx = i;
            }
        }
        return bestIdx;
    }

    private synchronized void applyZoomScaleInternal(float scale) {
        currentZoomScale = Math.max(1.0f, Math.min(4.0f, scale));
        if (camera != null && zoomSupported) {
            try {
                Camera.Parameters params = camera.getParameters();
                int idx = findZoomIndexForScale(currentZoomScale);
                params.setZoom(idx);
                camera.setParameters(params);
            } catch (Exception ignored) {}
        }
        updateTuningUI();
    }

    private void triggerTouchFocus(float viewX, float viewY) {
        // Animate focus ring reticle (fallback to 56dp when GONE on first tap)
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

        synchronized (this) {
            if (camera == null) return;
            try {
                int w = previewContainer.getWidth();
                int h = previewContainer.getHeight();
                if (w <= 0 || h <= 0) return;

                // Map portrait touch coords to sensor coords [-1000, 1000]
                int nx = Math.round((viewY / h) * 2000f - 1000f);
                int ny = Math.round((1f - (viewX / w)) * 2000f - 1000f);
                int left = Math.max(-1000, nx - 120);
                int top = Math.max(-1000, ny - 120);
                int right = Math.min(1000, nx + 120);
                int bottom = Math.min(1000, ny + 120);
                Rect focusRect = new Rect(left, top, right, bottom);

                Camera.Parameters params = camera.getParameters();
                if (params.getMaxNumFocusAreas() > 0) {
                    List<Camera.Area> areas = new ArrayList<Camera.Area>();
                    areas.add(new Camera.Area(focusRect, 1000));
                    params.setFocusAreas(areas);
                }
                if (params.getMaxNumMeteringAreas() > 0) {
                    List<Camera.Area> mAreas = new ArrayList<Camera.Area>();
                    mAreas.add(new Camera.Area(focusRect, 1000));
                    params.setMeteringAreas(mAreas);
                }
                List<String> focusModes = params.getSupportedFocusModes();
                boolean supportsAuto = focusModes != null && focusModes.contains(Camera.Parameters.FOCUS_MODE_AUTO);
                if (supportsAuto) {
                    params.setFocusMode(Camera.Parameters.FOCUS_MODE_AUTO);
                }
                camera.setParameters(params);
                if (supportsAuto) {
                    camera.cancelAutoFocus();
                    camera.autoFocus(new Camera.AutoFocusCallback() {
                        @Override
                        public void onAutoFocus(boolean success, Camera cam) {
                            // Restore continuous video focus after tap lock
                            mainHandler.postDelayed(new Runnable() {
                                @Override
                                public void run() {
                                    synchronized (MainActivity.this) {
                                        if (camera == null) return;
                                        try {
                                            Camera.Parameters p = camera.getParameters();
                                            List<String> modes = p.getSupportedFocusModes();
                                            if (modes != null && modes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO)) {
                                                p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO);
                                                camera.setParameters(p);
                                            }
                                        } catch (Exception ignored) {}
                                    }
                                }
                            }, 1800);
                        }
                    });
                }
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onPreviewFrame(final byte[] data, final Camera cam) {
        final int frameGen = cameraGen.get();
        if (data == null || streamServer == null) {
            safeRequeueBuffer(cam, data, frameGen);
            return;
        }
        if (!isCompressing.compareAndSet(false, true)) {
            // Drop raw frame immediately without allocating memory
            safeRequeueBuffer(cam, data, frameGen);
            return;
        }

        final int w = targetWidth;
        final int h = targetHeight;
        final int q = jpegQuality;
        final int rot = streamRotation;
        final boolean mir = isMirrored;

        compressExecutor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    byte[] encodeBytes = data;
                    int outW = w;
                    int outH = h;

                    if (rot != 0 || mir) {
                        if (transformedBuffer == null || transformedBuffer.length != data.length) {
                            transformedBuffer = new byte[data.length];
                        }
                        transformNV21(data, transformedBuffer, w, h, rot, mir);
                        encodeBytes = transformedBuffer;
                        if (rot == 90 || rot == 270) {
                            outW = h;
                            outH = w;
                        }
                    }

                    YuvImage yuv = new YuvImage(encodeBytes, ImageFormat.NV21, outW, outH, null);
                    jpegOutputStream.reset();
                    yuv.compressToJpeg(new Rect(0, 0, outW, outH), q, jpegOutputStream);
                    streamServer.updateFrame(jpegOutputStream.toByteArray());
                    frameCounter++;
                } catch (Exception ignored) {
                } finally {
                    isCompressing.set(false);
                    safeRequeueBuffer(cam, data, frameGen);
                }
            }
        });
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
            // Mirror only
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
        startCamera();
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
        surfaceHolder = holder;
        adjustPreviewAspectRatio();
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) {
        stopCamera();
    }

    // ==================== ControlListener Implementations ====================

    @Override
    public void onToggleCamera() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                int numCameras = Camera.getNumberOfCameras();
                if (numCameras > 1) {
                    currentCameraId = (currentCameraId == Camera.CameraInfo.CAMERA_FACING_BACK)
                            ? Camera.CameraInfo.CAMERA_FACING_FRONT
                            : Camera.CameraInfo.CAMERA_FACING_BACK;
                    isTorchOn = false;
                    currentZoomScale = 1.0f;
                    startCamera();
                }
            }
        });
    }

    @Override
    public void onToggleTorch() {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (currentCameraId != Camera.CameraInfo.CAMERA_FACING_BACK) {
                    Toast.makeText(MainActivity.this, "El flash solo funciona en cámara trasera", Toast.LENGTH_SHORT).show();
                    return;
                }
                isTorchOn = !isTorchOn;
                synchronized (MainActivity.this) {
                    if (camera != null) {
                        try {
                            Camera.Parameters p = camera.getParameters();
                            List<String> modes = p.getSupportedFlashModes();
                            if (isTorchOn && modes != null && modes.contains(Camera.Parameters.FLASH_MODE_TORCH)) {
                                p.setFlashMode(Camera.Parameters.FLASH_MODE_TORCH);
                            } else if (modes != null && modes.contains(Camera.Parameters.FLASH_MODE_OFF)) {
                                p.setFlashMode(Camera.Parameters.FLASH_MODE_OFF);
                            }
                            camera.setParameters(p);
                        } catch (Exception e) {
                            startCamera();
                        }
                    }
                }
                updateCameraControlsUI();
            }
        });
    }

    @Override
    public void onChangeResolution(final int width, final int height) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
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
                synchronized (MainActivity.this) {
                    if (camera != null) {
                        try {
                            Camera.Parameters p = camera.getParameters();
                            p.setExposureCompensation(currentExposure);
                            camera.setParameters(p);
                        } catch (Exception ignored) {}
                    }
                }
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
        String cam = (currentCameraId == Camera.CameraInfo.CAMERA_FACING_BACK) ? "rear" : "front";
        int outW = (streamRotation == 90 || streamRotation == 270) ? targetHeight : targetWidth;
        int outH = (streamRotation == 90 || streamRotation == 270) ? targetWidth : targetHeight;
        String wifi = currentWifiIp != null ? currentWifiIp : "";
        return "{\"status\":\"ok\",\"app\":\"EdmaCam Mobile\",\"version\":\"1.5.0\",\"camera\":\"" + cam +
                "\",\"torch\":" + isTorchOn +
                ",\"width\":" + outW +
                ",\"height\":" + outH +
                ",\"rotation\":" + streamRotation +
                ",\"mirror\":" + isMirrored +
                ",\"jpegQuality\":" + jpegQuality +
                ",\"zoom\":" + currentZoomScale +
                ",\"ev\":" + currentExposure +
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
                    // Ignore cellular carrier interfaces so we don't show 4G/5G CGNAT IP as Wi-Fi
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
        compressExecutor.shutdownNow();
        if (streamServer != null) streamServer.stop();
        if (discoveryBeacon != null) discoveryBeacon.stop();
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception ignored) {}
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            try { wifiLock.release(); } catch (Exception ignored) {}
        }
    }
}

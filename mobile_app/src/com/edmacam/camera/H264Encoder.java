package com.edmacam.camera;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Surface;

import java.nio.ByteBuffer;

/**
 * Hardware H.264 encoder fed directly by the camera through a Surface (no pixel copies in Java).
 * Emits Annex B access units; every key frame carries SPS/PPS so a client can join at any key frame.
 */
public class H264Encoder {

    public interface Sink {
        /** captureUs is in the SystemClock.elapsedRealtime() time base. */
        void onAccessUnit(byte[] annexB, boolean isKeyFrame, long captureUs);
        void onEncoderFailed();
    }

    private static final String MIME = MediaFormat.MIMETYPE_VIDEO_AVC;
    private static final int KEYFRAME_INTERVAL_SEC = 2;
    private static final long MIN_KEYFRAME_REQUEST_GAP_MS = 400;
    private static final long MAX_PLAUSIBLE_AGE_US = 2000000L;

    private final Sink sink;
    private final Object codecLock = new Object();
    private MediaCodec codec;
    private Surface inputSurface;
    private Thread drainThread;
    private volatile boolean running = false;
    private byte[] codecConfig = new byte[0];
    private long lastKeyRequestMs = 0;

    public H264Encoder(Sink sink) {
        this.sink = sink;
    }

    /** Returns the camera target Surface, or null when this phone cannot encode the requested format. */
    public Surface start(int width, int height, int fps, int bitrate) {
        // Low-latency hints are optional: some vendors reject them, so retry with the plain format.
        Surface surface = tryStart(width, height, fps, bitrate, true);
        return surface != null ? surface : tryStart(width, height, fps, bitrate, false);
    }

    private Surface tryStart(int width, int height, int fps, int bitrate, boolean lowLatencyHints) {
        MediaCodec c = null;
        Surface surface = null;
        try {
            c = MediaCodec.createEncoderByType(MIME);
            MediaCodecInfo.CodecCapabilities caps = c.getCodecInfo().getCapabilitiesForType(MIME);
            if (!caps.getVideoCapabilities().isSizeSupported(width, height)) {
                c.release();
                return null;
            }
            MediaFormat format = MediaFormat.createVideoFormat(MIME, width, height);
            format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            format.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
            format.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
            format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, KEYFRAME_INTERVAL_SEC);
            if (lowLatencyHints) {
                if (caps.getEncoderCapabilities().isBitrateModeSupported(
                        MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR)) {
                    format.setInteger(MediaFormat.KEY_BITRATE_MODE,
                            MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR);
                }
                format.setInteger("priority", 0);      // KEY_PRIORITY (API 23): realtime
                format.setInteger("latency", 1);       // KEY_LATENCY (API 26): one frame in flight
                format.setInteger("max-bframes", 0);   // KEY_MAX_B_FRAMES (API 29)
            }
            c.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            surface = c.createInputSurface();
            c.start();
        } catch (Exception e) {
            if (surface != null) surface.release();
            if (c != null) {
                try { c.release(); } catch (Exception ignored) {}
            }
            return null;
        }

        synchronized (codecLock) {
            codec = c;
            inputSurface = surface;
            running = true;
        }
        final MediaCodec drainCodec = c;
        drainThread = new Thread(new Runnable() {
            @Override
            public void run() { drain(drainCodec); }
        }, "EdmaCam-H264");
        drainThread.start();
        return surface;
    }

    private void drain(MediaCodec c) {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        try {
            while (running) {
                int index = c.dequeueOutputBuffer(info, 100000);
                if (index < 0) continue;
                ByteBuffer out = c.getOutputBuffer(index);
                if (out != null && info.size > 0) {
                    out.position(info.offset);
                    out.limit(info.offset + info.size);
                    boolean isConfig = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
                    boolean isKey = (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;
                    if (isConfig) {
                        codecConfig = new byte[info.size];
                        out.get(codecConfig);
                    } else {
                        int prefix = isKey ? codecConfig.length : 0;
                        byte[] unit = new byte[prefix + info.size];
                        System.arraycopy(codecConfig, 0, unit, 0, prefix);
                        out.get(unit, prefix, info.size);
                        sink.onAccessUnit(unit, isKey, toElapsedRealtimeUs(info.presentationTimeUs * 1000L));
                    }
                }
                c.releaseOutputBuffer(index, false);
            }
        } catch (Exception e) {
            if (running) sink.onEncoderFailed();
        }
    }

    /**
     * Camera timestamps use either elapsedRealtime or the monotonic clock depending on the phone.
     * Whichever clock gives a small positive age is the one in use.
     */
    static long toElapsedRealtimeUs(long timestampNs) {
        long nowRealtimeUs = SystemClock.elapsedRealtimeNanos() / 1000L;
        long ageRealtimeUs = nowRealtimeUs - timestampNs / 1000L;
        long ageMonotonicUs = (System.nanoTime() - timestampNs) / 1000L;
        if (ageRealtimeUs >= 0 && ageRealtimeUs < MAX_PLAUSIBLE_AGE_US) return nowRealtimeUs - ageRealtimeUs;
        if (ageMonotonicUs >= 0 && ageMonotonicUs < MAX_PLAUSIBLE_AGE_US) return nowRealtimeUs - ageMonotonicUs;
        return nowRealtimeUs;
    }

    public void requestKeyFrame() {
        synchronized (codecLock) {
            long now = SystemClock.elapsedRealtime();
            if (codec == null || now - lastKeyRequestMs < MIN_KEYFRAME_REQUEST_GAP_MS) return;
            lastKeyRequestMs = now;
            setParameter(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
        }
    }

    public void setBitrate(int bitrate) {
        synchronized (codecLock) {
            if (codec != null) setParameter(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, bitrate);
        }
    }

    private void setParameter(String key, int value) {
        try {
            Bundle params = new Bundle();
            params.putInt(key, value);
            codec.setParameters(params);
        } catch (Exception ignored) {}
    }

    /** Call after the camera session that writes to the input Surface has been closed. */
    public void stop() {
        running = false;
        Thread t = drainThread;
        if (t != null && t != Thread.currentThread()) {
            try { t.join(500); } catch (InterruptedException ignored) {}
        }
        synchronized (codecLock) {
            if (codec != null) {
                try { codec.stop(); } catch (Exception ignored) {}
                try { codec.release(); } catch (Exception ignored) {}
                codec = null;
            }
            if (inputSurface != null) {
                inputSurface.release();
                inputSurface = null;
            }
        }
    }
}

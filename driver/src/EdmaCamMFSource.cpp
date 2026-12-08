#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mferror.h>
#include <mfobjects.h>
#include <mfvirtualcamera.h>
#include <ks.h>
#include <ksproxy.h>
#include <sddl.h>
#include <propvarutil.h>
#include <stdint.h>
#include <string.h>
#include <vector>
#include <deque>
#include <atomic>

#pragma comment(lib, "mfplat.lib")
#pragma comment(lib, "mf.lib")
#pragma comment(lib, "mfuuid.lib")
#pragma comment(lib, "mfsensorgroup.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "shlwapi.lib")

// {FB6C4281-0353-11D1-905F-0000C0CC16BA} PINNAME_VIDEO_CAPTURE
static const GUID EDMACAM_PINNAME_VIDEO_CAPTURE = {
    0xfb6c4281, 0x0353, 0x11d1, { 0x90, 0x5f, 0x00, 0x00, 0xc0, 0xcc, 0x16, 0xba }
};

// {ED8A0001-5C2C-4999-8666-912BD3E70011}
static const GUID CLSID_EdmaCamMFSource = {
    0xed8a0001, 0x5c2c, 0x4999, { 0x86, 0x66, 0x91, 0x2b, 0xd3, 0xe7, 0x00, 0x11 }
};
static const wchar_t* kClsidString = L"{ED8A0001-5C2C-4999-8666-912BD3E70011}";
static const wchar_t* kPipeName = L"\\\\.\\pipe\\EdmaCamProVCam";
static const wchar_t* kCameraName = L"edmacam PRO";

static const UINT32 kWidth = 1280;
static const UINT32 kHeight = 720;
static const UINT32 kFps = 30;
static const UINT32 kNv12Size = kWidth * kHeight * 3 / 2;
static const UINT32 kRgb32Size = kWidth * kHeight * 4;
static const UINT32 kFrameMagic = 0x4D414345; // 'ECAM'

static HMODULE g_hModule = nullptr;
static std::atomic<long> g_cObjects{ 0 };

// Build a clean dark-studio standby NV12 frame with subtle header bar so apps never show black error
static void FillStandbyNV12(uint8_t* dst) {
    if (!dst) return;
    const uint32_t yPlaneSize = kWidth * kHeight;
    uint8_t* yPlane = dst;
    uint8_t* uvPlane = dst + yPlaneSize;

    // Deep studio navy (#0f172a -> Y~24, U~140, V~122)
    memset(yPlane, 24, yPlaneSize);
    for (uint32_t i = 0; i < yPlaneSize / 2; i += 2) {
        uvPlane[i] = 140;
        uvPlane[i + 1] = 122;
    }

    // Center accent bar (#6366f1 -> Y~108, U~192, V~124)
    const uint32_t barTop = 340, barBot = 380;
    const uint32_t barLeft = 420, barRight = 860;
    for (uint32_t y = barTop; y < barBot; ++y) {
        memset(yPlane + y * kWidth + barLeft, 108, barRight - barLeft);
        if ((y & 1) == 0) {
            uint8_t* uvRow = uvPlane + (y / 2) * kWidth;
            for (uint32_t x = barLeft; x < barRight; x += 2) {
                uvRow[x] = 192;
                uvRow[x + 1] = 124;
            }
        }
    }
}

// Fast BT.601 full-range RGB24 -> NV12 conversion
static void ConvertRGB24ToNV12(const uint8_t* rgb, uint8_t* nv12, int w, int h) {
    uint8_t* yPlane = nv12;
    uint8_t* uvPlane = nv12 + w * h;

    for (int j = 0; j < h; ++j) {
        const uint8_t* row = rgb + j * w * 3;
        uint8_t* yRow = yPlane + j * w;
        const bool evenRow = (j & 1) == 0;
        uint8_t* uvRow = evenRow ? (uvPlane + (j / 2) * w) : nullptr;

        for (int i = 0; i < w; i += 2) {
            const int r0 = row[0], g0 = row[1], b0 = row[2];
            const int r1 = row[3], g1 = row[4], b1 = row[5];
            row += 6;

            int y0 = (77 * r0 + 150 * g0 + 29 * b0 + 128) >> 8;
            int y1 = (77 * r1 + 150 * g1 + 29 * b1 + 128) >> 8;
            yRow[i] = static_cast<uint8_t>(y0 < 0 ? 0 : (y0 > 255 ? 255 : y0));
            yRow[i + 1] = static_cast<uint8_t>(y1 < 0 ? 0 : (y1 > 255 ? 255 : y1));

            if (evenRow) {
                int u = ((-43 * r0 - 85 * g0 + 128 * b0 + 128) >> 8) + 128;
                int v = ((128 * r0 - 107 * g0 - 21 * b0 + 128) >> 8) + 128;
                uvRow[i] = static_cast<uint8_t>(u < 0 ? 0 : (u > 255 ? 255 : u));
                uvRow[i + 1] = static_cast<uint8_t>(v < 0 ? 0 : (v > 255 ? 255 : v));
            }
        }
    }
}

// Fast NV12 -> RGB32 (BGRA, top-down) fallback conversion if consumer requests RGB32
static void ConvertNV12ToRGB32(const uint8_t* nv12, uint8_t* bgra, int w, int h) {
    const uint8_t* yPlane = nv12;
    const uint8_t* uvPlane = nv12 + w * h;
    for (int j = 0; j < h; ++j) {
        const uint8_t* yRow = yPlane + j * w;
        const uint8_t* uvRow = uvPlane + (j / 2) * w;
        uint8_t* dst = bgra + j * w * 4;
        for (int i = 0; i < w; i += 2) {
            int u = static_cast<int>(uvRow[i]) - 128;
            int v = static_cast<int>(uvRow[i + 1]) - 128;
            int rAdd = (359 * v) >> 8;
            int gSub = (88 * u + 183 * v) >> 8;
            int bAdd = (454 * u) >> 8;

            for (int k = 0; k < 2; ++k) {
                int y = static_cast<int>(yRow[i + k]);
                int r = y + rAdd;
                int g = y - gSub;
                int b = y + bAdd;
                dst[0] = static_cast<uint8_t>(b < 0 ? 0 : (b > 255 ? 255 : b));
                dst[1] = static_cast<uint8_t>(g < 0 ? 0 : (g > 255 ? 255 : g));
                dst[2] = static_cast<uint8_t>(r < 0 ? 0 : (r > 255 ? 255 : r));
                dst[3] = 255;
                dst += 4;
            }
        }
    }
}

static HRESULT CreateVideoMediaType(REFGUID subtype, IMFMediaType** ppType) {
    if (!ppType) return E_POINTER;
    *ppType = nullptr;
    IMFMediaType* pType = nullptr;
    HRESULT hr = MFCreateMediaType(&pType);
    if (FAILED(hr)) return hr;

    const UINT32 stride = (subtype == MFVideoFormat_NV12) ? kWidth : (kWidth * 4);
    const UINT32 sampleSize = (subtype == MFVideoFormat_NV12) ? kNv12Size : kRgb32Size;

    pType->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    pType->SetGUID(MF_MT_SUBTYPE, subtype);
    pType->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
    pType->SetUINT32(MF_MT_ALL_SAMPLES_INDEPENDENT, TRUE);
    pType->SetUINT32(MF_MT_FIXED_SIZE_SAMPLES, TRUE);
    pType->SetUINT32(MF_MT_SAMPLE_SIZE, sampleSize);
    pType->SetUINT32(MF_MT_DEFAULT_STRIDE, stride);
    MFSetAttributeSize(pType, MF_MT_FRAME_SIZE, kWidth, kHeight);
    MFSetAttributeRatio(pType, MF_MT_FRAME_RATE, kFps, 1);
    MFSetAttributeRatio(pType, MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
    if (subtype == MFVideoFormat_NV12) {
        pType->SetUINT32(MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT601);
        pType->SetUINT32(MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_0_255);
    }

    *ppType = pType;
    return S_OK;
}

class CEdmaCamMediaSource;

class CEdmaCamMediaStream final : public IMFMediaStream2 {
public:
    CEdmaCamMediaStream(CEdmaCamMediaSource* pSource, IMFStreamDescriptor* pSD);
    ~CEdmaCamMediaStream();

    HRESULT Initialize();
    HRESULT StartStream(const PROPVARIANT* pvarStart);
    HRESULT StopStream();
    HRESULT PauseStream();
    HRESULT ShutdownStream();

    // IUnknown
    STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
    STDMETHODIMP_(ULONG) AddRef() override;
    STDMETHODIMP_(ULONG) Release() override;

    // IMFMediaEventGenerator
    STDMETHODIMP GetEvent(DWORD dwFlags, IMFMediaEvent** ppEvent) override;
    STDMETHODIMP BeginGetEvent(IMFAsyncCallback* pCallback, IUnknown* punkState) override;
    STDMETHODIMP EndGetEvent(IMFAsyncResult* pResult, IMFMediaEvent** ppEvent) override;
    STDMETHODIMP QueueEvent(MediaEventType met, REFGUID guidExtendedType, HRESULT hrStatus, const PROPVARIANT* pvValue) override;

    // IMFMediaStream
    STDMETHODIMP GetMediaSource(IMFMediaSource** ppMediaSource) override;
    STDMETHODIMP GetStreamDescriptor(IMFStreamDescriptor** ppStreamDescriptor) override;
    STDMETHODIMP RequestSample(IUnknown* pToken) override;

    // IMFMediaStream2
    STDMETHODIMP SetStreamState(MF_STREAM_STATE value) override;
    STDMETHODIMP GetStreamState(MF_STREAM_STATE* value) override;

private:
    static DWORD WINAPI WorkerThreadProc(LPVOID param);
    void WorkerLoop();
    bool PullLatestFrameFromPipe();
    HRESULT DeliverSample(IUnknown* pToken);

    std::atomic<long> m_refCount{ 1 };
    CRITICAL_SECTION m_cs;
    CEdmaCamMediaSource* m_pSource = nullptr;
    IMFStreamDescriptor* m_pStreamDesc = nullptr;
    IMFMediaEventQueue* m_pEventQueue = nullptr;
    MF_STREAM_STATE m_state = MF_STREAM_STATE_STOPPED;
    bool m_shutdown = false;

    HANDLE m_hThread = nullptr;
    HANDLE m_hSampleEvent = nullptr;
    HANDLE m_hStopEvent = nullptr;
    HANDLE m_hPaceTimer = nullptr;
    HANDLE m_hPipe = INVALID_HANDLE_VALUE;
    ULONGLONG m_lastConnectAttemptMs = 0;
    LONGLONG m_nextSampleTimeHns = 0;

    std::deque<IUnknown*> m_tokens;
    std::vector<uint8_t> m_nv12Buf;
    std::vector<uint8_t> m_standbyNv12;
    std::vector<uint8_t> m_rgb32Buf;
    bool m_hasLiveFrame = false;
};

class CEdmaCamMediaSource final : public IMFMediaSourceEx, public IMFGetService, public IKsControl {
public:
    CEdmaCamMediaSource();
    ~CEdmaCamMediaSource();

    HRESULT Initialize();

    // IUnknown
    STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override;
    STDMETHODIMP_(ULONG) AddRef() override;
    STDMETHODIMP_(ULONG) Release() override;

    // IMFMediaEventGenerator
    STDMETHODIMP GetEvent(DWORD dwFlags, IMFMediaEvent** ppEvent) override;
    STDMETHODIMP BeginGetEvent(IMFAsyncCallback* pCallback, IUnknown* punkState) override;
    STDMETHODIMP EndGetEvent(IMFAsyncResult* pResult, IMFMediaEvent** ppEvent) override;
    STDMETHODIMP QueueEvent(MediaEventType met, REFGUID guidExtendedType, HRESULT hrStatus, const PROPVARIANT* pvValue) override;

    // IMFMediaSource
    STDMETHODIMP GetCharacteristics(DWORD* pdwCharacteristics) override;
    STDMETHODIMP CreatePresentationDescriptor(IMFPresentationDescriptor** ppPresentationDescriptor) override;
    STDMETHODIMP Start(IMFPresentationDescriptor* pPresentationDescriptor, const GUID* pguidTimeFormat, const PROPVARIANT* pvarStartPosition) override;
    STDMETHODIMP Stop() override;
    STDMETHODIMP Pause() override;
    STDMETHODIMP Shutdown() override;

    // IMFMediaSourceEx
    STDMETHODIMP GetSourceAttributes(IMFAttributes** ppAttributes) override;
    STDMETHODIMP GetStreamAttributes(DWORD dwStreamIdentifier, IMFAttributes** ppAttributes) override;
    STDMETHODIMP SetD3DManager(IUnknown* pManager) override;

    // IMFGetService
    STDMETHODIMP GetService(REFGUID guidService, REFIID riid, LPVOID* ppvObject) override;

    // IKsControl
    STDMETHODIMP KsProperty(PKSPROPERTY Property, ULONG PropertyLength, LPVOID PropertyData, ULONG DataLength, ULONG* BytesReturned) override;
    STDMETHODIMP KsMethod(PKSMETHOD Method, ULONG MethodLength, LPVOID MethodData, ULONG DataLength, ULONG* BytesReturned) override;
    STDMETHODIMP KsEvent(PKSEVENT Event, ULONG EventLength, LPVOID EventData, ULONG DataLength, ULONG* BytesReturned) override;

private:
    std::atomic<long> m_refCount{ 1 };
    CRITICAL_SECTION m_cs;
    IMFMediaEventQueue* m_pEventQueue = nullptr;
    IMFPresentationDescriptor* m_pPresDesc = nullptr;
    IMFAttributes* m_pSourceAttrs = nullptr;
    IMFAttributes* m_pStreamAttrs = nullptr;
    CEdmaCamMediaStream* m_pStream = nullptr;
    bool m_shutdown = false;
    bool m_streamCreatedSent = false;
};

// ==================== CEdmaCamMediaStream ====================
CEdmaCamMediaStream::CEdmaCamMediaStream(CEdmaCamMediaSource* pSource, IMFStreamDescriptor* pSD)
    : m_pSource(pSource), m_pStreamDesc(pSD) {
    g_cObjects.fetch_add(1);
    InitializeCriticalSection(&m_cs);
    if (m_pSource) m_pSource->AddRef();
    if (m_pStreamDesc) m_pStreamDesc->AddRef();
    m_nv12Buf.resize(kNv12Size);
    m_standbyNv12.resize(kNv12Size);
    m_rgb32Buf.resize(kRgb32Size);
    FillStandbyNV12(m_standbyNv12.data());
    memcpy(m_nv12Buf.data(), m_standbyNv12.data(), kNv12Size);
}

CEdmaCamMediaStream::~CEdmaCamMediaStream() {
    ShutdownStream();
    if (m_pEventQueue) { m_pEventQueue->Release(); m_pEventQueue = nullptr; }
    if (m_pStreamDesc) { m_pStreamDesc->Release(); m_pStreamDesc = nullptr; }
    if (m_pSource) { m_pSource->Release(); m_pSource = nullptr; }
    DeleteCriticalSection(&m_cs);
    g_cObjects.fetch_sub(1);
}

HRESULT CEdmaCamMediaStream::Initialize() {
    HRESULT hr = MFCreateEventQueue(&m_pEventQueue);
    if (FAILED(hr)) return hr;
    m_hSampleEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    m_hStopEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    m_hPaceTimer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
    if (!m_hPaceTimer) {
        m_hPaceTimer = CreateWaitableTimerW(nullptr, TRUE, nullptr);
    }
    if (!m_hSampleEvent || !m_hStopEvent) return E_OUTOFMEMORY;
    m_hThread = CreateThread(nullptr, 0, WorkerThreadProc, this, 0, nullptr);
    return m_hThread ? S_OK : HRESULT_FROM_WIN32(GetLastError());
}

STDMETHODIMP CEdmaCamMediaStream::QueryInterface(REFIID riid, void** ppv) {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_IMFMediaEventGenerator || riid == IID_IMFMediaStream || riid == IID_IMFMediaStream2) {
        *ppv = static_cast<IMFMediaStream2*>(this);
        AddRef();
        return S_OK;
    }
    *ppv = nullptr;
    return E_NOINTERFACE;
}

STDMETHODIMP_(ULONG) CEdmaCamMediaStream::AddRef() { return static_cast<ULONG>(m_refCount.fetch_add(1) + 1); }
STDMETHODIMP_(ULONG) CEdmaCamMediaStream::Release() {
    long c = m_refCount.fetch_sub(1) - 1;
    if (c == 0) delete this;
    return static_cast<ULONG>(c);
}

STDMETHODIMP CEdmaCamMediaStream::GetEvent(DWORD dwFlags, IMFMediaEvent** ppEvent) {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    IMFMediaEventQueue* q = m_pEventQueue;
    if (q) q->AddRef();
    LeaveCriticalSection(&m_cs);
    HRESULT hr = q ? q->GetEvent(dwFlags, ppEvent) : MF_E_SHUTDOWN;
    if (q) q->Release();
    return hr;
}

STDMETHODIMP CEdmaCamMediaStream::BeginGetEvent(IMFAsyncCallback* pCallback, IUnknown* punkState) {
    EnterCriticalSection(&m_cs);
    HRESULT hr = m_shutdown ? MF_E_SHUTDOWN : m_pEventQueue->BeginGetEvent(pCallback, punkState);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaStream::EndGetEvent(IMFAsyncResult* pResult, IMFMediaEvent** ppEvent) {
    EnterCriticalSection(&m_cs);
    HRESULT hr = m_shutdown ? MF_E_SHUTDOWN : m_pEventQueue->EndGetEvent(pResult, ppEvent);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaStream::QueueEvent(MediaEventType met, REFGUID guidExtendedType, HRESULT hrStatus, const PROPVARIANT* pvValue) {
    EnterCriticalSection(&m_cs);
    HRESULT hr = m_shutdown ? MF_E_SHUTDOWN : m_pEventQueue->QueueEventParamVar(met, guidExtendedType, hrStatus, pvValue);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaStream::GetMediaSource(IMFMediaSource** ppMediaSource) {
    if (!ppMediaSource) return E_POINTER;
    EnterCriticalSection(&m_cs);
    if (m_shutdown || !m_pSource) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    *ppMediaSource = m_pSource;
    m_pSource->AddRef();
    LeaveCriticalSection(&m_cs);
    return S_OK;
}

STDMETHODIMP CEdmaCamMediaStream::GetStreamDescriptor(IMFStreamDescriptor** ppStreamDescriptor) {
    if (!ppStreamDescriptor) return E_POINTER;
    EnterCriticalSection(&m_cs);
    if (m_shutdown || !m_pStreamDesc) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    *ppStreamDescriptor = m_pStreamDesc;
    m_pStreamDesc->AddRef();
    LeaveCriticalSection(&m_cs);
    return S_OK;
}

STDMETHODIMP CEdmaCamMediaStream::RequestSample(IUnknown* pToken) {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) {
        LeaveCriticalSection(&m_cs);
        return MF_E_SHUTDOWN;
    }
    if (m_state == MF_STREAM_STATE_STOPPED) {
        LeaveCriticalSection(&m_cs);
        return MF_E_MEDIA_SOURCE_WRONGSTATE;
    }
    if (pToken) pToken->AddRef();
    m_tokens.push_back(pToken);
    LeaveCriticalSection(&m_cs);
    SetEvent(m_hSampleEvent);
    return S_OK;
}

STDMETHODIMP CEdmaCamMediaStream::SetStreamState(MF_STREAM_STATE value) {
    if (value == MF_STREAM_STATE_RUNNING) return StartStream(nullptr);
    if (value == MF_STREAM_STATE_PAUSED) return PauseStream();
    if (value == MF_STREAM_STATE_STOPPED) return StopStream();
    return MF_E_INVALIDREQUEST;
}

STDMETHODIMP CEdmaCamMediaStream::GetStreamState(MF_STREAM_STATE* value) {
    if (!value) return E_POINTER;
    EnterCriticalSection(&m_cs);
    *value = m_state;
    LeaveCriticalSection(&m_cs);
    return S_OK;
}

HRESULT CEdmaCamMediaStream::StartStream(const PROPVARIANT* pvarStart) {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    m_state = MF_STREAM_STATE_RUNNING;
    PROPVARIANT var;
    PropVariantInit(&var);
    if (pvarStart && pvarStart->vt != VT_EMPTY) {
        PropVariantCopy(&var, pvarStart);
    } else {
        var.vt = VT_EMPTY;
    }
    HRESULT hr = m_pEventQueue->QueueEventParamVar(MEStreamStarted, GUID_NULL, S_OK, &var);
    PropVariantClear(&var);
    LeaveCriticalSection(&m_cs);
    SetEvent(m_hSampleEvent);
    return hr;
}

HRESULT CEdmaCamMediaStream::PauseStream() {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    m_state = MF_STREAM_STATE_PAUSED;
    HRESULT hr = m_pEventQueue->QueueEventParamVar(MEStreamPaused, GUID_NULL, S_OK, nullptr);
    LeaveCriticalSection(&m_cs);
    return hr;
}

HRESULT CEdmaCamMediaStream::StopStream() {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    m_state = MF_STREAM_STATE_STOPPED;
    while (!m_tokens.empty()) {
        IUnknown* t = m_tokens.front();
        m_tokens.pop_front();
        if (t) t->Release();
    }
    HRESULT hr = m_pEventQueue->QueueEventParamVar(MEStreamStopped, GUID_NULL, S_OK, nullptr);
    LeaveCriticalSection(&m_cs);
    return hr;
}

HRESULT CEdmaCamMediaStream::ShutdownStream() {
    HANDLE hThreadToWait = nullptr;
    EnterCriticalSection(&m_cs);
    if (!m_shutdown) {
        m_shutdown = true;
        m_state = MF_STREAM_STATE_STOPPED;
        while (!m_tokens.empty()) {
            IUnknown* t = m_tokens.front();
            m_tokens.pop_front();
            if (t) t->Release();
        }
        if (m_hStopEvent) SetEvent(m_hStopEvent);
        if (m_hSampleEvent) SetEvent(m_hSampleEvent);
        hThreadToWait = m_hThread;
        m_hThread = nullptr;
        if (m_pEventQueue) m_pEventQueue->Shutdown();
    }
    LeaveCriticalSection(&m_cs);

    if (hThreadToWait) {
        WaitForSingleObject(hThreadToWait, 2000);
        CloseHandle(hThreadToWait);
    }
    if (m_hPipe != INVALID_HANDLE_VALUE) {
        CloseHandle(m_hPipe);
        m_hPipe = INVALID_HANDLE_VALUE;
    }
    if (m_hSampleEvent) { CloseHandle(m_hSampleEvent); m_hSampleEvent = nullptr; }
    if (m_hStopEvent) { CloseHandle(m_hStopEvent); m_hStopEvent = nullptr; }
    if (m_hPaceTimer) { CloseHandle(m_hPaceTimer); m_hPaceTimer = nullptr; }
    return S_OK;
}

DWORD WINAPI CEdmaCamMediaStream::WorkerThreadProc(LPVOID param) {
    static_cast<CEdmaCamMediaStream*>(param)->WorkerLoop();
    return 0;
}

bool CEdmaCamMediaStream::PullLatestFrameFromPipe() {
    const ULONGLONG now = GetTickCount64();
    if (m_hPipe == INVALID_HANDLE_VALUE) {
        if (now - m_lastConnectAttemptMs < 250) return false;
        m_lastConnectAttemptMs = now;
        HANDLE h = CreateFileW(kPipeName, GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
        if (h == INVALID_HANDLE_VALUE) return false;
        DWORD mode = PIPE_READMODE_BYTE;
        SetNamedPipeHandleState(h, &mode, nullptr, nullptr);
        m_hPipe = h;
    }

    uint8_t req = m_hasLiveFrame ? 'F' : 'I'; // 'I' requests current live frame even if unchanged
    DWORD written = 0;
    if (!WriteFile(m_hPipe, &req, 1, &written, nullptr) || written != 1) {
        CloseHandle(m_hPipe);
        m_hPipe = INVALID_HANDLE_VALUE;
        return false;
    }

    uint32_t header[3] = { 0, 0, 0 }; // [0]=magic, [1]=status (0=standby,1=newframe,2=unchanged), [2]=payloadBytes
    DWORD totalRead = 0;
    uint8_t* hPtr = reinterpret_cast<uint8_t*>(header);
    while (totalRead < sizeof(header)) {
        DWORD chunk = 0;
        if (!ReadFile(m_hPipe, hPtr + totalRead, static_cast<DWORD>(sizeof(header)) - totalRead, &chunk, nullptr) || chunk == 0) {
            CloseHandle(m_hPipe);
            m_hPipe = INVALID_HANDLE_VALUE;
            return false;
        }
        totalRead += chunk;
    }

    if (header[0] != kFrameMagic) {
        CloseHandle(m_hPipe);
        m_hPipe = INVALID_HANDLE_VALUE;
        return false;
    }
    if (header[1] == 2 && m_hasLiveFrame) {
        return true; // Reuse latest NV12 frame with 0 IPC copy
    }
    if (header[1] == 0 || header[2] != kNv12Size) {
        if (header[1] == 0) {
            m_hasLiveFrame = false;
            return false;
        }
        CloseHandle(m_hPipe);
        m_hPipe = INVALID_HANDLE_VALUE;
        return false;
    }

    totalRead = 0;
    while (totalRead < kNv12Size) {
        DWORD chunk = 0;
        if (!ReadFile(m_hPipe, m_nv12Buf.data() + totalRead, kNv12Size - totalRead, &chunk, nullptr) || chunk == 0) {
            CloseHandle(m_hPipe);
            m_hPipe = INVALID_HANDLE_VALUE;
            return false;
        }
        totalRead += chunk;
    }
    m_hasLiveFrame = true;
    return true;
}

HRESULT CEdmaCamMediaStream::DeliverSample(IUnknown* pToken) {
    if (!PullLatestFrameFromPipe() && !m_hasLiveFrame) {
        memcpy(m_nv12Buf.data(), m_standbyNv12.data(), kNv12Size);
    }

    GUID subtype = MFVideoFormat_NV12;
    if (m_pStreamDesc) {
        IMFMediaTypeHandler* pHandler = nullptr;
        if (SUCCEEDED(m_pStreamDesc->GetMediaTypeHandler(&pHandler)) && pHandler) {
            IMFMediaType* pCurType = nullptr;
            if (SUCCEEDED(pHandler->GetCurrentMediaType(&pCurType)) && pCurType) {
                pCurType->GetGUID(MF_MT_SUBTYPE, &subtype);
                pCurType->Release();
            }
            pHandler->Release();
        }
    }

    const bool wantRgb32 = (subtype == MFVideoFormat_RGB32);
    const UINT32 copyBytes = wantRgb32 ? kRgb32Size : kNv12Size;
    const uint8_t* srcData = m_nv12Buf.data();
    if (wantRgb32) {
        ConvertNV12ToRGB32(m_nv12Buf.data(), m_rgb32Buf.data(), static_cast<int>(kWidth), static_cast<int>(kHeight));
        srcData = m_rgb32Buf.data();
    }

    IMFSample* pSample = nullptr;
    IMFMediaBuffer* pBuffer = nullptr;
    HRESULT hr = MFCreateSample(&pSample);
    if (SUCCEEDED(hr)) hr = MFCreateMemoryBuffer(copyBytes, &pBuffer);
    if (SUCCEEDED(hr)) {
        BYTE* pDst = nullptr;
        hr = pBuffer->Lock(&pDst, nullptr, nullptr);
        if (SUCCEEDED(hr)) {
            memcpy(pDst, srcData, copyBytes);
            pBuffer->Unlock();
            pBuffer->SetCurrentLength(copyBytes);
            pSample->AddBuffer(pBuffer);
            const LONGLONG nowHns = MFGetSystemTime();
            if (m_nextSampleTimeHns == 0 || (nowHns - m_nextSampleTimeHns) > 1000000LL || (m_nextSampleTimeHns - nowHns) > 1000000LL) {
                m_nextSampleTimeHns = nowHns;
            }
            pSample->SetSampleTime(m_nextSampleTimeHns);
            pSample->SetSampleDuration(333333); // exact 30.00 fps in 100ns units
            m_nextSampleTimeHns += 333333LL;
            if (pToken) pSample->SetUnknown(MFSampleExtension_Token, pToken);

            EnterCriticalSection(&m_cs);
            if (!m_shutdown && m_pEventQueue && m_state == MF_STREAM_STATE_RUNNING) {
                hr = m_pEventQueue->QueueEventParamUnk(MEMediaSample, GUID_NULL, S_OK, pSample);
            }
            LeaveCriticalSection(&m_cs);
        }
    }
    if (pBuffer) pBuffer->Release();
    if (pSample) pSample->Release();
    return hr;
}

void CEdmaCamMediaStream::WorkerLoop() {
    LARGE_INTEGER qpcFreq = {};
    QueryPerformanceFrequency(&qpcFreq);
    const double qpcToMs = 1000.0 / static_cast<double>(qpcFreq.QuadPart > 0 ? qpcFreq.QuadPart : 1);
    LARGE_INTEGER nextFrameQpc = {};
    bool pacingInit = false;
    const LONGLONG frameStepQpc = static_cast<LONGLONG>(qpcFreq.QuadPart / 30);

    HANDLE waitHandles[2] = { m_hStopEvent, m_hSampleEvent };
    while (true) {
        DWORD waitRes = WaitForMultipleObjects(2, waitHandles, FALSE, INFINITE);
        if (waitRes == WAIT_OBJECT_0) break;

        while (true) {
            IUnknown* pToken = nullptr;
            bool shouldDeliver = false;
            EnterCriticalSection(&m_cs);
            if (!m_shutdown && m_state == MF_STREAM_STATE_RUNNING && !m_tokens.empty()) {
                pToken = m_tokens.front();
                m_tokens.pop_front();
                shouldDeliver = true;
            }
            LeaveCriticalSection(&m_cs);
            if (!shouldDeliver) break;

            LARGE_INTEGER nowQpc = {};
            QueryPerformanceCounter(&nowQpc);
            if (!pacingInit) {
                nextFrameQpc = nowQpc;
                pacingInit = true;
            } else {
                nextFrameQpc.QuadPart += frameStepQpc;
                const LONGLONG diffQpc = nextFrameQpc.QuadPart - nowQpc.QuadPart;
                if (diffQpc > 0) {
                    const double waitMs = static_cast<double>(diffQpc) * qpcToMs;
                    if (waitMs > 1.0 && m_hPaceTimer) {
                        LARGE_INTEGER due = {};
                        due.QuadPart = -static_cast<LONGLONG>(waitMs * 10000.0);
                        SetWaitableTimer(m_hPaceTimer, &due, 0, nullptr, nullptr, FALSE);
                        HANDLE paceHandles[2] = { m_hStopEvent, m_hPaceTimer };
                        if (WaitForMultipleObjects(2, paceHandles, FALSE, INFINITE) == WAIT_OBJECT_0) {
                            if (pToken) pToken->Release();
                            return;
                        }
                    }
                } else if ((-diffQpc * qpcToMs) > 100.0) {
                    nextFrameQpc = nowQpc;
                }
            }
            DeliverSample(pToken);
            if (pToken) pToken->Release();
        }
    }
}

// ==================== CEdmaCamMediaSource ====================
CEdmaCamMediaSource::CEdmaCamMediaSource() {
    g_cObjects.fetch_add(1);
    InitializeCriticalSection(&m_cs);
}

CEdmaCamMediaSource::~CEdmaCamMediaSource() {
    Shutdown();
    if (m_pStream) { m_pStream->Release(); m_pStream = nullptr; }
    if (m_pPresDesc) { m_pPresDesc->Release(); m_pPresDesc = nullptr; }
    if (m_pSourceAttrs) { m_pSourceAttrs->Release(); m_pSourceAttrs = nullptr; }
    if (m_pStreamAttrs) { m_pStreamAttrs->Release(); m_pStreamAttrs = nullptr; }
    if (m_pEventQueue) { m_pEventQueue->Release(); m_pEventQueue = nullptr; }
    DeleteCriticalSection(&m_cs);
    g_cObjects.fetch_sub(1);
}

HRESULT CEdmaCamMediaSource::Initialize() {
    HRESULT hr = MFCreateEventQueue(&m_pEventQueue);
    if (FAILED(hr)) return hr;

    hr = MFCreateAttributes(&m_pSourceAttrs, 1);
    if (FAILED(hr)) return hr;

    hr = MFCreateAttributes(&m_pStreamAttrs, 4);
    if (FAILED(hr)) return hr;
    m_pStreamAttrs->SetUINT32(MF_DEVICESTREAM_STREAM_ID, 0);
    m_pStreamAttrs->SetGUID(MF_DEVICESTREAM_STREAM_CATEGORY, EDMACAM_PINNAME_VIDEO_CAPTURE);
    m_pStreamAttrs->SetUINT32(MF_DEVICESTREAM_FRAMESERVER_SHARED, 1);
    m_pStreamAttrs->SetUINT32(MF_DEVICESTREAM_ATTRIBUTE_FRAMESOURCE_TYPES, MFFrameSourceTypes::MFFrameSourceTypes_Color);

    IMFMediaType* types[2] = { nullptr, nullptr };
    hr = CreateVideoMediaType(MFVideoFormat_NV12, &types[0]);
    if (SUCCEEDED(hr)) hr = CreateVideoMediaType(MFVideoFormat_RGB32, &types[1]);

    IMFStreamDescriptor* pSD = nullptr;
    if (SUCCEEDED(hr)) {
        hr = MFCreateStreamDescriptor(0, 2, types, &pSD);
    }
    if (SUCCEEDED(hr) && pSD) {
        IMFMediaTypeHandler* pHandler = nullptr;
        if (SUCCEEDED(pSD->GetMediaTypeHandler(&pHandler)) && pHandler) {
            pHandler->SetCurrentMediaType(types[0]);
            pHandler->Release();
        }
        pSD->SetUINT32(MF_DEVICESTREAM_STREAM_ID, 0);
        pSD->SetGUID(MF_DEVICESTREAM_STREAM_CATEGORY, EDMACAM_PINNAME_VIDEO_CAPTURE);
        pSD->SetUINT32(MF_DEVICESTREAM_FRAMESERVER_SHARED, 1);
        pSD->SetUINT32(MF_DEVICESTREAM_ATTRIBUTE_FRAMESOURCE_TYPES, MFFrameSourceTypes::MFFrameSourceTypes_Color);

        hr = MFCreatePresentationDescriptor(1, &pSD, &m_pPresDesc);
        if (SUCCEEDED(hr) && m_pPresDesc) {
            m_pPresDesc->SelectStream(0);
        }
        m_pStream = new (std::nothrow) CEdmaCamMediaStream(this, pSD);
        if (m_pStream) {
            hr = m_pStream->Initialize();
        } else {
            hr = E_OUTOFMEMORY;
        }
    }

    if (pSD) pSD->Release();
    if (types[0]) types[0]->Release();
    if (types[1]) types[1]->Release();
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::QueryInterface(REFIID riid, void** ppv) {
    if (!ppv) return E_POINTER;
    if (riid == IID_IUnknown || riid == IID_IMFMediaEventGenerator || riid == IID_IMFMediaSource || riid == IID_IMFMediaSourceEx) {
        *ppv = static_cast<IMFMediaSourceEx*>(this);
        AddRef();
        return S_OK;
    }
    if (riid == IID_IMFGetService) {
        *ppv = static_cast<IMFGetService*>(this);
        AddRef();
        return S_OK;
    }
    if (riid == __uuidof(IKsControl)) {
        *ppv = static_cast<IKsControl*>(this);
        AddRef();
        return S_OK;
    }
    *ppv = nullptr;
    return E_NOINTERFACE;
}

STDMETHODIMP_(ULONG) CEdmaCamMediaSource::AddRef() { return static_cast<ULONG>(m_refCount.fetch_add(1) + 1); }
STDMETHODIMP_(ULONG) CEdmaCamMediaSource::Release() {
    long c = m_refCount.fetch_sub(1) - 1;
    if (c == 0) delete this;
    return static_cast<ULONG>(c);
}

STDMETHODIMP CEdmaCamMediaSource::GetEvent(DWORD dwFlags, IMFMediaEvent** ppEvent) {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    IMFMediaEventQueue* q = m_pEventQueue;
    if (q) q->AddRef();
    LeaveCriticalSection(&m_cs);
    HRESULT hr = q ? q->GetEvent(dwFlags, ppEvent) : MF_E_SHUTDOWN;
    if (q) q->Release();
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::BeginGetEvent(IMFAsyncCallback* pCallback, IUnknown* punkState) {
    EnterCriticalSection(&m_cs);
    HRESULT hr = m_shutdown ? MF_E_SHUTDOWN : m_pEventQueue->BeginGetEvent(pCallback, punkState);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::EndGetEvent(IMFAsyncResult* pResult, IMFMediaEvent** ppEvent) {
    EnterCriticalSection(&m_cs);
    HRESULT hr = m_shutdown ? MF_E_SHUTDOWN : m_pEventQueue->EndGetEvent(pResult, ppEvent);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::QueueEvent(MediaEventType met, REFGUID guidExtendedType, HRESULT hrStatus, const PROPVARIANT* pvValue) {
    EnterCriticalSection(&m_cs);
    HRESULT hr = m_shutdown ? MF_E_SHUTDOWN : m_pEventQueue->QueueEventParamVar(met, guidExtendedType, hrStatus, pvValue);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::GetCharacteristics(DWORD* pdwCharacteristics) {
    if (!pdwCharacteristics) return E_POINTER;
    EnterCriticalSection(&m_cs);
    HRESULT hr = m_shutdown ? MF_E_SHUTDOWN : S_OK;
    if (SUCCEEDED(hr)) *pdwCharacteristics = MFMEDIASOURCE_IS_LIVE;
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::CreatePresentationDescriptor(IMFPresentationDescriptor** ppPresentationDescriptor) {
    if (!ppPresentationDescriptor) return E_POINTER;
    EnterCriticalSection(&m_cs);
    HRESULT hr = (m_shutdown || !m_pPresDesc) ? MF_E_SHUTDOWN : m_pPresDesc->Clone(ppPresentationDescriptor);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::Start(IMFPresentationDescriptor* pPresentationDescriptor, const GUID* pguidTimeFormat, const PROPVARIANT* pvarStartPosition) {
    if (pguidTimeFormat && *pguidTimeFormat != GUID_NULL) return MF_E_UNSUPPORTED_TIME_FORMAT;
    EnterCriticalSection(&m_cs);
    if (m_shutdown || !m_pStream) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }

    const MediaEventType streamEvt = m_streamCreatedSent ? MEUpdatedStream : MENewStream;
    m_streamCreatedSent = true;
    HRESULT hr = m_pEventQueue->QueueEventParamUnk(streamEvt, GUID_NULL, S_OK, static_cast<IMFMediaStream*>(m_pStream));
    if (SUCCEEDED(hr)) {
        hr = m_pStream->StartStream(pvarStartPosition);
    }
    if (SUCCEEDED(hr)) {
        PROPVARIANT var;
        PropVariantInit(&var);
        if (pvarStartPosition && pvarStartPosition->vt != VT_EMPTY) {
            PropVariantCopy(&var, pvarStartPosition);
        }
        hr = m_pEventQueue->QueueEventParamVar(MESourceStarted, GUID_NULL, S_OK, &var);
        PropVariantClear(&var);
    }
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::Stop() {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    if (m_pStream) m_pStream->StopStream();
    HRESULT hr = m_pEventQueue->QueueEventParamVar(MESourceStopped, GUID_NULL, S_OK, nullptr);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::Pause() {
    EnterCriticalSection(&m_cs);
    if (m_shutdown) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    if (m_pStream) m_pStream->PauseStream();
    HRESULT hr = m_pEventQueue->QueueEventParamVar(MESourcePaused, GUID_NULL, S_OK, nullptr);
    LeaveCriticalSection(&m_cs);
    return hr;
}

STDMETHODIMP CEdmaCamMediaSource::Shutdown() {
    EnterCriticalSection(&m_cs);
    if (!m_shutdown) {
        m_shutdown = true;
        if (m_pStream) m_pStream->ShutdownStream();
        if (m_pEventQueue) m_pEventQueue->Shutdown();
    }
    LeaveCriticalSection(&m_cs);
    return S_OK;
}

STDMETHODIMP CEdmaCamMediaSource::GetSourceAttributes(IMFAttributes** ppAttributes) {
    if (!ppAttributes) return E_POINTER;
    EnterCriticalSection(&m_cs);
    if (m_shutdown || !m_pSourceAttrs) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    *ppAttributes = m_pSourceAttrs;
    m_pSourceAttrs->AddRef();
    LeaveCriticalSection(&m_cs);
    return S_OK;
}

STDMETHODIMP CEdmaCamMediaSource::GetStreamAttributes(DWORD dwStreamIdentifier, IMFAttributes** ppAttributes) {
    if (!ppAttributes) return E_POINTER;
    if (dwStreamIdentifier != 0) return MF_E_INVALIDSTREAMNUMBER;
    EnterCriticalSection(&m_cs);
    if (m_shutdown || !m_pStreamAttrs) { LeaveCriticalSection(&m_cs); return MF_E_SHUTDOWN; }
    *ppAttributes = m_pStreamAttrs;
    m_pStreamAttrs->AddRef();
    LeaveCriticalSection(&m_cs);
    return S_OK;
}

STDMETHODIMP CEdmaCamMediaSource::SetD3DManager(IUnknown* pManager) {
    return S_OK;
}

STDMETHODIMP CEdmaCamMediaSource::GetService(REFGUID guidService, REFIID riid, LPVOID* ppvObject) {
    if (!ppvObject) return E_POINTER;
    *ppvObject = nullptr;
    return MF_E_UNSUPPORTED_SERVICE;
}

STDMETHODIMP CEdmaCamMediaSource::KsProperty(PKSPROPERTY Property, ULONG PropertyLength, LPVOID PropertyData, ULONG DataLength, ULONG* BytesReturned) {
    if (BytesReturned) *BytesReturned = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}

STDMETHODIMP CEdmaCamMediaSource::KsMethod(PKSMETHOD Method, ULONG MethodLength, LPVOID MethodData, ULONG DataLength, ULONG* BytesReturned) {
    if (BytesReturned) *BytesReturned = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}

STDMETHODIMP CEdmaCamMediaSource::KsEvent(PKSEVENT Event, ULONG EventLength, LPVOID EventData, ULONG DataLength, ULONG* BytesReturned) {
    if (BytesReturned) *BytesReturned = 0;
    return HRESULT_FROM_WIN32(ERROR_SET_NOT_FOUND);
}

// ==================== COM CLASS FACTORY & REGISTRATION ====================
class CClassFactory final : public IClassFactory {
public:
    STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IClassFactory) {
            *ppv = static_cast<IClassFactory*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    STDMETHODIMP_(ULONG) AddRef() override { return static_cast<ULONG>(m_refCount.fetch_add(1) + 1); }
    STDMETHODIMP_(ULONG) Release() override {
        long c = m_refCount.fetch_sub(1) - 1;
        if (c == 0) delete this;
        return static_cast<ULONG>(c);
    }
    STDMETHODIMP CreateInstance(IUnknown* pUnkOuter, REFIID riid, void** ppv) override {
        if (pUnkOuter) return CLASS_E_NOAGGREGATION;
        CEdmaCamMediaSource* pSrc = new (std::nothrow) CEdmaCamMediaSource();
        if (!pSrc) return E_OUTOFMEMORY;
        HRESULT hr = pSrc->Initialize();
        if (SUCCEEDED(hr)) {
            hr = pSrc->QueryInterface(riid, ppv);
        }
        pSrc->Release();
        return hr;
    }
    STDMETHODIMP LockServer(BOOL fLock) override {
        if (fLock) g_cObjects.fetch_add(1);
        else g_cObjects.fetch_sub(1);
        return S_OK;
    }
private:
    std::atomic<long> m_refCount{ 1 };
};

BOOL APIENTRY DllMain(HMODULE hModule, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        g_hModule = hModule;
        DisableThreadLibraryCalls(hModule);
    }
    return TRUE;
}

STDAPI DllCanUnloadNow() {
    return (g_cObjects.load() <= 0) ? S_OK : S_FALSE;
}

STDAPI DllGetClassObject(REFCLSID rclsid, REFIID riid, void** ppv) {
    if (rclsid != CLSID_EdmaCamMFSource) return CLASS_E_CLASSNOTAVAILABLE;
    CClassFactory* pFactory = new (std::nothrow) CClassFactory();
    if (!pFactory) return E_OUTOFMEMORY;
    HRESULT hr = pFactory->QueryInterface(riid, ppv);
    pFactory->Release();
    return hr;
}

STDAPI DllRegisterServer() {
    wchar_t modulePath[MAX_PATH] = { 0 };
    if (!GetModuleFileNameW(g_hModule, modulePath, MAX_PATH)) {
        return HRESULT_FROM_WIN32(GetLastError());
    }
    wchar_t keyPath[256];
    wsprintfW(keyPath, L"SOFTWARE\\Classes\\CLSID\\%s", kClsidString);
    HKEY hKey = nullptr;
    LONG res = RegCreateKeyExW(HKEY_LOCAL_MACHINE, keyPath, 0, nullptr, REG_OPTION_NON_VOLATILE, KEY_WRITE, nullptr, &hKey, nullptr);
    if (res != ERROR_SUCCESS) return HRESULT_FROM_WIN32(res);

    const wchar_t* desc = L"EdmaCam Pro Virtual Camera Source";
    RegSetValueExW(hKey, nullptr, 0, REG_SZ, reinterpret_cast<const BYTE*>(desc), static_cast<DWORD>((wcslen(desc) + 1) * sizeof(wchar_t)));

    HKEY hInproc = nullptr;
    res = RegCreateKeyExW(hKey, L"InprocServer32", 0, nullptr, REG_OPTION_NON_VOLATILE, KEY_WRITE, nullptr, &hInproc, nullptr);
    if (res == ERROR_SUCCESS) {
        RegSetValueExW(hInproc, nullptr, 0, REG_SZ, reinterpret_cast<const BYTE*>(modulePath), static_cast<DWORD>((wcslen(modulePath) + 1) * sizeof(wchar_t)));
        const wchar_t* model = L"Both";
        RegSetValueExW(hInproc, L"ThreadingModel", 0, REG_SZ, reinterpret_cast<const BYTE*>(model), static_cast<DWORD>((wcslen(model) + 1) * sizeof(wchar_t)));
        RegCloseKey(hInproc);
    }
    RegCloseKey(hKey);
    return HRESULT_FROM_WIN32(res);
}

STDAPI DllUnregisterServer() {
    wchar_t keyPath[256];
    wsprintfW(keyPath, L"SOFTWARE\\Classes\\CLSID\\%s", kClsidString);
    LONG res = RegDeleteTreeW(HKEY_LOCAL_MACHINE, keyPath);
    if (res == ERROR_FILE_NOT_FOUND) return S_OK;
    return HRESULT_FROM_WIN32(res);
}

// ==================== HOST SIDE (PIPE SERVER + IMFVirtualCamera) ====================
struct HostState {
    CRITICAL_SECTION cs;
    std::atomic<bool> running{ false };
    HANDLE hPipeThread = nullptr;
    IMFVirtualCamera* pVCam = nullptr;
    std::vector<uint8_t> latestNv12;
    std::vector<uint8_t> scratchConvertNv12;
    uint64_t frameSeq = 0;
    bool hasLiveFrame = false;
    bool csInit = false;
};

static HostState g_host;

static DWORD WINAPI HostClientThreadProc(LPVOID param) {
    HANDLE hPipe = static_cast<HANDLE>(param);
    std::vector<uint8_t> scratchNv12(kNv12Size);
    uint64_t lastClientSeq = 0;
    uint8_t req = 0;
    DWORD rd = 0;
    while (g_host.running.load() && ReadFile(hPipe, &req, 1, &rd, nullptr) && rd == 1) {
        const bool forceSend = (req == 'I');
        uint32_t status = 0; // 0=standby, 1=newframe, 2=unchanged
        EnterCriticalSection(&g_host.cs);
        const bool live = g_host.hasLiveFrame && g_host.latestNv12.size() == kNv12Size;
        if (live) {
            if (forceSend || g_host.frameSeq != lastClientSeq) {
                memcpy(scratchNv12.data(), g_host.latestNv12.data(), kNv12Size);
                lastClientSeq = g_host.frameSeq;
                status = 1;
            } else {
                status = 2;
            }
        }
        LeaveCriticalSection(&g_host.cs);

        uint32_t hdr[3] = { kFrameMagic, status, (status == 1) ? kNv12Size : 0 };
        DWORD wr = 0;
        if (!WriteFile(hPipe, hdr, sizeof(hdr), &wr, nullptr) || wr != sizeof(hdr)) break;
        if (status == 1) {
            DWORD sent = 0;
            bool ok = true;
            while (sent < kNv12Size) {
                DWORD chunk = 0;
                if (!WriteFile(hPipe, scratchNv12.data() + sent, kNv12Size - sent, &chunk, nullptr) || chunk == 0) {
                    ok = false;
                    break;
                }
                sent += chunk;
            }
            if (!ok) break;
        }
    }
    FlushFileBuffers(hPipe);
    DisconnectNamedPipe(hPipe);
    CloseHandle(hPipe);
    return 0;
}

static DWORD WINAPI HostPipeThreadProc(LPVOID) {
    // Allow LOCAL SERVICE (FrameServer), SYSTEM, Admins, Authenticated Users
    PSECURITY_DESCRIPTOR pSD = nullptr;
    SECURITY_ATTRIBUTES sa = { sizeof(SECURITY_ATTRIBUTES), nullptr, FALSE };
    if (ConvertStringSecurityDescriptorToSecurityDescriptorW(
            L"D:(A;;GRGW;;;SY)(A;;GRGW;;;LS)(A;;GRGW;;;BA)(A;;GRGW;;;AU)",
            SDDL_REVISION_1, &pSD, nullptr)) {
        sa.lpSecurityDescriptor = pSD;
    }

    while (g_host.running.load()) {
        HANDLE hPipe = CreateNamedPipeW(
            kPipeName,
            PIPE_ACCESS_DUPLEX,
            PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT,
            PIPE_UNLIMITED_INSTANCES,
            kNv12Size + 64,
            4096,
            0,
            pSD ? &sa : nullptr
        );
        if (hPipe == INVALID_HANDLE_VALUE) {
            Sleep(100);
            continue;
        }

        BOOL connected = ConnectNamedPipe(hPipe, nullptr) ? TRUE : (GetLastError() == ERROR_PIPE_CONNECTED);
        if (connected && g_host.running.load()) {
            HANDLE hClient = CreateThread(nullptr, 0, HostClientThreadProc, hPipe, 0, nullptr);
            if (hClient) {
                CloseHandle(hClient);
            } else {
                DisconnectNamedPipe(hPipe);
                CloseHandle(hPipe);
            }
        } else {
            CloseHandle(hPipe);
        }
    }

    if (pSD) LocalFree(pSD);
    return 0;
}

extern "C" {

int __stdcall EdmaCamMF_StartVirtualCamera(int systemLifetime) {
    if (!g_host.csInit) {
        InitializeCriticalSection(&g_host.cs);
        g_host.csInit = true;
    }
    if (g_host.running.load() && g_host.pVCam) return 0;

    CoInitializeEx(nullptr, COINIT_MULTITHREADED);

    EnterCriticalSection(&g_host.cs);
    g_host.latestNv12.resize(kNv12Size);
    FillStandbyNV12(g_host.latestNv12.data());
    g_host.hasLiveFrame = false;
    LeaveCriticalSection(&g_host.cs);

    g_host.running.store(true);
    if (!g_host.hPipeThread) {
        g_host.hPipeThread = CreateThread(nullptr, 0, HostPipeThreadProc, nullptr, 0, nullptr);
    }

    MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET);

    IMFVirtualCamera* pCam = nullptr;
    MFVirtualCameraLifetime lifetime = systemLifetime ? MFVirtualCameraLifetime_System : MFVirtualCameraLifetime_Session;
    MFVirtualCameraAccess access = systemLifetime ? MFVirtualCameraAccess_AllUsers : MFVirtualCameraAccess_CurrentUser;

    HRESULT hr = MFCreateVirtualCamera(
        MFVirtualCameraType_SoftwareCameraSource,
        lifetime,
        access,
        kCameraName,
        kClsidString,
        nullptr,
        0,
        &pCam
    );
    if (FAILED(hr) && systemLifetime) {
        // Fallback cleanly to per-session virtual camera (no UAC needed)
        hr = MFCreateVirtualCamera(
            MFVirtualCameraType_SoftwareCameraSource,
            MFVirtualCameraLifetime_Session,
            MFVirtualCameraAccess_CurrentUser,
            kCameraName,
            kClsidString,
            nullptr,
            0,
            &pCam
        );
    }
    if (FAILED(hr) || !pCam) {
        return static_cast<int>(hr);
    }

    hr = pCam->Start(nullptr);
    if (FAILED(hr)) {
        pCam->Release();
        return static_cast<int>(hr);
    }

    g_host.pVCam = pCam;
    return 0;
}

int __stdcall EdmaCamMF_SendRGB(const uint8_t* rgb, int width, int height) {
    if (!rgb || width != static_cast<int>(kWidth) || height != static_cast<int>(kHeight)) return -1;
    if (!g_host.csInit || !g_host.running.load()) return -2;
    if (g_host.scratchConvertNv12.size() != kNv12Size) {
        g_host.scratchConvertNv12.resize(kNv12Size);
    }
    ConvertRGB24ToNV12(rgb, g_host.scratchConvertNv12.data(), width, height);
    EnterCriticalSection(&g_host.cs);
    g_host.latestNv12.swap(g_host.scratchConvertNv12);
    g_host.frameSeq++;
    g_host.hasLiveFrame = true;
    LeaveCriticalSection(&g_host.cs);
    return 0;
}

void __stdcall EdmaCamMF_StopVirtualCamera() {
    g_host.running.store(false);
    HANDLE hWake = CreateFileW(kPipeName, GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
    if (hWake != INVALID_HANDLE_VALUE) CloseHandle(hWake);

    if (g_host.hPipeThread) {
        WaitForSingleObject(g_host.hPipeThread, 1500);
        CloseHandle(g_host.hPipeThread);
        g_host.hPipeThread = nullptr;
    }
    if (g_host.pVCam) {
        g_host.pVCam->Stop();
        g_host.pVCam->Shutdown();
        g_host.pVCam->Release();
        g_host.pVCam = nullptr;
    }
}

int __stdcall EdmaCamMF_IsRunning() {
    return (g_host.running.load() && g_host.pVCam != nullptr) ? 1 : 0;
}

} // extern "C"

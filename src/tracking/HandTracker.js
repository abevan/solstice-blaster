import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

/**
 * Wraps MediaPipe HandLandmarker (loaded 100% locally from ./mediapipe/)
 * and webcam video capture with mobile-safe playback, orientation-normalized
 * canvas capture, strict monotonic timestamps, and reliable CPU/GPU handling.
 */
export class HandTracker {
  constructor(videoElement) {
    this.video = videoElement;
    this.landmarker = null;
    this.vision = null;
    this.stream = null;
    this.isReady = false;
    this.isStreaming = false;
    this.facingMode = 'user'; // 'user' (front/selfie) | 'environment' (rear)
    this.delegate = 'CPU';
    this.preferredDelegate = 'CPU'; // Default CPU (XNNPACK SIMD): zero WebGL2 clash with Three.js & works reliably on mobile/Safari/desktop
    this.lastResult = null;
    this.lastError = null;
    this.framesProcessed = 0;
    this.detectErrors = 0;
    this._lastTimestampMs = 0;
    this._lastDetectMs = 0;
    this._lastInferMs = 0;
    this._videoFrameSeq = 0;
    this._lastProcessedSeq = -1;
    this._lastVideoTime = -1;
    this._vfcHandle = null;
    this._switchingDelegate = false;

    // Offscreen 2D canvas normalizes mobile EXIF/portrait camera rotation,
    // prevents WebGL video-texture upload failures, and keeps inference fast.
    this._captureCanvas = document.createElement('canvas');
    this._captureCtx = this._captureCanvas.getContext('2d', {
      willReadFrequently: false,
      alpha: false,
    });

    // Optional synthetic landmark provider for automated tests / demo harnesses
    this.syntheticProvider = null;

    this._ensureVideoAttrs();
  }

  get isMirrored() {
    return this.facingMode === 'user';
  }

  _isMobileDevice() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isTouchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || isTouchMac;
  }

  _isSoftwareWebGL() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = ext
        ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
        : String(gl.getParameter(gl.RENDERER) || '');
      return /swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);
    } catch {
      return false;
    }
  }

  _ensureVideoAttrs() {
    if (!this.video) return;
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.setAttribute('muted', '');
  }

  _startVideoFrameLoop() {
    this._stopVideoFrameLoop();
    if (!this.video || typeof this.video.requestVideoFrameCallback !== 'function') return;
    const onFrame = () => {
      this._videoFrameSeq += 1;
      if (this.isStreaming) {
        this._vfcHandle = this.video.requestVideoFrameCallback(onFrame);
      }
    };
    this._vfcHandle = this.video.requestVideoFrameCallback(onFrame);
  }

  _stopVideoFrameLoop() {
    if (
      this._vfcHandle !== null &&
      this.video &&
      typeof this.video.cancelVideoFrameCallback === 'function'
    ) {
      try {
        this.video.cancelVideoFrameCallback(this._vfcHandle);
      } catch {
        // Ignore if video already detached
      }
    }
    this._vfcHandle = null;
  }

  async _createLandmarker(delegate) {
    const modelAssetPath = new URL('./mediapipe/hand_landmarker.task', window.location.href).href;
    return HandLandmarker.createFromOptions(this.vision, {
      baseOptions: {
        modelAssetPath,
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.25,
      minHandPresenceConfidence: 0.25,
      minTrackingConfidence: 0.25,
    });
  }

  async initModel(onStatus, requestedDelegate = null) {
    const targetDelegate = requestedDelegate || this.preferredDelegate;
    if (this.isReady && this.landmarker && this.delegate === targetDelegate) return;

    const wasmBase = new URL('./mediapipe/wasm', window.location.href).href;

    if (!this.vision) {
      onStatus?.('Loading local WebAssembly vision runtime…');
      this.vision = await FilesetResolver.forVisionTasks(wasmBase);
    }

    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore cleanup errors
      }
      this.landmarker = null;
    }

    const useCpuOnly = targetDelegate === 'CPU' || this._isSoftwareWebGL();
    if (useCpuOnly) {
      onStatus?.('Initializing hand tracker (CPU)…');
      this.landmarker = await this._createLandmarker('CPU');
      this.delegate = 'CPU';
    } else {
      try {
        onStatus?.('Initializing hand tracker (GPU)…');
        this.landmarker = await this._createLandmarker('GPU');
        this.delegate = 'GPU';
      } catch (gpuErr) {
        console.warn('GPU delegate unavailable, falling back to CPU delegate:', gpuErr);
        onStatus?.('Switching hand tracker to CPU…');
        this.landmarker = await this._createLandmarker('CPU');
        this.delegate = 'CPU';
      }
    }

    this.detectErrors = 0;
    this.lastError = null;
    this.isReady = true;
  }

  async setDelegate(delegate, onStatus) {
    const next = delegate === 'GPU' ? 'GPU' : 'CPU';
    this.preferredDelegate = next;
    if (!this.isReady && !this.vision) return;
    this._switchingDelegate = true;
    try {
      this.isReady = false;
      await this.initModel(onStatus, next);
    } finally {
      this._switchingDelegate = false;
    }
  }

  _withTimeout(promise, ms, timeoutMessage) {
    let timerId;
    const timeout = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        const err = new Error(timeoutMessage);
        err.name = 'TimeoutError';
        reject(err);
      }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timerId));
  }

  async _tryPlayVideo(timeoutMs = 1000) {
    if (!this.video) return;
    try {
      const p = this.video.play();
      if (p && typeof p.then === 'function') {
        await Promise.race([
          p.catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, timeoutMs)),
        ]);
      }
    } catch {
      // Will retry automatically via ensurePlaying() once dock is visible
    }
  }

  async startCamera(onStatus, facingMode = this.facingMode) {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      throw new Error('Camera requires an HTTPS connection.');
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera API unavailable here. Try opening in Safari or Chrome.');
    }

    this.stopCamera();
    this.facingMode = facingMode === 'environment' ? 'environment' : 'user';
    this._ensureVideoAttrs();

    onStatus?.('Requesting camera permission…');
    const slowPromptTimer = setTimeout(() => {
      onStatus?.('Waiting for camera permission… Tap Allow (or open in Safari/Chrome).');
    }, 4500);

    const constraintCandidates = [
      {
        video: {
          facingMode: { ideal: this.facingMode },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      },
      {
        video: true,
        audio: false,
      },
    ];

    let lastErr = null;
    try {
      for (const constraints of constraintCandidates) {
        try {
          this.stream = await this._withTimeout(
            navigator.mediaDevices.getUserMedia(constraints),
            15000,
            'Camera permission timed out. Check your browser prompt or open directly in Safari / Chrome.'
          );
          break;
        } catch (err) {
          lastErr = err;
          // Stop immediately on permission denial, timeout, or security blocks
          if (
            err &&
            (err.name === 'NotAllowedError' ||
              err.name === 'SecurityError' ||
              err.name === 'TimeoutError' ||
              err.name === 'NotReadableError')
          ) {
            throw err;
          }
        }
      }
    } finally {
      clearTimeout(slowPromptTimer);
    }

    if (!this.stream) {
      throw lastErr || new Error('Could not open camera stream.');
    }

    onStatus?.('Camera connected — starting video feed…');

    // Detect actual facing mode if browser reports it
    const track = this.stream.getVideoTracks()[0];
    if (track && typeof track.getSettings === 'function') {
      const settings = track.getSettings();
      if (settings.facingMode === 'environment' || settings.facingMode === 'user') {
        this.facingMode = settings.facingMode;
      }
    }

    this.video.srcObject = this.stream;

    // Kick play immediately inside user gesture chain without ever deadlocking
    await this._tryPlayVideo(900);

    // Wait briefly for video metadata/dimensions (never hangs even if occluded during title modal)
    await new Promise((resolve) => {
      if (this.video.readyState >= 1 && this.video.videoWidth > 0) {
        resolve();
        return;
      }

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        this.video.removeEventListener('loadedmetadata', onReady);
        this.video.removeEventListener('loadeddata', onReady);
        this.video.removeEventListener('canplay', onReady);
        resolve();
      };

      const onReady = () => {
        if (this.video.videoWidth > 0 || this.video.readyState >= 2) {
          done();
        }
      };
      const timeoutId = setTimeout(done, 1800);

      this.video.addEventListener('loadedmetadata', onReady);
      this.video.addEventListener('loadeddata', onReady);
      this.video.addEventListener('canplay', onReady);
    });

    this.isStreaming = true;
    this._lastVideoTime = -1;
    this._videoFrameSeq = 0;
    this._lastProcessedSeq = -1;
    this.framesProcessed = 0;
    this._startVideoFrameLoop();
  }

  async switchCamera(onStatus) {
    const nextFacing = this.facingMode === 'user' ? 'environment' : 'user';
    await this.startCamera(onStatus, nextFacing);
    return this.facingMode;
  }

  ensurePlaying() {
    if (!this.isStreaming || !this.video || !this.stream) return;
    const now = performance.now();
    if (this._lastPlayRetryMs && now - this._lastPlayRetryMs < 800) return;
    if (this.video.paused || this.video.readyState === 0) {
      this._lastPlayRetryMs = now;
      const p = this.video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    }
  }

  stopCamera() {
    this._stopVideoFrameLoop();
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
    this.isStreaming = false;
    this.lastResult = null;
    this._lastVideoTime = -1;
    this._videoFrameSeq = 0;
    this._lastProcessedSeq = -1;
  }

  /**
   * Draw current camera frame into a lightweight, orientation-correct canvas
   * so MediaPipe gets consistent upright pixels across mobile & desktop browsers.
   */
  _captureVideoFrame() {
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    if (!vw || !vh) return null;

    const maxDim = this._isMobileDevice() ? 352 : 416;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const cw = Math.max(64, Math.round(vw * scale));
    const ch = Math.max(64, Math.round(vh * scale));

    if (this._captureCanvas.width !== cw || this._captureCanvas.height !== ch) {
      this._captureCanvas.width = cw;
      this._captureCanvas.height = ch;
    }

    this._captureCtx.drawImage(this.video, 0, 0, cw, ch);
    return this._captureCanvas;
  }

  /**
   * Detect hand landmarks on the current video frame with adaptive throttling,
   * strict monotonic integer timestamps, and automatic GPU->CPU recovery.
   */
  detect(nowMs) {
    if (this.syntheticProvider) {
      this.lastResult = this.syntheticProvider(nowMs);
      return this.lastResult;
    }

    if (!this.isReady || !this.isStreaming || !this.landmarker || this._switchingDelegate) {
      return null;
    }

    if (this.video.paused) {
      this.ensurePlaying();
    }

    if (this.video.readyState < 2 || this.video.videoWidth === 0 || this.video.videoHeight === 0) {
      return this.lastResult;
    }

    const isMobile = this._isMobileDevice();
    const baseGap = isMobile ? 33 : 20;
    const minGap = this._lastInferMs > 25 ? Math.min(130, this._lastInferMs * 1.35) : baseGap;
    const elapsedSinceDetect = nowMs - this._lastDetectMs;
    if (this._lastDetectMs && elapsedSinceDetect < minGap) {
      return this.lastResult;
    }

    // Determine whether a fresh video frame is ready without ever locking up
    // on mobile Safari where video.currentTime on MediaStreams can stall at 0.
    const hasVfc = this._videoFrameSeq > 0;
    const videoTime = this.video.currentTime;
    const isFreshFrame = hasVfc
      ? this._videoFrameSeq !== this._lastProcessedSeq
      : videoTime !== this._lastVideoTime || elapsedSinceDetect >= Math.max(55, minGap);

    if (!isFreshFrame) {
      return this.lastResult;
    }

    const frameCanvas = this._captureVideoFrame();
    if (!frameCanvas) {
      return this.lastResult;
    }

    this._lastProcessedSeq = this._videoFrameSeq;
    this._lastVideoTime = videoTime;
    this._lastDetectMs = nowMs;

    const ts = Math.max(this._lastTimestampMs + 1, Math.round(performance.now()));
    this._lastTimestampMs = ts;

    const t0 = performance.now();
    try {
      this.lastResult = this.landmarker.detectForVideo(frameCanvas, ts);
      this.framesProcessed += 1;
      this.detectErrors = 0;
      this.lastError = null;
    } catch (err) {
      this.detectErrors += 1;
      this.lastError = err?.message || String(err);
      console.warn('Hand detection frame error:', err);

      // Auto-recover if GPU delegate throws during inference
      if (this.delegate === 'GPU' && this.detectErrors >= 2 && !this._switchingDelegate) {
        console.warn('Falling back to CPU delegate after GPU inference error.');
        this.setDelegate('CPU').catch(() => {});
      }
    }
    this._lastInferMs = performance.now() - t0;

    return this.lastResult;
  }
}

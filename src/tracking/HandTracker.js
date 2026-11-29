import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

/**
 * Wraps MediaPipe HandLandmarker (loaded 100% locally from /mediapipe/)
 * and webcam video capture.
 */
export class HandTracker {
  constructor(videoElement) {
    this.video = videoElement;
    this.landmarker = null;
    this.stream = null;
    this.isReady = false;
    this.isStreaming = false;
    this.lastVideoTime = -1;
    this.lastResult = null;
    this.delegate = 'GPU';
    // Optional synthetic landmark provider for automated tests / demo harnesses
    this.syntheticProvider = null;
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

  async initModel(onStatus) {
    if (this.isReady && this.landmarker) return;

    const wasmBase = new URL('./mediapipe/wasm', window.location.href).href;
    const modelAssetPath = new URL('./mediapipe/hand_landmarker.task', window.location.href).href;

    onStatus?.('Loading local WebAssembly vision runtime…');
    const vision = await FilesetResolver.forVisionTasks(wasmBase);
    const preferCpu = this._isSoftwareWebGL();

    const createWith = (delegate) =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath,
          delegate,
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });

    if (preferCpu) {
      onStatus?.('Initializing 3D hand landmark model (CPU)…');
      this.landmarker = await createWith('CPU');
      this.delegate = 'CPU';
    } else {
      // Prefer GPU delegate for 60fps real-time hand tracking, with automatic CPU fallback
      try {
        onStatus?.('Initializing 3D hand landmark model (GPU)…');
        this.landmarker = await createWith('GPU');
        this.delegate = 'GPU';
      } catch (gpuErr) {
        console.warn('GPU delegate unavailable, falling back to CPU delegate:', gpuErr);
        onStatus?.('Initializing 3D hand landmark model (CPU)…');
        this.landmarker = await createWith('CPU');
        this.delegate = 'CPU';
      }
    }

    this.isReady = true;
  }

  async startCamera(onStatus) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Webcam access is not available in this browser context.');
    }

    onStatus?.('Requesting webcam permission…');
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 60 },
      },
      audio: false,
    });

    this.video.srcObject = this.stream;
    await new Promise((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = (err) => {
        cleanup();
        reject(err);
      };
      const cleanup = () => {
        this.video.removeEventListener('loadeddata', onLoaded);
        this.video.removeEventListener('error', onError);
      };
      this.video.addEventListener('loadeddata', onLoaded);
      this.video.addEventListener('error', onError);
    });

    await this.video.play();
    this.isStreaming = true;
    this.lastVideoTime = -1;
  }

  stopCamera() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.video.srcObject = null;
    this.isStreaming = false;
    this.lastResult = null;
  }

  /**
   * Detect hand landmarks on the current video frame (deduplicated per video timestamp,
   * with adaptive throttling so slower devices never starve 3D frame rendering).
   */
  detect(nowMs) {
    if (this.syntheticProvider) {
      this.lastResult = this.syntheticProvider(nowMs);
      return this.lastResult;
    }

    if (!this.isReady || !this.isStreaming || !this.landmarker) {
      return null;
    }

    if (this.video.readyState < 2 || this.video.videoWidth === 0) {
      return this.lastResult;
    }

    const minGap = this._lastInferMs > 28 ? Math.min(120, this._lastInferMs * 1.4) : 16;
    if (this._lastDetectMs && nowMs - this._lastDetectMs < minGap) {
      return this.lastResult;
    }

    const videoTime = this.video.currentTime;
    if (videoTime !== this.lastVideoTime) {
      this.lastVideoTime = videoTime;
      this._lastDetectMs = nowMs;
      const t0 = performance.now();
      try {
        this.lastResult = this.landmarker.detectForVideo(this.video, nowMs);
      } catch (err) {
        console.warn('Hand detection frame error:', err);
      }
      this._lastInferMs = performance.now() - t0;
    }

    return this.lastResult;
  }
}

/**
 * Renders the live 21-landmark hand skeleton onto the webcam PIP canvas
 * (with exact object-fit: cover aspect alignment for both portrait & landscape cameras)
 * and drives the vertical Thumb Hammer trigger gauge + status pills.
 */

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [5, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [9, 13], [13, 14], [14, 15], [15, 16],// Ring
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20], // Pinky & Palm
];

export class WebcamOverlay {
  constructor() {
    this.video = document.getElementById('webcam-video');
    this.canvas = document.getElementById('skeleton-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.pipPlaceholder = document.getElementById('pip-placeholder');
    this.pipPlaceholderText = document.getElementById('pip-placeholder-text');
    this.handSideBadge = document.getElementById('hand-side-badge');
    this.pipFrame = document.getElementById('pip-frame');
    this.trackerDock = document.getElementById('tracker-dock');

    this.gaugeFill = document.getElementById('gauge-fill');
    this.gaugeDot = document.getElementById('gauge-thumb-dot');
    this.gaugeFireLine = document.getElementById('gauge-fire-line');
    this.gaugeResetLine = document.getElementById('gauge-reset-line');

    this.pillGesture = document.getElementById('pill-gesture');
    this.pillTrigger = document.getElementById('pill-trigger');
    this.mouseHint = document.getElementById('mouse-controls-hint');

    this.mirrored = true;
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);
  }

  setMode(source) {
    if (source === 'webcam') {
      this.pipPlaceholder.classList.add('is-hidden');
      this.mouseHint.classList.add('is-hidden');
      this.trackerDock.classList.remove('is-touch-mode');
    } else {
      this.pipPlaceholder.classList.remove('is-hidden');
      this.pipPlaceholderText.textContent = this.isTouchDevice ? 'TOUCH MODE' : 'MOUSE DEMO';
      this.mouseHint.classList.toggle('is-hidden', this.isTouchDevice);
      this.trackerDock.classList.toggle('is-touch-mode', this.isTouchDevice);
    }
  }

  setMirrored(mirrored) {
    this.mirrored = Boolean(mirrored);
    if (this.video) {
      this.video.classList.toggle('is-unmirrored', !this.mirrored);
    }
  }

  /**
   * Toggle PIP visibility WITHOUT setting display:none on the active <video>,
   * which would pause/suspend camera decoding on iOS Safari and Android Chrome.
   */
  setPipVisible(visible) {
    this.pipFrame.classList.toggle('is-pip-minimized', !visible);
    this.trackerDock.classList.toggle('is-pip-collapsed', !visible);
  }

  /**
   * Map normalized MediaPipe landmark (0..1) into canvas coordinates matching
   * CSS object-fit: cover on #webcam-video so portrait & landscape feeds align 1:1.
   */
  _projectLandmark(lmX, lmY, cw, ch) {
    const vw = this.video?.videoWidth || cw;
    const vh = this.video?.videoHeight || ch;
    const videoAspect = vw / vh;
    const boxAspect = cw / ch;

    let drawW = cw;
    let drawH = ch;
    let offsetX = 0;
    let offsetY = 0;

    if (videoAspect > boxAspect) {
      // Video wider than box -> horizontal sides cropped
      drawH = ch;
      drawW = ch * videoAspect;
      offsetX = (cw - drawW) * 0.5;
    } else {
      // Video taller than box -> top/bottom cropped
      drawW = cw;
      drawH = cw / videoAspect;
      offsetY = (ch - drawH) * 0.5;
    }

    const sx = this.mirrored ? 1 - lmX : lmX;
    return [offsetX + sx * drawW, offsetY + lmY * drawH];
  }

  update(telemetry, trackerInfo = null) {
    // 1. Update live Thumb Hammer Gauge
    const pct = Math.max(0, Math.min(100, telemetry.thumbLift * 100));
    this.gaugeFill.style.height = `${pct}%`;
    this.gaugeDot.style.bottom = `${pct}%`;
    this.gaugeFireLine.style.bottom = `${telemetry.fireThreshold * 100}%`;
    this.gaugeResetLine.style.bottom = `${telemetry.resetThreshold * 100}%`;
    this.gaugeFill.classList.toggle('is-fired', telemetry.triggerState === 'fired');

    // 2. Hand side + engine badge
    const engineTag = trackerInfo && telemetry.source === 'webcam' ? ` · ${trackerInfo.delegate}` : '';
    if (telemetry.detected) {
      this.handSideBadge.textContent = `${(telemetry.handedness || 'right').toUpperCase()}${engineTag}`;
    } else {
      this.handSideBadge.textContent = `NO HAND${engineTag}`;
    }

    // 3. Status pills
    if (!telemetry.detected && telemetry.source === 'webcam') {
      this.pillGesture.textContent = 'SHOW HAND';
      this.pillGesture.className = 'status-pill pill-idle';
      if (trackerInfo && trackerInfo.videoReady === false) {
        this.pillTrigger.textContent = 'STARTING CAM…';
      } else {
        this.pillTrigger.textContent = 'HOLD IN VIEW';
      }
      this.pillTrigger.className = 'status-pill pill-idle';
    } else if (telemetry.isBlaster) {
      this.pillGesture.textContent = 'BLASTER ARMED';
      this.pillGesture.className = 'status-pill pill-blaster';
      if (telemetry.triggerState === 'cocked') {
        this.pillTrigger.textContent =
          telemetry.source === 'mouse' && this.isTouchDevice ? 'TAP / FIRE' : 'DROP THUMB';
        this.pillTrigger.className = 'status-pill pill-cocked';
      } else {
        this.pillTrigger.textContent =
          telemetry.source === 'mouse' && this.isTouchDevice ? 'RELEASE' : 'LIFT THUMB';
        this.pillTrigger.className = 'status-pill pill-fired';
      }
    } else {
      this.pillGesture.textContent = 'HAND MIRROR';
      this.pillGesture.className = 'status-pill pill-hand';
      this.pillTrigger.textContent =
        telemetry.source === 'mouse' && this.isTouchDevice ? 'TAP BLASTER' : 'FINGER GUN';
      this.pillTrigger.className = 'status-pill pill-idle';
    }

    // 4. Sync skeleton canvas size to actual rendered PIP frame box
    const rectW = Math.round(this.pipFrame.clientWidth) || 204;
    const rectH = Math.round(this.pipFrame.clientHeight) || 146;
    if (rectW > 20 && rectH > 20 && (this.canvas.width !== rectW || this.canvas.height !== rectH)) {
      this.canvas.width = rectW;
      this.canvas.height = rectH;
    }

    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const lm = telemetry.rawLandmarks;
    if (!lm || lm.length < 21) return;

    const pt = (idx) => this._projectLandmark(lm[idx].x, lm[idx].y, w, h);

    // Draw bones
    ctx.lineCap = 'round';
    for (const [a, b] of HAND_CONNECTIONS) {
      const [x1, y1] = pt(a);
      const [x2, y2] = pt(b);

      const isThumbBone = a <= 4 && b <= 4;
      const isIndexBone = (a >= 5 && a <= 8 && b >= 5 && b <= 8) || (a === 0 && b === 5);

      if (telemetry.isBlaster && isThumbBone) {
        ctx.strokeStyle = telemetry.triggerState === 'cocked' ? '#4ce8ba' : '#f2784b';
        ctx.lineWidth = 3.2;
      } else if (telemetry.isBlaster && isIndexBone) {
        ctx.strokeStyle = '#ffd573';
        ctx.lineWidth = 3.2;
      } else {
        ctx.strokeStyle = 'rgba(248, 240, 224, 0.78)';
        ctx.lineWidth = 2;
      }

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Draw landmark joints
    for (let i = 0; i < 21; i++) {
      const [x, y] = pt(i);
      const isThumbTip = i === 4;
      const isIndexTip = i === 8;

      ctx.beginPath();
      ctx.arc(x, y, isThumbTip || isIndexTip ? 4.2 : 2.5, 0, Math.PI * 2);

      if (isThumbTip && telemetry.isBlaster) {
        ctx.fillStyle = telemetry.triggerState === 'cocked' ? '#5ef2c7' : '#ff6b4a';
      } else if (isIndexTip && telemetry.isBlaster) {
        ctx.fillStyle = '#ffe285';
      } else {
        ctx.fillStyle = '#fff9ee';
      }
      ctx.fill();
    }
  }
}

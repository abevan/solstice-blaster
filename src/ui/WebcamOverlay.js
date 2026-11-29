/**
 * Renders the live 21-landmark mirrored hand skeleton onto the webcam PIP canvas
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
    this.canvas = document.getElementById('skeleton-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.pipPlaceholder = document.getElementById('pip-placeholder');
    this.pipPlaceholderText = document.getElementById('pip-placeholder-text');
    this.handSideBadge = document.getElementById('hand-side-badge');
    this.pipFrame = document.getElementById('pip-frame');

    this.gaugeFill = document.getElementById('gauge-fill');
    this.gaugeDot = document.getElementById('gauge-thumb-dot');
    this.gaugeFireLine = document.getElementById('gauge-fire-line');
    this.gaugeResetLine = document.getElementById('gauge-reset-line');

    this.pillGesture = document.getElementById('pill-gesture');
    this.pillTrigger = document.getElementById('pill-trigger');
    this.mouseHint = document.getElementById('mouse-controls-hint');
  }

  setMode(source) {
    if (source === 'webcam') {
      this.pipPlaceholder.classList.add('is-hidden');
      this.mouseHint.classList.add('is-hidden');
    } else {
      this.pipPlaceholder.classList.remove('is-hidden');
      this.pipPlaceholderText.textContent = 'MOUSE DEMO MODE';
      this.mouseHint.classList.remove('is-hidden');
    }
  }

  setPipVisible(visible) {
    this.pipFrame.classList.toggle('is-hidden', !visible);
  }

  update(telemetry) {
    // 1. Update live Thumb Hammer Gauge
    const pct = Math.max(0, Math.min(100, telemetry.thumbLift * 100));
    this.gaugeFill.style.height = `${pct}%`;
    this.gaugeDot.style.bottom = `${pct}%`;
    this.gaugeFireLine.style.bottom = `${telemetry.fireThreshold * 100}%`;
    this.gaugeResetLine.style.bottom = `${telemetry.resetThreshold * 100}%`;
    this.gaugeFill.classList.toggle('is-fired', telemetry.triggerState === 'fired');

    // 2. Hand side badge
    this.handSideBadge.textContent = telemetry.detected
      ? (telemetry.handedness || 'right').toUpperCase()
      : 'NO HAND';

    // 3. Status pills
    if (!telemetry.detected && telemetry.source === 'webcam') {
      this.pillGesture.textContent = 'SHOW HAND';
      this.pillGesture.className = 'status-pill pill-idle';
      this.pillTrigger.textContent = 'WAITING…';
      this.pillTrigger.className = 'status-pill pill-idle';
    } else if (telemetry.isBlaster) {
      this.pillGesture.textContent = 'BLASTER ARMED';
      this.pillGesture.className = 'status-pill pill-blaster';
      if (telemetry.triggerState === 'cocked') {
        this.pillTrigger.textContent = 'DROP THUMB';
        this.pillTrigger.className = 'status-pill pill-cocked';
      } else {
        this.pillTrigger.textContent = 'LIFT THUMB';
        this.pillTrigger.className = 'status-pill pill-fired';
      }
    } else {
      this.pillGesture.textContent = 'HAND MIRROR';
      this.pillGesture.className = 'status-pill pill-hand';
      this.pillTrigger.textContent = 'FINGER GUN';
      this.pillTrigger.className = 'status-pill pill-idle';
    }

    // 4. Draw color-coded mirrored 21-landmark skeleton on PIP canvas
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const lm = telemetry.rawLandmarks;
    if (!lm || lm.length < 21) return;

    const pt = (idx) => [(1 - lm[idx].x) * w, lm[idx].y * h];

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
        ctx.strokeStyle = 'rgba(248, 240, 224, 0.72)';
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

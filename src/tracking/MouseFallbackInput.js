import * as THREE from 'three';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Full-featured Mouse + Keyboard + Native Mobile Touch controller
 * outputting the exact same HandTelemetry interface as GestureRecognizer.
 *
 * Desktop Controls:
 * - Move mouse: Aim & tilt 3D wrist smoothly
 * - Right-Click or F: Toggle between Open Hand Mirror and Finger-Gun Blaster
 * - Press & Hold Left-Click or Space: Lower thumb hammer (fires ONCE)
 * - Release Left-Click or Space: Lift thumb hammer back up to reset
 * - Mouse Wheel: Roll wrist angle
 *
 * Mobile Touch Controls:
 * - Drag on gallery: Smoothly glide aim reticle & 3D blaster
 * - Quick tap on a target: Snap aim & fire a crisp single-action shot
 * - Bottom-right FIRE button: Hold to drop thumb & fire once, release to re-cock (works multi-touch while dragging!)
 * - Bottom-right BLASTER / HAND button: Morph between Solar Blaster and Open Hand
 */
export class MouseFallbackInput {
  constructor(domElement) {
    this.dom = domElement;
    this.active = false;
    this.isPortrait = false;
    this.aimNdc = { x: 0, y: 0.05 };
    this.targetAim = { x: 0, y: 0.05 };
    this.wristRoll = 0;
    this.isBlaster = true;
    this.thumbPressed = false;
    this.externalThumbPressed = false;
    this._tapPulseTimer = 0;
    this.thumbLift = 0.85;
    this.triggerState = 'cocked';
    this.fireThreshold = 0.40;
    this.resetThreshold = 0.56;
    this.fingerAnim = { index: 0, middle: 1, ring: 1, pinky: 1 };
    this.waveTime = 0;

    // Multi-touch state for canvas dragging vs quick-tap shooting
    this._touchId = null;
    this._touchStartX = 0;
    this._touchStartY = 0;
    this._touchStartTime = 0;
    this._touchMovedDist = 0;

    this._euler = new THREE.Euler();
    this._quat = new THREE.Quaternion();
    this._pos = new THREE.Vector3(0.24, -0.20, -0.58);

    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerCancel = this._onPointerCancel.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onWheel = this._onWheel.bind(this);
  }

  setPortrait(isPortrait) {
    this.isPortrait = Boolean(isPortrait);
  }

  enable() {
    if (this.active) return;
    this.active = true;
    this.isBlaster = true;
    this.thumbPressed = false;
    this.externalThumbPressed = false;
    this._tapPulseTimer = 0;
    this._touchId = null;
    this.thumbLift = 0.86;
    this.triggerState = 'cocked';
    window.addEventListener('pointermove', this._onPointerMove);
    this.dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerCancel);
    this.dom.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
  }

  disable() {
    if (!this.active) return;
    this.active = false;
    this.thumbPressed = false;
    this.externalThumbPressed = false;
    this._tapPulseTimer = 0;
    this._touchId = null;
    window.removeEventListener('pointermove', this._onPointerMove);
    this.dom.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerCancel);
    this.dom.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('wheel', this._onWheel);
  }

  updateSettings(partial) {
    if (typeof partial.thumbFireThreshold === 'number') {
      this.fireThreshold = partial.thumbFireThreshold;
      this.resetThreshold = clamp(this.fireThreshold + 0.16, 0.44, 0.74);
    }
  }

  setThumbPressed(pressed) {
    this.externalThumbPressed = Boolean(pressed);
  }

  _updateAimFromClient(clientX, clientY, snapImmediate = false) {
    const rect = this.dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.targetAim.x = clamp(nx, -0.95, 0.95);
    this.targetAim.y = clamp(ny, -0.85, 0.88);
    if (snapImmediate) {
      this.aimNdc.x = this.targetAim.x;
      this.aimNdc.y = this.targetAim.y;
    }
  }

  _onPointerMove(e) {
    if (e.pointerType === 'touch') {
      if (this._touchId !== e.pointerId) return;
      const dist = Math.hypot(e.clientX - this._touchStartX, e.clientY - this._touchStartY);
      this._touchMovedDist = Math.max(this._touchMovedDist, dist);
      this._updateAimFromClient(e.clientX, e.clientY, false);
      return;
    }
    this._updateAimFromClient(e.clientX, e.clientY, false);
  }

  _onPointerDown(e) {
    if (e.pointerType === 'touch') {
      if (this._touchId === null) {
        this._touchId = e.pointerId;
        this._touchStartX = e.clientX;
        this._touchStartY = e.clientY;
        this._touchStartTime = performance.now();
        this._touchMovedDist = 0;
        this._updateAimFromClient(e.clientX, e.clientY, false);
      }
      return;
    }

    if (e.button === 2) {
      this.toggleBlaster();
      return;
    }
    if (e.button === 0) {
      this._updateAimFromClient(e.clientX, e.clientY, false);
      this.thumbPressed = true;
    }
  }

  _onPointerUp(e) {
    if (e.pointerType === 'touch') {
      if (this._touchId === e.pointerId) {
        const dtMs = performance.now() - this._touchStartTime;
        // Quick tap directly on gallery -> snap aim to tap point & pulse thumb hammer!
        if (this._touchMovedDist < 18 && dtMs < 280 && this.isBlaster) {
          this._updateAimFromClient(e.clientX, e.clientY, true);
          this._tapPulseTimer = 0.14;
        }
        this._touchId = null;
      }
      return;
    }

    if (e.button === 0) {
      this.thumbPressed = false;
    }
  }

  _onPointerCancel(e) {
    if (this._touchId === e.pointerId) {
      this._touchId = null;
    }
  }

  _onContextMenu(e) {
    e.preventDefault();
  }

  _onKeyDown(e) {
    if (e.repeat) return;
    if (e.code === 'KeyF') {
      this.toggleBlaster();
    } else if (e.code === 'Space') {
      e.preventDefault();
      this.thumbPressed = true;
    }
  }

  _onKeyUp(e) {
    if (e.code === 'Space') {
      this.thumbPressed = false;
    }
  }

  _onWheel(e) {
    this.wristRoll = clamp(this.wristRoll + Math.sign(e.deltaY) * 0.14, -0.85, 0.85);
  }

  toggleBlaster() {
    this.isBlaster = !this.isBlaster;
    if (!this.isBlaster) {
      this.triggerState = 'cocked';
    }
    return this.isBlaster;
  }

  update(nowSec, dt) {
    const safeDt = clamp(dt, 0.001, 0.08);
    const lerp = 1 - Math.exp(-18 * safeDt);
    this.aimNdc.x += (this.targetAim.x - this.aimNdc.x) * lerp;
    this.aimNdc.y += (this.targetAim.y - this.aimNdc.y) * lerp;
    this.waveTime = nowSec;

    if (this._tapPulseTimer > 0) {
      this._tapPulseTimer = Math.max(0, this._tapPulseTimer - safeDt);
    }

    const isHammerDown = this.thumbPressed || this.externalThumbPressed || this._tapPulseTimer > 0;
    const targetThumb = isHammerDown ? 0.16 : 0.86;
    this.thumbLift += (targetThumb - this.thumbLift) * (1 - Math.exp(-32 * safeDt));

    let firedThisFrame = false;
    let resetThisFrame = false;

    if (this.isBlaster) {
      if (this.triggerState === 'cocked' && this.thumbLift < this.fireThreshold) {
        this.triggerState = 'fired';
        firedThisFrame = true;
      } else if (this.triggerState === 'fired' && this.thumbLift > this.resetThreshold) {
        this.triggerState = 'cocked';
        resetThisFrame = true;
      }
    }

    // Animate fingers cleanly between Open Hand and Finger Gun
    const targetIndex = 0.05;
    const targetMiddle = this.isBlaster ? 1.0 : 0.08 + Math.sin(nowSec * 2.1) * 0.05;
    const targetRing = this.isBlaster ? 1.0 : 0.12 + Math.sin(nowSec * 2.1 + 0.6) * 0.05;
    const targetPinky = this.isBlaster ? 1.0 : 0.16 + Math.sin(nowSec * 2.1 + 1.2) * 0.05;

    const fLerp = 1 - Math.exp(-14 * safeDt);
    this.fingerAnim.index += (targetIndex - this.fingerAnim.index) * fLerp;
    this.fingerAnim.middle += (targetMiddle - this.fingerAnim.middle) * fLerp;
    this.fingerAnim.ring += (targetRing - this.fingerAnim.ring) * fLerp;
    this.fingerAnim.pinky += (targetPinky - this.fingerAnim.pinky) * fLerp;

    const makeFinger = (curlFactor, splay = 0) => ({
      mcpCurl: curlFactor * 1.15,
      mcpSplay: splay,
      pipCurl: curlFactor * 1.48,
      dipCurl: curlFactor * 1.05,
      totalCurl: curlFactor * 2.2,
      tipExt: 1.85 - curlFactor * 0.85,
    });

    const gunRoll = this.isBlaster ? -Math.PI * 0.48 : -Math.PI * 0.22;
    this._euler.set(
      this.aimNdc.y * 0.42,
      -this.aimNdc.x * 0.52,
      gunRoll + this.wristRoll,
      'YXZ'
    );
    this._quat.setFromEuler(this._euler);

    if (this.isPortrait) {
      this._pos.set(
        0.10 + this.aimNdc.x * 0.14,
        -0.27 + this.aimNdc.y * 0.12,
        -0.68
      );
    } else {
      this._pos.set(
        0.24 + this.aimNdc.x * 0.24,
        -0.21 + this.aimNdc.y * 0.15,
        -0.58
      );
    }

    const liftAngle = (this.thumbLift - 0.16) / 0.70;
    const thumbDir = new THREE.Vector3(
      -0.78 + (1 - liftAngle) * 0.22,
      0.16 - (1 - liftAngle) * 0.28,
      -0.46 - (1 - liftAngle) * 0.25
    ).normalize();

    return {
      detected: true,
      source: 'mouse',
      handedness: 'right',
      wristPosition: this._pos.clone(),
      wristQuaternion: this._quat.clone(),
      fingers: {
        index: makeFinger(this.fingerAnim.index, -0.04),
        middle: makeFinger(this.fingerAnim.middle, 0.02),
        ring: makeFinger(this.fingerAnim.ring, 0.06),
        pinky: makeFinger(this.fingerAnim.pinky, 0.12),
      },
      thumbPose: { dir: thumbDir, ipCurl: 0.14 + (1 - liftAngle) * 0.42 },
      isBlaster: this.isBlaster,
      blasterConfidence: this.isBlaster ? 1 : 0,
      aimNdc: { x: this.aimNdc.x, y: this.aimNdc.y },
      thumbLift: this.thumbLift,
      fireThreshold: this.fireThreshold,
      resetThreshold: this.resetThreshold,
      triggerState: this.triggerState,
      firedThisFrame,
      resetThisFrame,
      rawLandmarks: null,
    };
  }
}

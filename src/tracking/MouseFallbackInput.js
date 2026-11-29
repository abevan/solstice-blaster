import * as THREE from 'three';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Full-featured Mouse + Keyboard fallback controller that outputs the exact same
 * HandTelemetry interface as GestureRecognizer.
 *
 * Controls:
 * - Move mouse: Aim & tilt 3D wrist smoothly
 * - Right-Click or F: Toggle between Open Hand Mirror and Finger-Gun Blaster
 * - Press & Hold Left-Click or Space: Lower thumb hammer (fires ONCE)
 * - Release Left-Click or Space: Lift thumb hammer back up to reset
 * - Mouse Wheel: Roll wrist angle
 */
export class MouseFallbackInput {
  constructor(domElement) {
    this.dom = domElement;
    this.active = false;
    this.aimNdc = { x: 0, y: 0.05 };
    this.targetAim = { x: 0, y: 0.05 };
    this.wristRoll = 0;
    this.isBlaster = true; // Start in finger-gun so demo mode is immediately intuitive; press F / Right-Click to inspect open hand
    this.thumbPressed = false;
    this.thumbLift = 0.85;
    this.triggerState = 'cocked';
    this.fireThreshold = 0.40;
    this.resetThreshold = 0.56;
    this.fingerAnim = { index: 0, middle: 1, ring: 1, pinky: 1 };
    this.waveTime = 0;

    this._euler = new THREE.Euler();
    this._quat = new THREE.Quaternion();
    this._baseQuat = new THREE.Quaternion();
    this._pos = new THREE.Vector3(0.26, -0.20, -0.58);

    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onWheel = this._onWheel.bind(this);
  }

  enable() {
    if (this.active) return;
    this.active = true;
    this.isBlaster = true;
    this.thumbPressed = false;
    this.thumbLift = 0.86;
    this.triggerState = 'cocked';
    window.addEventListener('pointermove', this._onPointerMove);
    this.dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
    this.dom.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
  }

  disable() {
    if (!this.active) return;
    this.active = false;
    this.thumbPressed = false;
    window.removeEventListener('pointermove', this._onPointerMove);
    this.dom.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointerup', this._onPointerUp);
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

  _onPointerMove(e) {
    const rect = this.dom.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.targetAim.x = clamp(nx, -0.95, 0.95);
    this.targetAim.y = clamp(ny, -0.85, 0.88);
  }

  _onPointerDown(e) {
    if (e.button === 2) {
      this.toggleBlaster();
      return;
    }
    if (e.button === 0) {
      this.thumbPressed = true;
    }
  }

  _onPointerUp(e) {
    if (e.button === 0) {
      this.thumbPressed = false;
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
  }

  update(nowSec, dt) {
    const lerp = 1 - Math.exp(-16 * clamp(dt, 0.001, 0.08));
    this.aimNdc.x += (this.targetAim.x - this.aimNdc.x) * lerp;
    this.aimNdc.y += (this.targetAim.y - this.aimNdc.y) * lerp;
    this.waveTime = nowSec;

    // Smoothly lower/lift thumb hammer based on press/release
    const targetThumb = this.thumbPressed ? 0.18 : 0.86;
    this.thumbLift += (targetThumb - this.thumbLift) * (1 - Math.exp(-26 * clamp(dt, 0.001, 0.08)));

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

    const fLerp = 1 - Math.exp(-14 * clamp(dt, 0.001, 0.08));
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

    // Base right-hand pistol orientation: palm facing left (-X), dorsal facing right (+X), fingers along -Z
    // That corresponds to a -90° roll around Z from palm-down, blended smoothly toward slight tilt in open hand
    const gunRoll = this.isBlaster ? -Math.PI * 0.48 : -Math.PI * 0.22;
    this._euler.set(
      this.aimNdc.y * 0.42,
      -this.aimNdc.x * 0.52,
      gunRoll + this.wristRoll,
      'YXZ'
    );
    this._quat.setFromEuler(this._euler);

    this._pos.set(
      0.24 + this.aimNdc.x * 0.24,
      -0.21 + this.aimNdc.y * 0.15,
      -0.58
    );

    // Thumb direction in local hand space: moves down toward palm/index when thumbLift drops
    const liftAngle = (this.thumbLift - 0.18) / 0.68; // 0..1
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

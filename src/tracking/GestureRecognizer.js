import * as THREE from 'three';
import { OneEuroFilter, OneEuroFilter3 } from './OneEuroFilter.js';

/**
 * MediaPipe 21-landmark indices:
 * 0: wrist
 * 1-4: thumb (CMC, MCP, IP, TIP)
 * 5-8: index (MCP, PIP, DIP, TIP)
 * 9-12: middle
 * 13-16: ring
 * 17-20: pinky
 */
const FINGER_INDICES = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function remap(v, inMin, inMax) {
  return clamp((v - inMin) / (inMax - inMin), 0, 1);
}

/**
 * Converts MediaPipe 21-landmark hand data into:
 * - True 3D first-person palm orientation (orthonormal basis, zero gimbal lock)
 * - Per-finger joint angles (MCP curl & splay, PIP curl, DIP curl, 3D thumb pose)
 * - Finger-gun gesture detection with hysteresis (supports 1-finger and 2-finger guns)
 * - Smooth hybrid aim NDC (hand position + wrist/index pointing angle)
 * - Strict single-action thumb-hammer trigger FSM (lower thumb to fire once, lift to reset)
 */
export class GestureRecognizer {
  constructor() {
    this.settings = {
      aimSensitivity: 1.15,
      thumbFireThreshold: 0.40,
      smoothing: 1.3,
    };

    // Adaptive filters
    this.posFilter = new OneEuroFilter3(2.2, 0.08, 1.0);
    this.aimXFilter = new OneEuroFilter(1.3, 0.06, 1.0);
    this.aimYFilter = new OneEuroFilter(1.3, 0.06, 1.0);
    this.thumbFilter = new OneEuroFilter(4.5, 0.14, 1.0);

    // Persistent smoothed state
    this.smoothedQuat = new THREE.Quaternion();
    this.hasQuat = false;
    this.smoothedHandPos = new THREE.Vector3(0.32, -0.22, -0.62);

    // Blaster gesture hysteresis state
    this.isBlaster = false;
    this.blasterConfidence = 0;
    this.blasterHoldTimer = 0;

    // Single-action thumb hammer FSM: 'cocked' | 'fired'
    this.triggerState = 'cocked';
    this.lastFireTime = -10;
    this.lastSeenTime = -10;
    this.handedness = 'right';

    // Reusable scratch objects (avoid GC in RAF loop)
    this._pts = Array.from({ length: 21 }, () => new THREE.Vector3());
    this._localPts = Array.from({ length: 21 }, () => new THREE.Vector3());
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._basisX = new THREE.Vector3();
    this._basisY = new THREE.Vector3();
    this._basisZ = new THREE.Vector3();
    this._mat4 = new THREE.Matrix4();
    this._rawQuat = new THREE.Quaternion();
    this._invQuat = new THREE.Quaternion();
    this._rawPos = new THREE.Vector3();
    this._radialUp = new THREE.Vector3();
    this._palmForward = new THREE.Vector3();
    this._thumbVec = new THREE.Vector3();
  }

  updateSettings(partial) {
    Object.assign(this.settings, partial);
    // Lower minCutoff = smoother when still; map slider [0.5..2.5] nicely
    const cutoff = clamp(2.8 - this.settings.smoothing, 0.45, 2.3);
    const beta = clamp(0.09 - (this.settings.smoothing - 0.5) * 0.025, 0.025, 0.09);
    this.aimXFilter.setParams(cutoff, beta);
    this.aimYFilter.setParams(cutoff, beta);
  }

  reset() {
    this.posFilter.reset();
    this.aimXFilter.reset();
    this.aimYFilter.reset();
    this.thumbFilter.reset();
    this.hasQuat = false;
    this.isBlaster = false;
    this.blasterConfidence = 0;
    this.blasterHoldTimer = 0;
    this.triggerState = 'cocked';
  }

  getResetThreshold() {
    return clamp(this.settings.thumbFireThreshold + 0.16, 0.44, 0.74);
  }

  _selectHandIndex(result) {
    const count = Math.min(result.landmarks.length, result.worldLandmarks.length);
    if (count <= 1) return 0;

    // Pick the most prominent hand (largest normalized span, slight preference for center of frame)
    let bestIdx = 0;
    let bestScore = -1;
    for (let h = 0; h < count; h++) {
      const lm = result.landmarks[h];
      if (!lm || lm.length < 21) continue;
      let minX = 1, maxX = 0, minY = 1, maxY = 0;
      for (let i = 0; i < 21; i++) {
        if (lm[i].x < minX) minX = lm[i].x;
        if (lm[i].x > maxX) maxX = lm[i].x;
        if (lm[i].y < minY) minY = lm[i].y;
        if (lm[i].y > maxY) maxY = lm[i].y;
      }
      const area = (maxX - minX) * (maxY - minY);
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const centerBonus = 1 - Math.hypot(cx - 0.5, cy - 0.5) * 0.6;
      const score = area * Math.max(0.4, centerBonus);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = h;
      }
    }
    return bestIdx;
  }

  /**
   * Process a MediaPipe HandLandmarkerResult for the current frame.
   * Returns a normalized HandTelemetry object consumed by HandBlasterRig, HUD, and main loop.
   */
  process(result, nowSec, dt, options = {}) {
    const mirrored = options.mirrored !== false;
    const isPortrait = Boolean(options.isPortrait);

    const hasHand =
      result &&
      result.landmarks &&
      result.landmarks.length > 0 &&
      result.worldLandmarks &&
      result.worldLandmarks.length > 0;

    if (!hasHand) {
      const lostDuration = nowSec - this.lastSeenTime;
      if (lostDuration > 0.6) {
        this.isBlaster = false;
        this.blasterConfidence = Math.max(0, this.blasterConfidence - dt * 3);
      }
      return {
        detected: false,
        source: 'webcam',
        handedness: this.handedness,
        wristPosition: this.smoothedHandPos.clone(),
        wristQuaternion: this.smoothedQuat.clone(),
        fingers: this._defaultFingers(),
        thumbPose: { dir: new THREE.Vector3(-0.45, 0.65, -0.55).normalize(), ipCurl: 0.15 },
        isBlaster: false,
        blasterConfidence: this.blasterConfidence,
        aimNdc: { x: 0, y: 0 },
        thumbLift: 0.75,
        fireThreshold: this.settings.thumbFireThreshold,
        resetThreshold: this.getResetThreshold(),
        triggerState: this.triggerState,
        firedThisFrame: false,
        resetThisFrame: false,
        rawLandmarks: null,
      };
    }

    this.lastSeenTime = nowSec;
    const handIdx = this._selectHandIndex(result);
    const normLm = result.landmarks[handIdx];
    const worldLm = result.worldLandmarks[handIdx];

    // On an unmirrored selfie camera, MediaPipe views the person face-on so physical Right appears "Left".
    // On a rear camera looking outward, MediaPipe's handedness already matches the user's first-person hand.
    const handedEntry =
      (result.handedness && result.handedness[handIdx] && result.handedness[handIdx][0]) ||
      (result.handednesses && result.handednesses[handIdx] && result.handednesses[handIdx][0]);
    if (handedEntry && handedEntry.categoryName) {
      this.handedness = mirrored
        ? handedEntry.categoryName === 'Left'
          ? 'right'
          : 'left'
        : handedEntry.categoryName === 'Right'
          ? 'right'
          : 'left';
    }
    const isRight = this.handedness === 'right';

    // 1. Transform 3D world landmarks into First-Person Three.js Space (proper rotation, det = +1):
    //    Front selfie (mirrored):  (-wx, -wy, +wz)
    //    Rear camera (unmirrored): (+wx, -wy, -wz)
    if (mirrored) {
      for (let i = 0; i < 21; i++) {
        this._pts[i].set(-worldLm[i].x, -worldLm[i].y, worldLm[i].z);
      }
    } else {
      for (let i = 0; i < 21; i++) {
        this._pts[i].set(worldLm[i].x, -worldLm[i].y, -worldLm[i].z);
      }
    }

    const wrist = this._pts[0];
    const indexMcp = this._pts[5];
    const middleMcp = this._pts[9];
    const pinkyMcp = this._pts[17];

    // Scale metric (wrist to middle MCP, typically ~0.085m)
    const handScale = Math.max(0.03, wrist.distanceTo(middleMcp));

    // 2. Build orthonormal palm basis (Zero Gimbal Lock!)
    //    Local rig convention:
    //    -Z = forward from wrist toward fingers
    //    +Y = dorsal (back of hand)
    //    +X = index->pinky (right hand) or pinky->index (left hand) so X × Y = +Z
    this._palmForward
      .copy(indexMcp)
      .add(middleMcp)
      .add(pinkyMcp)
      .multiplyScalar(1 / 3)
      .sub(wrist)
      .normalize();

    this._basisZ.copy(this._palmForward).negate(); // +Z points back toward wrist

    if (isRight) {
      this._basisX.subVectors(pinkyMcp, indexMcp).normalize();
    } else {
      this._basisX.subVectors(indexMcp, pinkyMcp).normalize();
    }

    // Dorsal normal +Y = basisZ × basisX
    this._basisY.crossVectors(this._basisZ, this._basisX).normalize();
    // Re-orthogonalize basisX = basisY × basisZ
    this._basisX.crossVectors(this._basisY, this._basisZ).normalize();

    this._mat4.makeBasis(this._basisX, this._basisY, this._basisZ);
    this._rawQuat.setFromRotationMatrix(this._mat4);

    if (!this.hasQuat) {
      this.smoothedQuat.copy(this._rawQuat);
      this.hasQuat = true;
    } else {
      const slerpAlpha = 1 - Math.exp(-16 * clamp(dt, 0.001, 0.08));
      this.smoothedQuat.slerp(this._rawQuat, slerpAlpha);
    }

    // 3. Transform landmarks into hand's local frame for exact joint angles
    this._invQuat.copy(this._rawQuat).invert();
    for (let i = 0; i < 21; i++) {
      this._localPts[i].subVectors(this._pts[i], wrist).applyQuaternion(this._invQuat);
    }

    // 4. Compute per-finger joint curls & splays
    const fingers = {};
    for (const [name, ids] of Object.entries(FINGER_INDICES)) {
      const p0 = this._localPts[ids[0]];
      const p1 = this._localPts[ids[1]];
      const p2 = this._localPts[ids[2]];
      const p3 = this._localPts[ids[3]];

      this._v1.subVectors(p1, p0).normalize();
      this._v2.subVectors(p2, p1).normalize();
      this._v3.subVectors(p3, p2).normalize();

      // Fingers extend along -Z and curl toward palm (-Y)
      const fwdLen = Math.max(0.01, Math.hypot(this._v1.x, -this._v1.z));
      const mcpCurl = clamp(Math.atan2(-this._v1.y, fwdLen), -0.35, 1.55);
      const rawSplay = Math.atan2(-this._v1.x, Math.max(0.15, -this._v1.z));
      const mcpSplay = clamp(rawSplay, -0.38, 0.38);

      // PIP & DIP curls (bend angle between successive phalanges)
      const pipDot = clamp(this._v1.dot(this._v2), -1, 1);
      const pipCurl = clamp(Math.acos(pipDot), 0, 1.9);

      const dipDot = clamp(this._v2.dot(this._v3), -1, 1);
      const dipCurl = clamp(Math.acos(dipDot), 0, 1.45);

      // Tip distance to wrist normalized by handScale (robust secondary curl signal)
      const tipExt = p3.length() / handScale;

      fingers[name] = {
        mcpCurl,
        mcpSplay,
        pipCurl,
        dipCurl,
        totalCurl: mcpCurl * 0.45 + pipCurl * 0.85 + dipCurl * 0.55,
        tipExt,
      };
    }

    // 5. Thumb 3D pose in local hand space
    const thumbMcpL = this._localPts[2];
    const thumbIpL = this._localPts[3];
    const thumbTipL = this._localPts[4];
    const thumbDir = new THREE.Vector3().subVectors(thumbIpL, thumbMcpL).normalize();
    const thumbDistalDir = new THREE.Vector3().subVectors(thumbTipL, thumbIpL).normalize();
    const thumbIpCurl = clamp(Math.acos(clamp(thumbDir.dot(thumbDistalDir), -1, 1)), 0, 1.35);

    // 6. Finger-gun gesture recognition (supports 1-finger AND 2-finger guns,
    //    tuned to stay reliable even when foreshortened pointing straight at a phone camera)
    const indexExtended =
      fingers.index.pipCurl < 0.86 && fingers.index.dipCurl < 0.86 && fingers.index.tipExt > 1.30;
    const ringCurled = fingers.ring.pipCurl > 0.72 || fingers.ring.tipExt < 1.40;
    const pinkyCurled = fingers.pinky.pipCurl > 0.68 || fingers.pinky.tipExt < 1.35;

    // Also allow middle finger either curled (1-finger pistol) OR aligned with index (2-finger pistol)
    const middleCurled = fingers.middle.pipCurl > 0.74 || fingers.middle.tipExt < 1.44;
    const middlePairedWithIndex =
      fingers.middle.pipCurl < 0.85 &&
      Math.abs(fingers.index.mcpSplay - fingers.middle.mcpSplay) < 0.42;

    const rawGunMatch = indexExtended && ringCurled && pinkyCurled && (middleCurled || middlePairedWithIndex);

    // Smooth confidence + hysteresis timing to prevent flickering
    const targetConf = rawGunMatch ? 1 : 0;
    this.blasterConfidence += (targetConf - this.blasterConfidence) * (1 - Math.exp(-14 * clamp(dt, 0.001, 0.08)));

    if (!this.isBlaster && this.blasterConfidence > 0.62) {
      this.isBlaster = true;
      // Start cocked if thumb is reasonably up, otherwise wait for a clean lift
      this.triggerState = 'cocked';
    } else if (this.isBlaster && this.blasterConfidence < 0.28) {
      this.isBlaster = false;
      this.triggerState = 'cocked';
    }

    // 7. Scale-invariant & roll-invariant Thumb Hammer Elevation metric (0 = lowered/fired, 1 = raised/cocked)
    //    Radial-up axis U points from pinky_mcp -> index_mcp, orthogonalized against palm forward.
    this._radialUp.subVectors(indexMcp, pinkyMcp);
    this._radialUp.addScaledVector(this._palmForward, -this._radialUp.dot(this._palmForward));
    if (this._radialUp.lengthSq() > 1e-6) {
      this._radialUp.normalize();
    } else {
      this._radialUp.set(0, 1, 0);
    }

    const thumbTipW = this._pts[4];
    const indexPipW = this._pts[6];

    // Metric A: normalized 3D distance from thumb tip to index PIP
    const distTipToIndexPip = thumbTipW.distanceTo(indexPipW) / handScale;
    const scoreDistPip = remap(distTipToIndexPip, 0.36, 1.05);

    // Metric B: normalized 3D distance from thumb tip to index MCP
    const distTipToIndexMcp = thumbTipW.distanceTo(indexMcp) / handScale;
    const scoreDistMcp = remap(distTipToIndexMcp, 0.38, 0.96);

    // Metric C: projection of (thumbTip - indexMcp) onto radial-up axis U
    this._thumbVec.subVectors(thumbTipW, indexMcp).multiplyScalar(1 / handScale);
    const projUp = this._thumbVec.dot(this._radialUp);
    const scoreProj = remap(projUp, 0.08, 0.72);

    const rawThumbLift = clamp(scoreDistPip * 0.45 + scoreProj * 0.40 + scoreDistMcp * 0.15, 0, 1);
    const thumbLift = clamp(this.thumbFilter.filter(rawThumbLift, nowSec), 0, 1);

    // 8. Strict Single-Action Thumb Hammer State Machine (Fire ONCE on drop, Lift to Reset)
    const fireThreshold = this.settings.thumbFireThreshold;
    const resetThreshold = this.getResetThreshold();
    let firedThisFrame = false;
    let resetThisFrame = false;

    if (this.isBlaster) {
      if (this.triggerState === 'cocked') {
        if (thumbLift < fireThreshold && nowSec - this.lastFireTime > 0.08) {
          this.triggerState = 'fired';
          this.lastFireTime = nowSec;
          firedThisFrame = true;
        }
      } else if (this.triggerState === 'fired') {
        if (thumbLift > resetThreshold) {
          this.triggerState = 'cocked';
          resetThisFrame = true;
        }
      }
    }

    // 9. First-Person Wrist Viewport Position (mirror X for front camera; keep unmirrored for rear camera)
    const screenWristX = mirrored ? 1 - normLm[0].x : normLm[0].x;
    const screenWristY = 1 - normLm[0].y;
    // Map normalized screen position into comfortable 1st-person foreground box (tighter on portrait phones)
    const xSpan = isPortrait ? 0.42 : 0.78;
    const ySpan = isPortrait ? 0.44 : 0.54;
    const sideBias = isRight ? (isPortrait ? 0.06 : 0.12) : isPortrait ? -0.06 : -0.12;
    const baseZ = isPortrait ? -0.68 : -0.58;
    const baseY = isPortrait ? -0.22 : -0.14;
    this._rawPos.set(
      (screenWristX - 0.5) * xSpan + sideBias,
      (screenWristY - 0.52) * ySpan + baseY,
      baseZ + clamp(normLm[0].z * 0.5, -0.08, 0.08)
    );
    this.posFilter.filter(this._rawPos, nowSec, this.smoothedHandPos);

    // 10. Hybrid Aim Solver (Normalized index knuckle screen position + wrist/index pointing angle)
    const screenKnuckleX = mirrored ? 1 - normLm[5].x : normLm[5].x;
    const screenKnuckleY = 1 - normLm[5].y;
    const indexTipW = this._pts[8];
    const pointDir = this._v1.subVectors(indexTipW, indexMcp).normalize();

    // Base screen position mapped to [-1, 1] + natural directional tilt contribution
    const posNdcX = (screenKnuckleX - 0.5) * 2.15;
    const posNdcY = (screenKnuckleY - 0.48) * 1.95;
    const angleNdcX = pointDir.x * 0.72;
    const angleNdcY = pointDir.y * 0.68;

    const sens = this.settings.aimSensitivity;
    const rawAimX = clamp((posNdcX * 0.74 + angleNdcX * 0.58) * sens, -0.96, 0.96);
    const rawAimY = clamp((posNdcY * 0.74 + angleNdcY * 0.58) * sens, -0.88, 0.90);

    const aimNdcX = this.aimXFilter.filter(rawAimX, nowSec);
    const aimNdcY = this.aimYFilter.filter(rawAimY, nowSec);

    return {
      detected: true,
      source: 'webcam',
      handedness: this.handedness,
      wristPosition: this.smoothedHandPos.clone(),
      wristQuaternion: this.smoothedQuat.clone(),
      fingers,
      thumbPose: { dir: thumbDir, ipCurl: thumbIpCurl },
      isBlaster: this.isBlaster,
      blasterConfidence: this.blasterConfidence,
      aimNdc: { x: aimNdcX, y: aimNdcY },
      thumbLift,
      fireThreshold,
      resetThreshold,
      triggerState: this.triggerState,
      firedThisFrame,
      resetThisFrame,
      rawLandmarks: normLm,
    };
  }

  _defaultFingers() {
    const idle = { mcpCurl: 0.12, mcpSplay: 0, pipCurl: 0.18, dipCurl: 0.12, totalCurl: 0.25, tipExt: 1.7 };
    return { index: { ...idle }, middle: { ...idle }, ring: { ...idle }, pinky: { ...idle } };
  }
}

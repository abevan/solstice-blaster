import * as THREE from 'three';
import { createGameTextures } from './game/Textures.js';
import { WorldBuilder } from './game/WorldBuilder.js';
import { HandBlasterRig } from './game/HandBlasterRig.js';
import { TargetManager } from './game/TargetManager.js';
import { EffectsSystem } from './game/EffectsSystem.js';
import { SoundEngine } from './game/SoundEngine.js';
import { HandTracker } from './tracking/HandTracker.js';
import { GestureRecognizer } from './tracking/GestureRecognizer.js';
import { MouseFallbackInput } from './tracking/MouseFallbackInput.js';
import { WebcamOverlay } from './ui/WebcamOverlay.js';
import { HUDController } from './ui/HUDController.js';

/**
 * SOLSTICE — First-Person Hand-Tracked 3D Blaster Gallery
 * Main application coordinator linking Three.js rendering, MediaPipe 21-landmark tracking,
 * articulated hand-to-blaster rig, single-action thumb-hammer shooting, and game loop.
 */
class SolsticeGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.videoEl = document.getElementById('webcam-video');

    // Game state: 'title' | 'playing' | 'summary'
    this.phase = 'title';
    this.mode = 'trial'; // 'trial' | 'zen'
    this.inputSource = 'webcam'; // 'webcam' | 'mouse'
    this.prevIsBlaster = false;
    this.lastSecondTick = 60;

    this.stats = {
      score: 0,
      streak: 0,
      bestStreak: 0,
      shots: 0,
      hits: 0,
      bullseyes: 0,
      timeRemaining: 60,
    };

    // Subtle camera punch on shot fire
    this.camRecoil = 0;

    // 1. Setup Three.js Renderer, Scene & First-Person Camera
    this.isTouchDevice = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
    this.isPortrait = window.innerWidth < window.innerHeight;
    this.isMobileViewport = Math.min(window.innerWidth, window.innerHeight) <= 720 || this.isTouchDevice;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.05, 220);
    this.camera.position.set(0, 2.35, 0.25);
    this.camera.lookAt(0, 2.45, -20);
    this.scene.add(this.camera);

    // 2. Procedural Textures, Sunlit World, Articulated Hand Rig, Targets, VFX, Audio
    this.textures = createGameTextures();
    this.world = new WorldBuilder(this.scene, this.textures);
    this.handRig = new HandBlasterRig(this.camera, this.scene, this.textures);
    this.targets = new TargetManager(this.scene, this.textures);
    this.effects = new EffectsSystem(this.scene);
    this.sound = new SoundEngine();

    // 3. Hand Tracking & Mouse / Touch Fallback Input
    this.handTracker = new HandTracker(this.videoEl);
    this.gesture = new GestureRecognizer();
    this.mouseInput = new MouseFallbackInput(this.canvas);
    this.webcamOverlay = new WebcamOverlay();

    // Apply initial viewport-aware FOV, DPR, and portrait target framing
    this._onResize();

    // 4. HUD & Overlays
    this.hud = new HUDController({
      onStartWebcam: (mode) => this.startWithWebcam(mode),
      onStartMouse: (mode) => this.startWithMouse(mode),
      onToggleInputSource: () => this.toggleInputSource(),
      onFlipCamera: () => this.flipCamera(),
      onDelegateChange: (delegate) => this.setTrackingDelegate(delegate),
      onTouchMorph: () => {
        if (this.inputSource === 'mouse') {
          const isBlaster = this.mouseInput.toggleBlaster();
          this.hud.showBanner(isBlaster ? 'SOLAR BLASTER ARMED' : 'OPEN HAND MIRROR');
        }
      },
      onTouchFireChange: (pressed) => {
        if (this.inputSource === 'mouse') {
          this.mouseInput.setThumbPressed(pressed);
        }
      },
      onToggleMute: () => this.sound.toggleMute(),
      onSettingsChange: (partial) => {
        this.gesture.updateSettings(partial);
        this.mouseInput.updateSettings(partial);
      },
      onTogglePip: (visible) => this.webcamOverlay.setPipVisible(visible),
      onToggleLaser: (enabled) => this.handRig.setLaserEnabled(enabled),
      onRestart: (mode) => this.startRound(mode),
      onReturnToMenu: () => this.returnToTitle(),
    });
    this.hud.setDelegateLabel(this.handTracker.preferredDelegate);

    // Reusable raycaster & vectors
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._aimWorldPoint = new THREE.Vector3(0, 2.5, -20);
    this._muzzlePos = new THREE.Vector3();
    this._projVec = new THREE.Vector3();

    // Showcase scene behind title overlay
    this.targets.spawnShowcaseTargets();
    this.hud.showTitleScreen();

    // Resize, orientation & tab-resume handling
    window.addEventListener('resize', () => this._onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._onResize(), 120));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.inputSource === 'webcam') {
        this.handTracker.ensurePlaying();
      }
    });

    // Expose clean test/debug interface
    window.__SOLSTICE_DEBUG__ = {
      game: this,
      injectSyntheticLandmarks: (providerFn) => {
        this.handTracker.syntheticProvider = providerFn;
        this.inputSource = 'webcam';
        this.mouseInput.disable();
        this.webcamOverlay.setMode('webcam');
        this.hud.setInputSourceLabel('webcam');
      },
      clearSyntheticLandmarks: () => {
        this.handTracker.syntheticProvider = null;
      },
      getState: () => ({
        phase: this.phase,
        mode: this.mode,
        inputSource: this.inputSource,
        delegate: this.handTracker.delegate,
        facingMode: this.handTracker.facingMode,
        framesProcessed: this.handTracker.framesProcessed,
        morph: this.handRig.morph,
        isBlaster: this.prevIsBlaster,
        triggerState: this.inputSource === 'webcam' ? this.gesture.triggerState : this.mouseInput.triggerState,
        stats: { ...this.stats },
        targetCount: this.targets.targets.length,
        targets: this.targets.targets.map((t) => ({
          id: t.id,
          type: t.type,
          isHazard: t.isHazard,
          pos: { x: t.group.position.x, y: t.group.position.y, z: t.group.position.z },
        })),
      }),
    };

    // Start 60fps loop
    this._lastTime = performance.now();
    this._elapsed = 0;
    requestAnimationFrame((t) => this._tick(t));
  }

  _onResize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const aspect = w / h;
    this.isPortrait = aspect < 0.95;
    this.isMobileViewport = Math.min(w, h) <= 720 || this.isTouchDevice;

    // Widen vertical FOV on portrait phones so the sunlit courtyard & targets stay comfortably in view
    const fov = aspect < 1.1 ? Math.min(80, Math.max(56, 56 / Math.pow(aspect, 0.38))) : 56;
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobileViewport ? 1.5 : 2));
    this.renderer.setSize(w, h);

    // Keep target lanes framed neatly inside narrower portrait screens
    const widthScale = aspect < 1 ? Math.max(0.54, Math.min(1, aspect * 1.18)) : 1;
    this.targets?.setPlayfieldWidthScale(widthScale);
    this.mouseInput?.setPortrait(this.isPortrait);
  }

  async startWithWebcam(mode) {
    if (this._startingCamera) return;
    this._startingCamera = true;
    const attemptId = (this._cameraAttemptId = (this._cameraAttemptId || 0) + 1);
    const fromInGame = this.phase !== 'title';

    const reportStatus = (msg) => {
      if (this._cameraAttemptId !== attemptId) return;
      this.hud.setLoading(true, msg);
      if (fromInGame) {
        this.hud.showBanner(msg.toUpperCase());
      }
    };

    this.sound.ensureContext();
    this.hud.clearError();
    reportStatus('Requesting camera permission…');

    try {
      if (!this.handTracker.isStreaming && !this.handTracker.syntheticProvider) {
        await this.handTracker.startCamera(reportStatus);
      }
      if (this._cameraAttemptId !== attemptId) {
        this.handTracker.stopCamera();
        return;
      }

      if (!this.handTracker.isReady && !this.handTracker.syntheticProvider) {
        await this.handTracker.initModel(reportStatus);
      }
      if (this._cameraAttemptId !== attemptId) {
        return;
      }

      this.hud.setLoading(false);
      this.inputSource = 'webcam';
      this.mouseInput.disable();
      this.gesture.reset();
      this.webcamOverlay.setMirrored(this.handTracker.isMirrored);
      this.webcamOverlay.setMode('webcam');
      this.hud.setDelegateLabel(this.handTracker.delegate);
      this.hud.setInputSourceLabel('webcam');
      this.startRound(mode);
      // Kick playback again on next frame once #tracker-dock is opacity: 1 and unobscured
      this.handTracker.ensurePlaying();
      requestAnimationFrame(() => this.handTracker.ensurePlaying());
      this.hud.showBanner('SHOW HAND · FINGER GUN · DROP THUMB TO FIRE');
    } catch (err) {
      if (this._cameraAttemptId !== attemptId) return;
      console.error('Webcam / MediaPipe init failed:', err);
      this.hud.setLoading(false);
      const fallbackName = this.isTouchDevice ? 'Play with Touch Controls' : 'Play with Mouse Demo';
      const reason =
        err && err.name === 'NotAllowedError'
          ? `Camera permission was denied. Allow camera access in your browser settings, or tap "${fallbackName}".`
          : err && err.name === 'TimeoutError'
            ? `${err.message} Or tap "${fallbackName}".`
            : `Could not start camera hand tracking (${err?.message || 'camera unavailable'}). You can try "${fallbackName}" right away.`;
      this.hud.showError(reason);
      if (fromInGame) {
        this.hud.showBanner(err?.name === 'TimeoutError' ? 'CAMERA TIMED OUT · STAYING IN TOUCH MODE' : 'CAMERA UNAVAILABLE · USE TOUCH MODE');
      }
    } finally {
      this._startingCamera = false;
    }
  }

  async flipCamera() {
    if (this.inputSource !== 'webcam') return;
    try {
      this.hud.showBanner('SWITCHING CAMERA…');
      const facing = await this.handTracker.switchCamera();
      this.gesture.reset();
      this.webcamOverlay.setMirrored(this.handTracker.isMirrored);
      this.handTracker.ensurePlaying();
      this.hud.showBanner(facing === 'environment' ? 'REAR CAMERA ACTIVE' : 'FRONT CAMERA ACTIVE');
    } catch (err) {
      console.warn('Camera flip failed:', err);
      this.hud.showBanner('SINGLE CAMERA AVAILABLE');
    }
  }

  async setTrackingDelegate(delegate) {
    try {
      this.hud.showBanner(`SWITCHING TO ${delegate} ENGINE…`);
      await this.handTracker.setDelegate(delegate);
      this.hud.setDelegateLabel(this.handTracker.delegate);
      this.hud.showBanner(`HAND TRACKER · ${this.handTracker.delegate}`);
    } catch (err) {
      console.warn('Delegate switch failed:', err);
      this.hud.setDelegateLabel(this.handTracker.delegate);
      this.hud.showBanner(`USING ${this.handTracker.delegate} ENGINE`);
    }
  }

  startWithMouse(mode) {
    // Cancel any in-flight camera startup immediately so user is never stuck waiting
    this._cameraAttemptId = (this._cameraAttemptId || 0) + 1;
    this._startingCamera = false;
    this.hud.setLoading(false);
    this.sound.ensureContext();
    this.hud.clearError();
    this.inputSource = 'mouse';
    this.mouseInput.enable();
    this.webcamOverlay.setMode('mouse');
    this.hud.setInputSourceLabel('mouse');
    this.startRound(mode);
    this.hud.showBanner(
      this.isTouchDevice
        ? 'DRAG TO AIM · TAP TARGETS OR PRESS FIRE'
        : 'MOUSE AIM · RIGHT-CLICK/F MORPH · CLICK/SPACE THUMB'
    );
  }

  async toggleInputSource() {
    if (this.inputSource === 'mouse') {
      await this.startWithWebcam(this.mode);
    } else {
      this.mouseInput.enable();
      this.inputSource = 'mouse';
      this.webcamOverlay.setMode('mouse');
      this.hud.setInputSourceLabel('mouse');
      this.hud.showBanner(this.isTouchDevice ? 'SWITCHED TO TOUCH CONTROLS' : 'SWITCHED TO MOUSE DEMO MODE');
    }
  }

  startRound(mode) {
    this.mode = mode;
    this.phase = 'playing';
    this.stats = {
      score: 0,
      streak: 0,
      bestStreak: 0,
      shots: 0,
      hits: 0,
      bullseyes: 0,
      timeRemaining: 60,
    };
    this.lastSecondTick = 60;
    this.targets.startSession(mode);
    this.hud.showPlayingUI(mode);
    this.hud.updateStats(this.stats, this.mode);
  }

  returnToTitle() {
    this.phase = 'title';
    this.targets.spawnShowcaseTargets();
    this.mouseInput.disable();
    this.hud.showTitleScreen();
  }

  _buildTitleIdleTelemetry(elapsed) {
    // Gently animated showcase hand right behind the title card
    const wave = Math.sin(elapsed * 1.4);
    const showBlaster = Math.sin(elapsed * 0.55) > 0.15;
    const curl = showBlaster ? 1 : 0.12;
    const finger = (c, s = 0) => ({
      mcpCurl: c * 1.15,
      mcpSplay: s,
      pipCurl: c * 1.45,
      dipCurl: c * 1.0,
      totalCurl: c * 2.1,
      tipExt: 1.8 - c * 0.8,
    });
    const euler = new THREE.Euler(0.08 + Math.sin(elapsed * 0.9) * 0.08, wave * 0.22, -Math.PI * (showBlaster ? 0.46 : 0.25), 'YXZ');
    const quat = new THREE.Quaternion().setFromEuler(euler);
    const idlePos = this.isPortrait
      ? new THREE.Vector3(0.14 + wave * 0.03, -0.28 + Math.cos(elapsed * 1.2) * 0.02, -0.68)
      : new THREE.Vector3(0.32 + wave * 0.05, -0.22 + Math.cos(elapsed * 1.2) * 0.02, -0.58);
    return {
      detected: true,
      source: 'idle',
      handedness: 'right',
      wristPosition: idlePos,
      wristQuaternion: quat,
      fingers: {
        index: finger(0.05, -0.04),
        middle: finger(curl, 0.02),
        ring: finger(curl, 0.05),
        pinky: finger(curl, 0.1),
      },
      thumbPose: { dir: new THREE.Vector3(-0.78, 0.14, -0.46).normalize(), ipCurl: 0.16 },
      isBlaster: showBlaster,
      blasterConfidence: showBlaster ? 1 : 0,
      aimNdc: { x: wave * 0.25, y: 0.06 },
      thumbLift: 0.82,
      fireThreshold: 0.40,
      resetThreshold: 0.56,
      triggerState: 'cocked',
      firedThisFrame: false,
      resetThisFrame: false,
      rawLandmarks: null,
    };
  }

  _projectToScreen(worldPos) {
    this._projVec.copy(worldPos).project(this.camera);
    return {
      x: (this._projVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this._projVec.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  _handleFire(aimHit) {
    this.stats.shots += 1;
    this.handRig.triggerFireFX();
    this.hud.triggerReticleRecoil();
    this.sound.playBlasterFire();
    this.camRecoil = Math.min(1, this.camRecoil + 0.85);

    this.handRig.getMuzzleWorldPosition(this._muzzlePos);

    if (aimHit) {
      const target = aimHit.target;
      this.effects.spawnBolt(
        this._muzzlePos,
        aimHit.hitPoint,
        target.isHazard ? '#ff6f5c' : aimHit.isBullseye ? '#fff2a6' : '#ffd26b'
      );

      const { sweepCompleted } = this.targets.destroyTarget(target);
      this.effects.spawnImpactBurst(aimHit.hitPoint, target.color, aimHit.isBullseye);

      const screenPos = this._projectToScreen(aimHit.hitPoint);

      if (target.isHazard) {
        // Shot a Decoy Obsidian Idol
        this.stats.streak = 0;
        this.stats.score = Math.max(0, this.stats.score + target.points);
        this.sound.playDecoyHit();
        this.hud.spawnScorePopup(screenPos.x, screenPos.y, `${target.points} DECOY`, 'penalty');
      } else {
        this.stats.hits += 1;
        this.stats.streak += 1;
        this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);

        const mult = this.hud.getMultiplier(this.stats.streak);
        const basePts = aimHit.isBullseye ? target.bullseyePoints : target.points;
        const awarded = basePts * mult;
        this.stats.score += awarded;

        if (aimHit.isBullseye) {
          this.stats.bullseyes += 1;
        }

        if (target.type === 'prism') {
          this.sound.playPrismHit();
          if (this.mode === 'trial' && target.timeBonus > 0) {
            this.stats.timeRemaining = Math.min(60, this.stats.timeRemaining + target.timeBonus);
          }
          this.hud.spawnScorePopup(
            screenPos.x,
            screenPos.y,
            `+${awarded} · +${target.timeBonus}s`,
            'bonus'
          );
        } else {
          this.sound.playTargetHit(this.stats.streak, aimHit.isBullseye);
          const label = aimHit.isBullseye
            ? `+${awarded} BULLSEYE`
            : mult > 1
              ? `+${awarded} ×${mult}`
              : `+${awarded}`;
          this.hud.spawnScorePopup(screenPos.x, screenPos.y, label, aimHit.isBullseye ? 'bullseye' : 'normal');
        }

        if (sweepCompleted) {
          this.stats.score += 500;
          this.sound.playSweepBonus();
          this.hud.showBanner('SOLAR SWEEP CLEARED · +500');
        }
      }
    } else {
      // Missed shot — fire bolt into courtyard backdrop
      this.stats.streak = 0;
      this.effects.spawnBolt(this._muzzlePos, this._aimWorldPoint, '#ffcf73');
      this.effects.spawnMissPuff(this._aimWorldPoint);
    }

    this.hud.updateStats(this.stats, this.mode);
  }

  _tick(nowMs) {
    requestAnimationFrame((t) => this._tick(t));

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this._lastTime) / 1000));
    this._lastTime = nowMs;
    this._elapsed += dt;
    const nowSec = nowMs / 1000;

    // 1. Acquire Hand Telemetry from Webcam / Mouse / Touch / Idle Showcase
    let telemetry;
    if (this.phase === 'playing') {
      if (this.inputSource === 'webcam') {
        const result = this.handTracker.detect(nowMs);
        telemetry = this.gesture.process(result, nowSec, dt, {
          mirrored: this.handTracker.isMirrored,
          isPortrait: this.isPortrait,
        });
      } else {
        telemetry = this.mouseInput.update(nowSec, dt);
      }
    } else {
      telemetry = this._buildTitleIdleTelemetry(this._elapsed);
    }

    // 2. Morph Sound Effects (Hand <-> Blaster transitions)
    if (this.phase === 'playing') {
      if (telemetry.isBlaster && !this.prevIsBlaster) {
        this.sound.playMorphIn();
      } else if (!telemetry.isBlaster && this.prevIsBlaster) {
        this.sound.playMorphOut();
      }
      this.prevIsBlaster = telemetry.isBlaster;

      if (telemetry.resetThisFrame) {
        this.sound.playHammerCock();
      }
    } else {
      this.prevIsBlaster = telemetry.isBlaster;
    }

    // 3. Subtle camera recoil decay + slight parallax with aim
    this.camRecoil = Math.max(0, this.camRecoil - dt * 6.5);
    const camPitch = 0.005 + this.camRecoil * 0.022 + telemetry.aimNdc.y * 0.045;
    const camYaw = -telemetry.aimNdc.x * 0.055;
    this.camera.rotation.set(camPitch, camYaw, 0, 'YXZ');

    // 4. Cast 3D Aim Ray from Camera through Aim NDC
    this._ndc.set(telemetry.aimNdc.x, telemetry.aimNdc.y);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const ray = this._raycaster.ray;

    const assistDeg = this.isMobileViewport ? 3.0 : 2.4;
    const aimHit = this.phase === 'playing' ? this.targets.findAimTarget(ray.origin, ray.direction, assistDeg) : null;
    let aimStatus = 'idle';

    if (aimHit) {
      this._aimWorldPoint.copy(aimHit.hitPoint);
      aimStatus = aimHit.target.isHazard ? 'hazard' : 'locked';
    } else {
      // Intersect with courtyard distance plane (~26m out)
      this._aimWorldPoint.copy(ray.origin).addScaledVector(ray.direction, 28);
      if (this._aimWorldPoint.y < 0.25) this._aimWorldPoint.y = 0.25;
    }

    // 5. Handle Single-Action Thumb Hammer Fire!
    if (this.phase === 'playing' && telemetry.firedThisFrame && telemetry.isBlaster && this.handRig.morph > 0.35) {
      this._handleFire(aimHit);
    }

    // 6. Update World, Articulated Hand/Blaster Rig, Targets, VFX
    this.world.update(dt, this._elapsed);
    this.targets.update(dt, (msg) => this.hud.showBanner(msg));
    this.handRig.update(telemetry, this._aimWorldPoint, aimStatus, dt, this._elapsed);
    this.effects.update(dt);

    // 7. Update HUD, Reticle, Webcam Telemetry & Trial Countdown
    if (this.phase === 'playing') {
      const screenAim = this._projectToScreen(this._aimWorldPoint);
      this.hud.updateReticle(screenAim.x, screenAim.y, telemetry, aimStatus);
      this.hud.updateTouchControls(telemetry);
      this.webcamOverlay.update(telemetry, {
        delegate: this.handTracker.delegate,
        videoReady: this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0,
        framesProcessed: this.handTracker.framesProcessed,
      });

      if (this.mode === 'trial') {
        this.stats.timeRemaining -= dt;
        const ceilSec = Math.ceil(this.stats.timeRemaining);
        if (ceilSec < this.lastSecondTick && ceilSec > 0 && ceilSec <= 5) {
          this.sound.playTick(ceilSec <= 3);
        }
        this.lastSecondTick = ceilSec;
        this.hud.updateStats(this.stats, this.mode);

        if (this.stats.timeRemaining <= 0) {
          this.stats.timeRemaining = 0;
          this.phase = 'summary';
          this.targets.stopSession();
          this.sound.playRoundEnd();
          this.hud.updateStats(this.stats, this.mode);
          this.hud.showSummary(this.stats);
        }
      }
    }

    // 8. Render 3D Scene
    this.renderer.render(this.scene, this.camera);
  }
}

new SolsticeGame();

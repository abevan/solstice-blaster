/**
 * Controls HUD readouts, diegetic screen-space reticle, floating score popups,
 * settings popover, title screen, and end-of-round summary.
 */
const BEST_SCORE_KEY = 'solstice_trial_best_score_v1';

export class HUDController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.selectedMode = 'trial';
    this.bannerTimeout = null;

    // Elements
    this.hudTop = document.getElementById('hud-top');
    this.trackerDock = document.getElementById('tracker-dock');
    this.legendChip = document.getElementById('legend-chip');
    this.reticle = document.getElementById('reticle');
    this.popupLayer = document.getElementById('popup-layer');
    this.bannerToast = document.getElementById('banner-toast');

    this.hudScore = document.getElementById('hud-score');
    this.hudStreak = document.getElementById('hud-streak');
    this.hudAccuracy = document.getElementById('hud-accuracy');
    this.hudTimer = document.getElementById('hud-timer');
    this.hudTimerFill = document.getElementById('hud-timer-fill');
    this.hudModeLabel = document.getElementById('hud-mode-label');

    this.titleOverlay = document.getElementById('title-overlay');
    this.summaryOverlay = document.getElementById('summary-overlay');
    this.settingsPopover = document.getElementById('settings-popover');

    this.loaderStatus = document.getElementById('loader-status');
    this.loaderText = document.getElementById('loader-text');
    this.errorBanner = document.getElementById('error-banner');

    this.btnStartWebcam = document.getElementById('btn-start-webcam');
    this.btnStartMouse = document.getElementById('btn-start-mouse');
    this.btnInputMode = document.getElementById('btn-input-mode');
    this.inputModeLabel = document.getElementById('input-mode-label');
    this.btnSound = document.getElementById('btn-sound');
    this.btnSettings = document.getElementById('btn-settings');
    this.btnCloseSettings = document.getElementById('btn-close-settings');
    this.btnMenu = document.getElementById('btn-menu');

    this.modeButtons = Array.from(document.querySelectorAll('.mode-btn'));

    // Settings controls
    this.sliderAimSens = document.getElementById('slider-aim-sens');
    this.valAimSens = document.getElementById('val-aim-sens');
    this.sliderThumbThresh = document.getElementById('slider-thumb-thresh');
    this.valThumbThresh = document.getElementById('val-thumb-thresh');
    this.sliderSmooth = document.getElementById('slider-smooth');
    this.valSmooth = document.getElementById('val-smooth');
    this.chkShowPip = document.getElementById('chk-show-pip');
    this.chkLaserSight = document.getElementById('chk-laser-sight');

    // Summary elements
    this.summaryRank = document.getElementById('summary-rank');
    this.summaryScore = document.getElementById('summary-score');
    this.summaryBest = document.getElementById('summary-best');
    this.summaryAccuracy = document.getElementById('summary-accuracy');
    this.summaryBullseyes = document.getElementById('summary-bullseyes');
    this.summaryStreak = document.getElementById('summary-streak');
    this.summaryShots = document.getElementById('summary-shots');

    this._bindEvents();
  }

  _bindEvents() {
    this.modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectMode(btn.dataset.mode);
      });
    });

    this.btnStartWebcam.addEventListener('click', () => {
      this.cb.onStartWebcam(this.selectedMode);
    });

    this.btnStartMouse.addEventListener('click', () => {
      this.cb.onStartMouse(this.selectedMode);
    });

    this.btnInputMode.addEventListener('click', () => {
      this.cb.onToggleInputSource();
    });

    this.btnSound.addEventListener('click', () => {
      const muted = this.cb.onToggleMute();
      this.btnSound.classList.toggle('is-muted', muted);
    });

    this.btnSettings.addEventListener('click', () => {
      this.settingsPopover.classList.toggle('is-hidden');
    });

    this.btnCloseSettings.addEventListener('click', () => {
      this.settingsPopover.classList.add('is-hidden');
    });

    this.btnMenu.addEventListener('click', () => {
      this.settingsPopover.classList.add('is-hidden');
      this.cb.onReturnToMenu();
    });

    document.getElementById('btn-play-again').addEventListener('click', () => {
      this.cb.onRestart('trial');
    });

    document.getElementById('btn-switch-zen').addEventListener('click', () => {
      this.cb.onRestart('zen');
    });

    document.getElementById('btn-back-title').addEventListener('click', () => {
      this.cb.onReturnToMenu();
    });

    // Settings sliders
    this.sliderAimSens.addEventListener('input', () => {
      const v = parseFloat(this.sliderAimSens.value);
      this.valAimSens.textContent = `${v.toFixed(2)}×`;
      this.cb.onSettingsChange({ aimSensitivity: v });
    });

    this.sliderThumbThresh.addEventListener('input', () => {
      const v = parseFloat(this.sliderThumbThresh.value);
      this.valThumbThresh.textContent = v <= 0.34 ? 'Deep' : v >= 0.46 ? 'Light' : 'Normal';
      this.cb.onSettingsChange({ thumbFireThreshold: v });
    });

    this.sliderSmooth.addEventListener('input', () => {
      const v = parseFloat(this.sliderSmooth.value);
      this.valSmooth.textContent = v <= 0.9 ? 'Snappy' : v >= 1.9 ? 'Steady' : 'Balanced';
      this.cb.onSettingsChange({ smoothing: v });
    });

    this.chkShowPip.addEventListener('change', () => {
      this.cb.onTogglePip(this.chkShowPip.checked);
    });

    this.chkLaserSight.addEventListener('change', () => {
      this.cb.onToggleLaser(this.chkLaserSight.checked);
    });
  }

  selectMode(mode) {
    this.selectedMode = mode;
    this.modeButtons.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  setLoading(isLoading, message = '') {
    this.btnStartWebcam.disabled = isLoading;
    this.loaderStatus.classList.toggle('is-hidden', !isLoading);
    if (message) this.loaderText.textContent = message;
    if (isLoading) this.errorBanner.classList.add('is-hidden');
  }

  showError(message) {
    this.errorBanner.textContent = message;
    this.errorBanner.classList.remove('is-hidden');
  }

  clearError() {
    this.errorBanner.classList.add('is-hidden');
  }

  setInputSourceLabel(source) {
    this.inputModeLabel.textContent = source === 'webcam' ? 'WEBCAM' : 'MOUSE DEMO';
  }

  showTitleScreen() {
    this.titleOverlay.classList.remove('is-hidden');
    this.summaryOverlay.classList.add('is-hidden');
    this.hudTop.classList.add('is-hidden');
    this.trackerDock.classList.add('is-hidden');
    this.legendChip.classList.add('is-hidden');
    this.reticle.classList.add('is-hidden');
    this.settingsPopover.classList.add('is-hidden');
  }

  showPlayingUI(mode) {
    this.titleOverlay.classList.add('is-hidden');
    this.summaryOverlay.classList.add('is-hidden');
    this.hudTop.classList.remove('is-hidden');
    this.trackerDock.classList.remove('is-hidden');
    this.legendChip.classList.remove('is-hidden');
    this.reticle.classList.remove('is-hidden');
    this.hudModeLabel.textContent = mode === 'trial' ? 'SOLAR TRIAL' : 'FREE RANGE';
  }

  updateStats(stats, mode) {
    this.hudScore.textContent = stats.score.toLocaleString();
    const mult = this.getMultiplier(stats.streak);
    this.hudStreak.textContent = `×${mult}`;
    const acc = stats.shots > 0 ? Math.round((stats.hits / stats.shots) * 100) : 100;
    this.hudAccuracy.textContent = `${acc}%`;

    if (mode === 'trial') {
      const clamped = Math.max(0, stats.timeRemaining);
      this.hudTimer.textContent = clamped.toFixed(1);
      this.hudTimer.classList.toggle('is-urgent', clamped <= 10);
      const pct = Math.max(0, Math.min(100, (clamped / 60) * 100));
      this.hudTimerFill.style.width = `${pct}%`;
    } else {
      this.hudTimer.textContent = `${stats.hits} HITS`;
      this.hudTimer.classList.remove('is-urgent');
      this.hudTimerFill.style.width = '100%';
    }
  }

  getMultiplier(streak) {
    if (streak >= 14) return 8;
    if (streak >= 9) return 5;
    if (streak >= 5) return 3;
    if (streak >= 2) return 2;
    return 1;
  }

  updateReticle(screenX, screenY, telemetry, aimStatus) {
    this.reticle.style.left = `${screenX}px`;
    this.reticle.style.top = `${screenY}px`;

    this.reticle.classList.toggle('mode-hand', !telemetry.isBlaster);
    this.reticle.classList.toggle('mode-ready', telemetry.isBlaster && telemetry.triggerState === 'cocked');
    this.reticle.classList.toggle('mode-reset', telemetry.isBlaster && telemetry.triggerState === 'fired');
    this.reticle.classList.toggle('is-locked', telemetry.isBlaster && aimStatus === 'locked');
    this.reticle.classList.toggle('is-hazard', telemetry.isBlaster && aimStatus === 'hazard');
  }

  triggerReticleRecoil() {
    this.reticle.classList.remove('is-recoil');
    void this.reticle.offsetWidth;
    this.reticle.classList.add('is-recoil');
  }

  spawnScorePopup(screenX, screenY, text, variant = 'normal') {
    const el = document.createElement('div');
    el.className = `score-popup${variant === 'bullseye' ? ' is-bullseye' : variant === 'bonus' ? ' is-bonus' : variant === 'penalty' ? ' is-penalty' : ''}`;
    el.textContent = text;
    el.style.left = `${screenX}px`;
    el.style.top = `${screenY}px`;
    this.popupLayer.appendChild(el);
    setTimeout(() => el.remove(), 920);
  }

  showBanner(text) {
    this.bannerToast.textContent = text;
    this.bannerToast.classList.add('is-visible');
    clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => {
      this.bannerToast.classList.remove('is-visible');
    }, 2400);
  }

  showSummary(stats) {
    this.settingsPopover.classList.add('is-hidden');
    this.reticle.classList.add('is-hidden');

    let best = 0;
    try {
      best = parseInt(localStorage.getItem(BEST_SCORE_KEY) || '0', 10) || 0;
      if (stats.score > best) {
        best = stats.score;
        localStorage.setItem(BEST_SCORE_KEY, String(best));
      }
    } catch {
      best = stats.score;
    }

    const rank =
      stats.score >= 9500
        ? 'SOLAR GRANDMASTER'
        : stats.score >= 6000
          ? 'SUNDIAL ACE'
          : stats.score >= 3200
            ? 'GOLD MARKSMAN'
            : stats.score >= 1500
              ? 'BRONZE RANGER'
              : 'GALLERY INITIATE';

    const acc = stats.shots > 0 ? Math.round((stats.hits / stats.shots) * 100) : 0;

    this.summaryRank.textContent = rank;
    this.summaryScore.textContent = stats.score.toLocaleString();
    this.summaryBest.textContent = stats.score >= best && stats.score > 0 ? `NEW BEST · ${best.toLocaleString()}` : `PERSONAL BEST · ${best.toLocaleString()}`;
    this.summaryAccuracy.textContent = `${acc}%`;
    this.summaryBullseyes.textContent = String(stats.bullseyes);
    this.summaryStreak.textContent = String(stats.bestStreak);
    this.summaryShots.textContent = `${stats.hits} / ${stats.shots}`;

    this.summaryOverlay.classList.remove('is-hidden');
  }
}

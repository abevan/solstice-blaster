import * as THREE from 'three';

let nextTargetId = 1;

/**
 * Manages sculpted 3D clockwork targets across the sunlit Solstice Gallery:
 * 1. Terracotta Medallion (pop-up or rail-sliding standard disc — 100 pts / 200 bullseye)
 * 2. Aether Glider (winged cobalt-brass kite arcing across the sky — 200 pts / 350 bullseye)
 * 3. Solar Prism (floating golden octahedral crystal with spinning gimbals — 400 pts + +3s time)
 * 4. Obsidian Decoy Idol (dark basalt & crimson X hazard — -150 pts & breaks streak)
 * Plus synchronized Triple-Plate Cascade sweeps every 16 seconds!
 */
export class TargetManager {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.targets = [];
    this.spawnTimer = 0;
    this.cascadeTimer = 14;
    this.cascadeGroupId = 0;
    this.activeCascadeCounts = new Map();
    this.mode = 'trial';
    this.elapsed = 0;
    this.active = false;
    this.widthScale = 1;

    this._materials = this._createMaterials();
  }

  setPlayfieldWidthScale(scale) {
    this.widthScale = Math.max(0.48, Math.min(1, scale));
  }

  _createMaterials() {
    return {
      brass: new THREE.MeshStandardMaterial({
        map: this.textures.brushedBrass,
        roughness: 0.28,
        metalness: 0.86,
      }),
      discFace: new THREE.MeshStandardMaterial({
        map: this.textures.targetDisc,
        roughness: 0.42,
        metalness: 0.08,
      }),
      gliderFace: new THREE.MeshStandardMaterial({
        map: this.textures.targetGlider,
        roughness: 0.38,
        metalness: 0.14,
      }),
      decoyFace: new THREE.MeshStandardMaterial({
        map: this.textures.targetDecoy,
        roughness: 0.55,
        metalness: 0.25,
      }),
      cobalt: new THREE.MeshStandardMaterial({
        color: '#234a70',
        roughness: 0.45,
        metalness: 0.25,
      }),
      prismCrystal: new THREE.MeshPhysicalMaterial({
        color: '#ffd977',
        emissive: '#e68c19',
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.35,
        clearcoat: 1.0,
      }),
      obsidian: new THREE.MeshStandardMaterial({
        color: '#252930',
        roughness: 0.48,
        metalness: 0.35,
      }),
    };
  }

  startSession(mode = 'trial') {
    this.clearAll();
    this.mode = mode;
    this.elapsed = 0;
    this.spawnTimer = 0.2;
    this.cascadeTimer = 15;
    this.active = true;

    // Immediately present 3 welcoming sunlit medallions across the courtyard
    const s = this.widthScale;
    this.spawnMedallion(0, -3.8 * s, false);
    this.spawnMedallion(1, 0.2 * s, false);
    this.spawnMedallion(0, 4.0 * s, true);
  }

  stopSession() {
    this.active = false;
  }

  clearAll() {
    for (const t of this.targets) {
      this.scene.remove(t.group);
    }
    this.targets.length = 0;
    this.activeCascadeCounts.clear();
  }

  /** Showcase 3 gentle idle targets on the title screen so the sunlit gallery feels alive right away */
  spawnShowcaseTargets() {
    this.clearAll();
    this.active = false;
    const s = this.widthScale;
    this.spawnMedallion(0, -3.6 * s, false, 999);
    this.spawnMedallion(1, 3.8 * s, true, 999);
    this.spawnGlider(999);
  }

  _createDiscAssembly(radius, faceMat, rimColor) {
    const group = new THREE.Group();

    // Sculpted ceramic target disc facing +Z (toward player)
    const faceGeo = new THREE.CylinderGeometry(radius, radius, 0.14, 28);
    faceGeo.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: rimColor,
      roughness: 0.5,
      metalness: 0.2,
    });
    const disc = new THREE.Mesh(faceGeo, [bodyMat, faceMat, bodyMat]);
    disc.castShadow = true;
    disc.receiveShadow = true;
    group.add(disc);

    // Outer brushed-brass clockwork bezel ring
    const bezel = new THREE.Mesh(
      new THREE.TorusGeometry(radius + 0.03, 0.055, 10, 32),
      this._materials.brass
    );
    group.add(bezel);

    return { group, disc };
  }

  spawnMedallion(laneIdx = null, xOverride = null, sliding = null, customLife = null, cascadeId = null) {
    const lanes = [
      { z: -11.5, baseY: 1.25, maxX: 5.8, radius: 0.78 },
      { z: -19.5, baseY: 1.65, maxX: 7.8, radius: 0.92 },
      { z: -28.5, baseY: 2.15, maxX: 9.2, radius: 1.08 },
    ];
    const idx = laneIdx !== null ? laneIdx : Math.floor(Math.random() * lanes.length);
    const lane = lanes[idx];

    const x = xOverride !== null ? xOverride : (Math.random() * 2 - 1) * lane.maxX * this.widthScale;
    const isSliding = sliding !== null ? sliding : Math.random() < 0.42;

    const { group } = this._createDiscAssembly(lane.radius, this._materials.discFace, '#a84423');

    // Brass clockwork pedestal stem connecting target to sandstone rail
    const stemLen = 1.05;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, stemLen, 10), this._materials.brass);
    stem.position.set(0, -(lane.radius + stemLen * 0.45), 0);
    group.add(stem);

    const targetY = lane.baseY + lane.radius + 0.55;
    group.position.set(x, lane.baseY - 0.6, lane.z);
    group.scale.setScalar(0.01);
    this.scene.add(group);

    const target = {
      id: nextTargetId++,
      type: 'medallion',
      group,
      radius: lane.radius,
      bullseyeRadius: lane.radius * 0.34,
      points: idx === 2 ? 150 : 100,
      bullseyePoints: idx === 2 ? 300 : 200,
      timeBonus: 0,
      isHazard: false,
      color: '#d45d34',
      baseX: x,
      targetY,
      hiddenY: lane.baseY - 0.85,
      z: lane.z,
      isSliding,
      slideAmp: isSliding ? (1.8 + Math.random() * 2.1) * this.widthScale : 0,
      slideSpeed: (Math.random() > 0.5 ? 1 : -1) * (0.95 + Math.random() * 0.8),
      phase: Math.random() * Math.PI * 2,
      age: 0,
      life: customLife ?? (this.mode === 'zen' ? 14 : 6.2 + Math.random() * 2.4),
      cascadeId,
      alive: true,
    };

    this.targets.push(target);
    return target;
  }

  spawnGlider(customLife = null) {
    const z = -15.5 - Math.random() * 11;
    const radius = 0.86;
    const { group } = this._createDiscAssembly(radius, this._materials.gliderFace, '#1d3c5c');

    // Swept clockwork brass-and-cobalt wings
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.28), this._materials.cobalt);
      wing.position.set(s * (radius + 0.46), 0.08, -0.05);
      wing.rotation.z = s * -0.14;
      group.add(wing);

      const wingTip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.12), this._materials.brass);
      wingTip.position.set(s * (radius + 1.05), 0.0, -0.05);
      group.add(wingTip);
    }

    const fromLeft = Math.random() > 0.5;
    const span = 11.2 * Math.max(0.62, this.widthScale);
    const startX = fromLeft ? -span : span;
    const dir = fromLeft ? 1 : -1;
    const baseY = 4.4 + Math.random() * 2.2;

    group.position.set(startX, baseY, z);
    this.scene.add(group);

    const target = {
      id: nextTargetId++,
      type: 'glider',
      group,
      radius: radius * 1.06,
      bullseyeRadius: radius * 0.36,
      points: 200,
      bullseyePoints: 350,
      timeBonus: 0,
      isHazard: false,
      color: '#2b5580',
      startX,
      dir,
      speed: (3.1 + Math.random() * 1.4) * Math.max(0.68, this.widthScale),
      baseY,
      arcAmp: 0.85 + Math.random() * 0.7,
      z,
      phase: Math.random() * Math.PI * 2,
      age: 0,
      life: customLife ?? 8.0,
      alive: true,
    };

    this.targets.push(target);
    return target;
  }

  spawnSolarPrism() {
    const z = -18 - Math.random() * 10;
    const x = (Math.random() * 2 - 1) * 6.8 * this.widthScale;
    const y = 3.8 + Math.random() * 2.4;
    const radius = 0.92;

    const group = new THREE.Group();

    // Luminous golden sun crystal octahedron
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), this._materials.prismCrystal);
    group.add(crystal);

    // Spinning nested brass astrolabe gimbal rings
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.045, 10, 32), this._materials.brass);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.032, 8, 32), this._materials.brass);
    ringB.rotation.x = Math.PI / 2;
    group.add(ringA);
    group.add(ringB);

    group.position.set(x, y, z);
    group.scale.setScalar(0.01);
    this.scene.add(group);

    const target = {
      id: nextTargetId++,
      type: 'prism',
      group,
      crystal,
      ringA,
      ringB,
      radius,
      bullseyeRadius: 0.55,
      points: 400,
      bullseyePoints: 500,
      timeBonus: 3.0,
      isHazard: false,
      color: '#f0b849',
      baseY: y,
      age: 0,
      life: 5.2,
      alive: true,
    };

    this.targets.push(target);
    return target;
  }

  spawnDecoyIdol() {
    const lanes = [
      { z: -11.5, baseY: 1.25, maxX: 5.4, radius: 0.74 },
      { z: -19.5, baseY: 1.65, maxX: 7.2, radius: 0.85 },
    ];
    const lane = lanes[Math.floor(Math.random() * lanes.length)];
    const x = (Math.random() * 2 - 1) * lane.maxX * this.widthScale;

    const { group } = this._createDiscAssembly(lane.radius, this._materials.decoyFace, '#1d2026');
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.0, 10), this._materials.obsidian);
    stem.position.set(0, -(lane.radius + 0.45), 0);
    group.add(stem);

    const targetY = lane.baseY + lane.radius + 0.52;
    group.position.set(x, lane.baseY - 0.7, lane.z);
    group.scale.setScalar(0.01);
    this.scene.add(group);

    const target = {
      id: nextTargetId++,
      type: 'decoy',
      group,
      radius: lane.radius,
      bullseyeRadius: 0,
      points: -150,
      bullseyePoints: -150,
      timeBonus: 0,
      isHazard: true,
      color: '#2e333c',
      baseX: x,
      targetY,
      hiddenY: lane.baseY - 0.85,
      z: lane.z,
      isSliding: false,
      slideAmp: 0,
      slideSpeed: 0,
      phase: 0,
      age: 0,
      life: 4.5,
      alive: true,
    };

    this.targets.push(target);
    return target;
  }

  /** Synchronized Triple-Plate Cascade — knock down all 3 for a +500 Solar Sweep bonus! */
  spawnTripleCascade() {
    this.cascadeGroupId += 1;
    const cid = this.cascadeGroupId;
    this.activeCascadeCounts.set(cid, 3);
    const laneIdx = Math.random() > 0.5 ? 0 : 1;
    const spacing = (laneIdx === 0 ? 3.5 : 4.6) * this.widthScale;
    for (const offset of [-spacing, 0, spacing]) {
      this.spawnMedallion(laneIdx, offset, false, 6.4, cid);
    }
    return cid;
  }

  /**
   * Raycast against active targets with gentle magnetic cone assistance (2.2°)
   * so aiming at distant targets with a bare hand feels crisp and heroic.
   */
  findAimTarget(rayOrigin, rayDir, assistDegrees = 2.4) {
    const assistCos = Math.cos(THREE.MathUtils.degToRad(assistDegrees));
    let best = null;
    let bestScore = Infinity;

    const toCenter = new THREE.Vector3();
    const closestPoint = new THREE.Vector3();

    for (const t of this.targets) {
      if (!t.alive || t.age < 0.14) continue;

      const center = t.group.position;
      toCenter.subVectors(center, rayOrigin);
      const along = toCenter.dot(rayDir);
      if (along <= 1.0) continue;

      closestPoint.copy(rayOrigin).addScaledVector(rayDir, along);
      const perpDist = closestPoint.distanceTo(center);

      // Direct hit on disc face OR slight generous cone halo for non-hazard targets
      const angleAllowance = t.isHazard ? 0 : along * Math.tan(THREE.MathUtils.degToRad(assistDegrees));
      const effectiveRadius = t.radius + Math.min(0.45, angleAllowance * 0.55);

      if (perpDist <= effectiveRadius) {
        const score = perpDist / effectiveRadius;
        if (score < bestScore) {
          bestScore = score;
          best = {
            target: t,
            hitPoint: closestPoint.clone(),
            distance: along,
            perpDist,
            isBullseye: !t.isHazard && perpDist <= t.bullseyeRadius * 1.12,
          };
        }
      } else if (!t.isHazard) {
        // Also check strict cone angle just in case of far prisms
        const cosA = toCenter.normalize().dot(rayDir);
        if (cosA > assistCos && perpDist < t.radius * 1.35) {
          const score = 1.0 + perpDist / t.radius;
          if (score < bestScore) {
            bestScore = score;
            best = {
              target: t,
              hitPoint: center.clone(),
              distance: along,
              perpDist,
              isBullseye: false,
            };
          }
        }
      }
    }

    return best;
  }

  /** Consume a hit target and check whether it completes a Triple-Plate Sweep */
  destroyTarget(target) {
    if (!target.alive) return { sweepCompleted: false };
    target.alive = false;
    this.scene.remove(target.group);
    const idx = this.targets.indexOf(target);
    if (idx !== -1) this.targets.splice(idx, 1);

    let sweepCompleted = false;
    if (target.cascadeId && this.activeCascadeCounts.has(target.cascadeId)) {
      const rem = this.activeCascadeCounts.get(target.cascadeId) - 1;
      if (rem <= 0) {
        this.activeCascadeCounts.delete(target.cascadeId);
        sweepCompleted = true;
      } else {
        this.activeCascadeCounts.set(target.cascadeId, rem);
      }
    }

    return { sweepCompleted };
  }

  update(dt, onBanner) {
    this.elapsed += dt;

    // Update all active targets
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      t.age += dt;

      if (t.age >= t.life) {
        if (t.cascadeId) this.activeCascadeCounts.delete(t.cascadeId);
        this.scene.remove(t.group);
        this.targets.splice(i, 1);
        continue;
      }

      const intro = Math.min(1, t.age / 0.28);
      const outro = Math.min(1, (t.life - t.age) / 0.28);
      const pop = Math.min(intro, outro);
      const easedPop = 1 - Math.pow(1 - pop, 3);

      if (t.type === 'medallion' || t.type === 'decoy') {
        t.group.position.y = THREE.MathUtils.lerp(t.hiddenY, t.targetY, easedPop);
        t.group.scale.setScalar(Math.max(0.01, easedPop));
        if (t.isSliding) {
          t.group.position.x = t.baseX + Math.sin(t.age * t.slideSpeed + t.phase) * t.slideAmp;
        }
        // Subtle idle clockwork sway
        t.group.rotation.y = Math.sin(t.age * 1.8 + t.phase) * 0.08;
      } else if (t.type === 'glider') {
        t.group.position.x = t.startX + t.dir * t.speed * t.age;
        t.group.position.y = t.baseY + Math.sin(t.age * 2.2 + t.phase) * t.arcAmp;
        t.group.rotation.z = Math.cos(t.age * 2.2 + t.phase) * 0.14 * t.dir;
        t.group.scale.setScalar(Math.max(0.01, easedPop));
        if (Math.abs(t.group.position.x) > 13.2) {
          t.age = t.life; // Despawn smoothly once off gallery bounds
        }
      } else if (t.type === 'prism') {
        t.group.position.y = t.baseY + Math.sin(t.age * 2.8) * 0.28;
        t.group.scale.setScalar(Math.max(0.01, easedPop));
        t.crystal.rotation.y += dt * 1.9;
        t.crystal.rotation.x += dt * 1.1;
        t.ringA.rotation.x += dt * 1.6;
        t.ringA.rotation.y += dt * 2.1;
        t.ringB.rotation.y -= dt * 1.8;
        t.ringB.rotation.z += dt * 1.3;
      }
    }

    if (!this.active) return;

    // Wave Spawner Director
    const nonHazards = this.targets.filter((t) => !t.isHazard).length;
    const desiredCount = this.mode === 'zen' ? 4 : Math.min(6, 3 + Math.floor(this.elapsed / 18));

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && nonHazards < desiredCount) {
      const roll = Math.random();
      if (roll < 0.56) {
        this.spawnMedallion();
      } else if (roll < 0.80) {
        this.spawnGlider();
      } else if (roll < 0.92 && this.mode === 'trial') {
        this.spawnSolarPrism();
      } else {
        this.spawnMedallion();
      }

      // Occasionally accompany a wave with a Decoy Idol to reward trigger discipline
      const hasDecoy = this.targets.some((t) => t.isHazard);
      if (!hasDecoy && this.elapsed > 8 && Math.random() < 0.24) {
        this.spawnDecoyIdol();
      }

      this.spawnTimer = this.mode === 'zen' ? 0.95 : Math.max(0.55, 1.25 - this.elapsed * 0.008);
    }

    // Periodic Triple-Plate Cascade Event in Trial Mode
    if (this.mode === 'trial') {
      this.cascadeTimer -= dt;
      if (this.cascadeTimer <= 0) {
        this.cascadeTimer = 17;
        this.spawnTripleCascade();
        onBanner?.('TRIPLE PLATE CASCADE · +500 SWEEP');
      }
    }
  }
}

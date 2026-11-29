import * as THREE from 'three';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * First-person articulated 3D ceramic-ivory & brushed-brass hand rig
 * that mirrors wrist pose + every finger joint, and smoothly transforms
 * into the Solstice Solar Blaster when the player forms a finger gun.
 */
export class HandBlasterRig {
  constructor(camera, scene, textures) {
    this.camera = camera;
    this.scene = scene;
    this.textures = textures;

    // Root attached to camera so it lives in crisp first-person space
    this.root = new THREE.Group();
    this.root.position.set(0.26, -0.21, -0.58);
    this.camera.add(this.root);

    // Inner pivot for spring recoil & procedural micro-sway
    this.recoilPivot = new THREE.Group();
    this.root.add(this.recoilPivot);

    // Orientation pivot driven by wrist quaternion / blaster aim alignment
    this.handPivot = new THREE.Group();
    this.recoilPivot.add(this.handPivot);

    this.handedness = 'right';
    this.sideSign = 1; // +1 right hand, -1 left hand

    // Transformation state (0 = Open Hand, 1 = Full Solar Blaster)
    this.morph = 0;
    this.recoilKick = 0;
    this.recoilVel = 0;
    this.muzzleFlashTimer = 0;
    this.laserEnabled = true;

    this._materials = this._createMaterials();
    this._fingers = {};
    this._blasterParts = {};

    this._buildWristAndPalm();
    this._buildAllFingers();
    this._buildThumbAndHammer();
    this._buildBlasterModules();
    this._buildLaserSight();

    // Scratch math objects
    this._aimQuat = new THREE.Quaternion();
    this._finalQuat = new THREE.Quaternion();
    this._localAimTarget = new THREE.Vector3();
    this._muzzleWorldPos = new THREE.Vector3();
    this._lookMat = new THREE.Matrix4();
    this._upVec = new THREE.Vector3();
    this._wristUp = new THREE.Vector3();
    this._dirVec = new THREE.Vector3();
    this._thumbTargetQuat = new THREE.Quaternion();
    this._negZ = new THREE.Vector3(0, 0, -1);
  }

  _createMaterials() {
    const ceramic = new THREE.MeshPhysicalMaterial({
      map: this.textures.ceramicIvory,
      color: '#f5efe5',
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    });

    const brass = new THREE.MeshStandardMaterial({
      map: this.textures.brushedBrass,
      color: '#e6b85c',
      roughness: 0.26,
      metalness: 0.88,
    });

    const bronzeJoint = new THREE.MeshStandardMaterial({
      color: '#4b3828',
      roughness: 0.36,
      metalness: 0.82,
    });

    const slate = new THREE.MeshStandardMaterial({
      color: '#1f364d',
      roughness: 0.44,
      metalness: 0.32,
    });

    const walnut = new THREE.MeshStandardMaterial({
      map: this.textures.walnut,
      color: '#734b32',
      roughness: 0.52,
      metalness: 0.06,
    });

    const coreEmissive = new THREE.MeshStandardMaterial({
      color: '#ffdf8c',
      emissive: '#ffaa28',
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.2,
    });

    const hammerPip = new THREE.MeshStandardMaterial({
      color: '#7bf0c7',
      emissive: '#22c997',
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.1,
    });

    const coilGlow = new THREE.MeshStandardMaterial({
      color: '#ffe8a8',
      emissive: '#ff9624',
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.4,
    });

    return { ceramic, brass, bronzeJoint, slate, walnut, coreEmissive, hammerPip, coilGlow };
  }

  _buildWristAndPalm() {
    const m = this._materials;

    // Forearm cuff collar
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.056, 18), m.slate);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.002, 0.036);
    this.handPivot.add(cuff);

    const cuffRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.0045, 10, 24), m.brass);
    cuffRing.position.set(0, -0.002, 0.012);
    this.handPivot.add(cuffRing);

    const cuffGlow = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.0024, 8, 24), m.coreEmissive);
    cuffGlow.position.set(0, -0.002, 0.025);
    this.handPivot.add(cuffGlow);

    // Ornate brushed-brass rear timepiece pommel cap on wrist cuff
    const rearBezel = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.0042, 10, 24), m.brass);
    rearBezel.position.set(0, -0.002, 0.064);
    this.handPivot.add(rearBezel);

    const rearInnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0026, 8, 20), m.brass);
    rearInnerRing.position.set(0, -0.002, 0.065);
    this.handPivot.add(rearInnerRing);

    const rearGem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.004, 16), m.coreEmissive);
    rearGem.rotation.x = Math.PI / 2;
    rearGem.position.set(0, -0.002, 0.064);
    this.handPivot.add(rearGem);

    // Mechanical wrist ball joint
    const wristBall = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 14), m.bronzeJoint);
    wristBall.position.set(0, -0.002, 0.002);
    this.handPivot.add(wristBall);

    // Main sculpted ceramic palm housing (width ~0.088m, height ~0.026m, length ~0.095m)
    const palmMain = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.023, 0.088), m.ceramic);
    palmMain.position.set(0, 0.0, -0.052);
    this.handPivot.add(palmMain);

    // Chamfered brass side-rails on palm
    for (const s of [-1, 1]) {
      const sideRib = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.019, 0.082), m.brass);
      sideRib.position.set(s * 0.042, 0.0, -0.052);
      this.handPivot.add(sideRib);
    }

    // Warm walnut inner palm grip pad
    const palmPad = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.009, 0.074), m.walnut);
    palmPad.position.set(0, -0.013, -0.052);
    this.handPivot.add(palmPad);

    // Dorsal energy conduit vein
    const dorsalStrip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.005, 0.068), m.coreEmissive);
    dorsalStrip.position.set(0, 0.012, -0.052);
    this.handPivot.add(dorsalStrip);

    // Knuckle bar across front of palm
    const knuckleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.084, 14), m.bronzeJoint);
    knuckleBar.rotation.z = Math.PI / 2;
    knuckleBar.position.set(0, 0.001, -0.095);
    this.handPivot.add(knuckleBar);
  }

  _buildAllFingers() {
    const specs = {
      index: { x: -0.034, y: 0.002, z: -0.096, lengths: [0.046, 0.032, 0.025], r: 0.0092 },
      middle: { x: -0.011, y: 0.004, z: -0.100, lengths: [0.051, 0.035, 0.026], r: 0.0094 },
      ring: { x: 0.013, y: 0.002, z: -0.096, lengths: [0.047, 0.032, 0.024], r: 0.0088 },
      pinky: { x: 0.034, y: -0.002, z: -0.089, lengths: [0.037, 0.026, 0.021], r: 0.0078 },
    };

    const m = this._materials;

    for (const [name, spec] of Object.entries(specs)) {
      const mcpPivot = new THREE.Group();
      mcpPivot.position.set(spec.x * this.sideSign, spec.y, spec.z);
      this.handPivot.add(mcpPivot);

      // MCP knuckle sphere
      const mcpJoint = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 1.16, 12, 12), m.bronzeJoint);
      mcpPivot.add(mcpJoint);

      // Proximal phalanx extending along -Z
      const [l1, l2, l3] = spec.lengths;
      const prox = this._makePhalanxMesh(l1, spec.r, spec.r * 0.88, name === 'index');
      prox.position.set(0, 0, -l1 * 0.5);
      mcpPivot.add(prox);

      // PIP pivot
      const pipPivot = new THREE.Group();
      pipPivot.position.set(0, 0, -l1);
      mcpPivot.add(pipPivot);

      const pipJoint = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.96, 10, 10), m.brass);
      pipPivot.add(pipJoint);

      const mid = this._makePhalanxMesh(l2, spec.r * 0.88, spec.r * 0.78, false);
      mid.position.set(0, 0, -l2 * 0.5);
      pipPivot.add(mid);

      // DIP pivot
      const dipPivot = new THREE.Group();
      dipPivot.position.set(0, 0, -l2);
      pipPivot.add(dipPivot);

      const dipJoint = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.82, 10, 10), m.bronzeJoint);
      dipPivot.add(dipJoint);

      const dist = new THREE.Mesh(
        new THREE.CapsuleGeometry(spec.r * 0.72, Math.max(0.006, l3 - spec.r * 1.2), 6, 10),
        m.ceramic
      );
      dist.rotation.x = Math.PI / 2;
      dist.position.set(0, 0, -l3 * 0.5);
      dipPivot.add(dist);

      this._fingers[name] = {
        spec,
        mcpPivot,
        pipPivot,
        dipPivot,
      };
    }
  }

  _makePhalanxMesh(length, rStart, rEnd, hasBrassBand) {
    const group = new THREE.Group();
    const m = this._materials;
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(rEnd, rStart, length * 0.9, 12),
      m.ceramic
    );
    cyl.rotation.x = Math.PI / 2;
    group.add(cyl);

    if (hasBrassBand) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(rStart * 1.04, rStart * 1.04, length * 0.24, 12),
        m.brass
      );
      band.rotation.x = Math.PI / 2;
      group.add(band);
    }
    return group;
  }

  _buildThumbAndHammer() {
    const m = this._materials;

    // Thumb CMC saddle joint base on the radial side of the palm
    const cmcBase = new THREE.Group();
    cmcBase.position.set(-0.044 * this.sideSign, -0.008, -0.036);
    this.handPivot.add(cmcBase);

    const cmcJoint = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 12), m.bronzeJoint);
    cmcBase.add(cmcJoint);

    // Orientation pivot (points along -Z initially)
    const thumbAimPivot = new THREE.Group();
    cmcBase.add(thumbAimPivot);

    const proxLen = 0.042;
    const proxMesh = this._makePhalanxMesh(proxLen, 0.0112, 0.0098, true);
    proxMesh.position.set(0, 0, -proxLen * 0.5);
    thumbAimPivot.add(proxMesh);

    const ipPivot = new THREE.Group();
    ipPivot.position.set(0, 0, -proxLen);
    thumbAimPivot.add(ipPivot);

    const ipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.0098, 10, 10), m.brass);
    ipPivot.add(ipJoint);

    const distLen = 0.034;
    const distMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.016, 6, 10), m.ceramic);
    distMesh.rotation.x = Math.PI / 2;
    distMesh.position.set(0, 0, -distLen * 0.5);
    ipPivot.add(distMesh);

    // Transforming Brass Hammer Crest unfolding from thumb in Blaster Mode!
    const hammerGroup = new THREE.Group();
    hammerGroup.position.set(0, 0.010, -0.012);
    ipPivot.add(hammerGroup);

    const hammerSpur = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.028), m.brass);
    hammerGroup.add(hammerSpur);

    const hammerNotch = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.007, 0.012), m.slate);
    hammerNotch.position.set(0, 0.008, -0.006);
    hammerGroup.add(hammerNotch);

    // Glowing trigger-status LED pip right on the hammer crest (Green/Gold = Cocked, Ember = Lift to Reset)
    const hammerLed = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 10, 10), m.hammerPip);
    hammerLed.position.set(0, 0.011, 0.005);
    hammerGroup.add(hammerLed);

    hammerGroup.scale.setScalar(0.001);

    this._thumb = {
      cmcBase,
      aimPivot: thumbAimPivot,
      ipPivot,
      hammerGroup,
      hammerLed,
    };
  }

  _buildBlasterModules() {
    const m = this._materials;

    // 1. Solar Barrel Shroud attached directly to Index Finger MCP pivot so it extends along the pointing finger!
    const barrelGroup = new THREE.Group();
    this._fingers.index.mcpPivot.add(barrelGroup);

    // Twin magnetic brushed-brass rails flanking the index finger
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.007, 0.165), m.brass);
    upperRail.position.set(0, 0.013, -0.088);
    barrelGroup.add(upperRail);

    const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.009, 0.145), m.slate);
    lowerRail.position.set(0, -0.013, -0.078);
    barrelGroup.add(lowerRail);

    // Inner glowing solar plasma conduit along barrel
    const plasmaCore = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.14, 10), m.coilGlow);
    plasmaCore.rotation.x = Math.PI / 2;
    plasmaCore.position.set(0, 0.0, -0.088);
    barrelGroup.add(plasmaCore);

    // Three floating magnetic accelerator coil rings
    const coilRings = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.017 - i * 0.0012, 0.0024, 8, 20), m.brass);
      ring.position.set(0, 0, -0.048 - i * 0.044);
      barrelGroup.add(ring);
      coilRings.push(ring);
    }

    // Holographic brass circular front iron sight & muzzle emitter tip
    const muzzleCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.022, 16), m.brass);
    muzzleCrown.rotation.x = Math.PI / 2;
    muzzleCrown.position.set(0, 0, -0.172);
    barrelGroup.add(muzzleCrown);

    const sightRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0018, 8, 20), m.coreEmissive);
    sightRing.position.set(-0.016 * this.sideSign, 0.002, -0.168);
    barrelGroup.add(sightRing);

    // Exact muzzle emitter anchor
    const muzzleTip = new THREE.Object3D();
    muzzleTip.position.set(0, 0, -0.188);
    barrelGroup.add(muzzleTip);

    // Muzzle flash volumetric star & dynamic light
    const flashGeo = new THREE.OctahedronGeometry(0.036, 0);
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#fff4c7',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    muzzleFlash.position.copy(muzzleTip.position);
    barrelGroup.add(muzzleFlash);

    const muzzleLight = new THREE.PointLight('#ffaa38', 0, 5.5);
    muzzleLight.position.copy(muzzleTip.position);
    barrelGroup.add(muzzleLight);

    // 2. Dorsal Solar Capacitor Receiver unfolding from back of hand
    const receiverGroup = new THREE.Group();
    receiverGroup.position.set(-0.008 * this.sideSign, 0.012, -0.056);
    this.handPivot.add(receiverGroup);

    const receiverShell = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.024, 0.072), m.slate);
    receiverShell.position.set(0, 0.010, 0);
    receiverGroup.add(receiverShell);

    const receiverTrim = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.006, 0.076), m.brass);
    receiverTrim.position.set(0, 0.021, 0);
    receiverGroup.add(receiverTrim);

    // Spinning brass turbine + luminous solar core
    const turbine = new THREE.Group();
    turbine.position.set(0, 0.012, -0.004);
    receiverGroup.add(turbine);

    const turbineRing = new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.003, 8, 20), m.brass);
    turbineRing.rotation.x = Math.PI / 2;
    turbine.add(turbineRing);

    const solarOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 1), m.coreEmissive);
    turbine.add(solarOrb);

    // 3. Tactical Walnut & Brass Pistol Grip Frame uniting curled fingers
    const gripGroup = new THREE.Group();
    gripGroup.position.set(0.018 * this.sideSign, -0.022, -0.072);
    this.handPivot.add(gripGroup);

    const gripPlate = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.032), m.walnut);
    gripGroup.add(gripPlate);

    const guardLoop = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0032, 8, 18, Math.PI * 1.15), m.brass);
    guardLoop.position.set(-0.026 * this.sideSign, 0.008, -0.016);
    guardLoop.rotation.z = Math.PI * 0.5;
    gripGroup.add(guardLoop);

    this._blasterParts = {
      barrelGroup,
      upperRail,
      lowerRail,
      coilRings,
      sightRing,
      muzzleTip,
      muzzleFlash,
      muzzleLight,
      receiverGroup,
      turbine,
      solarOrb,
      gripGroup,
    };

    // Start hidden (morph = 0)
    barrelGroup.scale.setScalar(0.001);
    receiverGroup.scale.setScalar(0.001);
    gripGroup.scale.setScalar(0.001);
  }

  _buildLaserSight() {
    // Slender glowing 3D laser beam living in world space from muzzleTip -> aimWorldPoint
    const geo = new THREE.CylinderGeometry(0.003, 0.003, 1, 6, 1, true);
    geo.translate(0, 0.5, 0);
    geo.rotateX(Math.PI / 2); // Align along +Z so lookAt aims straight along length
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffcf6e',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserBeam = new THREE.Mesh(geo, mat);
    this.laserBeam.visible = false;
    this.laserBeam.frustumCulled = false;
    this.scene.add(this.laserBeam);

    // Subtle glowing laser dot at target impact point
    const dotGeo = new THREE.SphereGeometry(0.045, 10, 10);
    const dotMat = new THREE.MeshBasicMaterial({
      color: '#fff1b8',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserDot = new THREE.Mesh(dotGeo, dotMat);
    this.laserDot.visible = false;
    this.scene.add(this.laserDot);
  }

  setHandedness(handedness) {
    if (this.handedness === handedness) return;
    this.handedness = handedness;
    this.sideSign = handedness === 'right' ? 1 : -1;

    // Reposition fingers, thumb, receiver, and grip cleanly without inverting mesh winding
    for (const f of Object.values(this._fingers)) {
      f.mcpPivot.position.x = f.spec.x * this.sideSign;
    }
    this._thumb.cmcBase.position.x = -0.044 * this.sideSign;
    this._blasterParts.sightRing.position.x = -0.016 * this.sideSign;
    this._blasterParts.receiverGroup.position.x = -0.008 * this.sideSign;
    this._blasterParts.gripGroup.position.x = 0.018 * this.sideSign;
  }

  setLaserEnabled(enabled) {
    this.laserEnabled = enabled;
    if (!enabled) {
      this.laserBeam.visible = false;
      this.laserDot.visible = false;
    }
  }

  triggerFireFX() {
    this.recoilVel = 1.65;
    this.muzzleFlashTimer = 0.085;
  }

  getMuzzleWorldPosition(target = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this._blasterParts.muzzleTip.getWorldPosition(target);
  }

  /**
   * Update articulated hand bones, morph transformation, aim alignment, recoil, and 3D laser beam.
   */
  update(telemetry, aimWorldPoint, aimStatus, dt, elapsed) {
    this.setHandedness(telemetry.handedness || 'right');

    // 1. Smoothly animate Blaster Transformation morph (0 -> 1)
    const targetMorph = telemetry.isBlaster ? 1 : 0;
    const morphRate = targetMorph > this.morph ? 11.5 : 8.5;
    this.morph += (targetMorph - this.morph) * (1 - Math.exp(-morphRate * clamp(dt, 0.001, 0.08)));
    if (this.morph < 0.004 && targetMorph === 0) this.morph = 0;
    if (this.morph > 0.996 && targetMorph === 1) this.morph = 1;

    const mEase = smoothstep(0, 1, this.morph);

    // 2. Smoothly position wrist in camera view space
    const targetPos = telemetry.wristPosition;
    const posLerp = 1 - Math.exp(-15 * clamp(dt, 0.001, 0.08));
    this.root.position.lerp(targetPos, posLerp);

    // Subtle breathing motion when idle/tracking lost
    if (!telemetry.detected) {
      this.root.position.y += Math.sin(elapsed * 2.2) * 0.0015;
    }

    // 3. Orient hand:
    //    - In Hand Mirror mode (morph = 0): exact player wristQuaternion!
    //    - In Blaster mode (morph -> 1): smoothly align index barrel toward exact 3D aimWorldPoint
    //      while preserving the player's natural wrist roll!
    const wristQuat = telemetry.wristQuaternion;
    if (aimWorldPoint && mEase > 0.01) {
      // Transform world aim point into camera local space
      this._localAimTarget.copy(aimWorldPoint);
      this.camera.worldToLocal(this._localAimTarget);

      // Preserve player's wrist dorsal/radial roll around pointing direction
      this._wristUp.set(0, 1, 0).applyQuaternion(wristQuat);
      this._dirVec.subVectors(this._localAimTarget, this.root.position).normalize();
      if (Math.abs(this._wristUp.dot(this._dirVec)) > 0.94) {
        this._wristUp.set(0, 1, 0);
      }
      this._lookMat.lookAt(this.root.position, this._localAimTarget, this._wristUp);
      this._aimQuat.setFromRotationMatrix(this._lookMat);

      // Blend gently so wrist angle & roll remain alive while sights stay dead-on target
      this._finalQuat.copy(wristQuat).slerp(this._aimQuat, mEase * 0.88);
      this.handPivot.quaternion.slerp(this._finalQuat, 1 - Math.exp(-18 * clamp(dt, 0.001, 0.08)));
    } else {
      this.handPivot.quaternion.slerp(wristQuat, 1 - Math.exp(-18 * clamp(dt, 0.001, 0.08)));
    }

    // 4. Spring-damped recoil kickback
    const springK = 145;
    const damping = 16;
    const accel = -springK * this.recoilKick - damping * this.recoilVel;
    this.recoilVel += accel * clamp(dt, 0.001, 0.05);
    this.recoilKick = clamp(this.recoilKick + this.recoilVel * clamp(dt, 0.001, 0.05), -0.05, 0.35);

    this.recoilPivot.position.set(0, this.recoilKick * 0.018, this.recoilKick * 0.055);
    this.recoilPivot.rotation.x = this.recoilKick * 0.42;

    // 5. Articulate all 4 fingers from live joint angles
    const fLerp = 1 - Math.exp(-20 * clamp(dt, 0.001, 0.08));
    for (const [name, rig] of Object.entries(this._fingers)) {
      const f = telemetry.fingers[name];
      if (!f) continue;

      // In blaster mode, straighten index finger slightly into the barrel rails while keeping middle/ring/pinky live
      const straightBlend = name === 'index' ? 1 - mEase * 0.85 : 1;
      const targetMcpX = -f.mcpCurl * straightBlend;
      const targetMcpY = f.mcpSplay * straightBlend;
      const targetPipX = -f.pipCurl * straightBlend;
      const targetDipX = -f.dipCurl * straightBlend;

      rig.mcpPivot.rotation.x += (targetMcpX - rig.mcpPivot.rotation.x) * fLerp;
      rig.mcpPivot.rotation.y += (targetMcpY - rig.mcpPivot.rotation.y) * fLerp;
      rig.pipPivot.rotation.x += (targetPipX - rig.pipPivot.rotation.x) * fLerp;
      rig.dipPivot.rotation.x += (targetDipX - rig.dipPivot.rotation.x) * fLerp;
    }

    // 6. Articulate Thumb + Live Single-Action Hammer Spur
    //    Even in full Blaster Mode, thumb follows the player's real thumbLift live!
    const thumbPose = telemetry.thumbPose;
    if (thumbPose && thumbPose.dir) {
      this._dirVec.copy(thumbPose.dir).normalize();
      // In blaster mode, accentuate the crisp upward cock vs downward strike travel so trigger action reads unmistakably
      if (mEase > 0.2) {
        const lift = clamp(telemetry.thumbLift, 0, 1);
        const hammerDir = new THREE.Vector3(
          (-0.22 - lift * 0.72) * this.sideSign,
          0.18 - (1 - lift) * 0.24,
          -0.62 + lift * 0.25
        ).normalize();
        this._dirVec.lerp(hammerDir, mEase * 0.72).normalize();
      }

      this._thumbTargetQuat.setFromUnitVectors(this._negZ, this._dirVec);
      this._thumb.aimPivot.quaternion.slerp(this._thumbTargetQuat, fLerp);
      const targetIpX = -(thumbPose.ipCurl || 0.2) * (1 - mEase * 0.45);
      this._thumb.ipPivot.rotation.x += (targetIpX - this._thumb.ipPivot.rotation.x) * fLerp;
    }

    // 7. Animate Blaster Transformation Hardware (unfolding rails, coils, receiver, grip, hammer crest)
    const parts = this._blasterParts;
    const visScale = Math.max(0.001, mEase);
    parts.barrelGroup.visible = mEase > 0.02;
    parts.barrelGroup.scale.set(visScale, visScale, 0.25 + mEase * 0.75);
    parts.upperRail.position.y = 0.006 + mEase * 0.008;
    parts.lowerRail.position.y = -0.006 - mEase * 0.008;

    parts.coilRings.forEach((ring, i) => {
      ring.rotation.z = elapsed * (i % 2 === 0 ? 2.4 : -2.8) * (telemetry.triggerState === 'cocked' ? 1.2 : 0.25);
    });

    parts.receiverGroup.visible = mEase > 0.02;
    parts.receiverGroup.scale.setScalar(visScale);
    parts.receiverGroup.position.y = 0.004 + mEase * 0.011;

    parts.gripGroup.visible = mEase > 0.05;
    parts.gripGroup.scale.setScalar(Math.max(0.001, smoothstep(0.15, 1, this.morph)));

    this._thumb.hammerGroup.visible = mEase > 0.08;
    this._thumb.hammerGroup.scale.setScalar(Math.max(0.001, smoothstep(0.1, 0.95, this.morph)));

    // 8. Diegetic Color Feedback: Cocked (Bright Gold/Jade) vs Fired (Dim Ember — Lift Thumb to Reset!)
    const isCocked = telemetry.triggerState === 'cocked';
    const turbineSpeed = isCocked ? 4.8 : 0.7;
    parts.turbine.rotation.y += turbineSpeed * dt;

    if (isCocked) {
      const pulse = 1.65 + Math.sin(elapsed * 7.5) * 0.28;
      this._materials.coreEmissive.emissive.set('#ffaa28');
      this._materials.coreEmissive.emissiveIntensity = pulse * (0.45 + mEase * 0.7);
      this._materials.coilGlow.emissive.set('#ffb43a');
      this._materials.coilGlow.emissiveIntensity = 1.35;
      this._materials.hammerPip.color.set('#7bf0c7');
      this._materials.hammerPip.emissive.set('#22c997');
      this._materials.hammerPip.emissiveIntensity = 2.0;
    } else {
      // Waiting for thumb lift!
      this._materials.coreEmissive.emissive.set('#c44923');
      this._materials.coreEmissive.emissiveIntensity = 0.45;
      this._materials.coilGlow.emissive.set('#8f341b');
      this._materials.coilGlow.emissiveIntensity = 0.35;
      this._materials.hammerPip.color.set('#ff9b70');
      this._materials.hammerPip.emissive.set('#e0542c');
      this._materials.hammerPip.emissiveIntensity = 1.5;
    }

    // 9. Muzzle flash decay
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      const t = this.muzzleFlashTimer / 0.085;
      parts.muzzleFlash.material.opacity = t * 0.95;
      parts.muzzleFlash.scale.setScalar(0.6 + (1 - t) * 1.4);
      parts.muzzleFlash.rotation.z = elapsed * 24;
      parts.muzzleLight.intensity = t * 8.5;
    } else {
      parts.muzzleFlash.material.opacity = 0;
      parts.muzzleLight.intensity = 0;
    }

    // 10. 3D Solar Sight Beam from exact muzzle tip to world aim point
    if (this.laserEnabled && mEase > 0.35 && aimWorldPoint) {
      this.getMuzzleWorldPosition(this._muzzleWorldPos);
      const dist = this._muzzleWorldPos.distanceTo(aimWorldPoint);

      this.laserBeam.visible = true;
      this.laserBeam.position.copy(this._muzzleWorldPos);
      this.laserBeam.lookAt(aimWorldPoint);
      this.laserBeam.scale.set(1, 1, Math.max(0.2, dist));

      this.laserDot.visible = true;
      this.laserDot.position.copy(aimWorldPoint);

      if (aimStatus === 'hazard') {
        this.laserBeam.material.color.set('#ff5d4d');
        this.laserDot.material.color.set('#ff7b6e');
        this.laserBeam.material.opacity = 0.55 * mEase;
      } else if (aimStatus === 'locked') {
        this.laserBeam.material.color.set('#5ce6be');
        this.laserDot.material.color.set('#96ffe1');
        this.laserBeam.material.opacity = (isCocked ? 0.62 : 0.25) * mEase;
      } else {
        this.laserBeam.material.color.set(isCocked ? '#ffcf6e' : '#cc6845');
        this.laserDot.material.color.set(isCocked ? '#fff0b8' : '#e07a55');
        this.laserBeam.material.opacity = (isCocked ? 0.36 : 0.16) * mEase;
      }
    } else {
      this.laserBeam.visible = false;
      this.laserDot.visible = false;
    }
  }
}

import * as THREE from 'three';

/**
 * Builds the sunlit "Solstice Desert Observatory Gallery":
 * - Golden-hour shader sky dome with radiant sun disk
 * - Tiered travertine courtyard, carved firing parapet, terracotta colonnade arches
 * - Three target-range depth terraces with inlaid brass rails
 * - Slowly turning monumental brass astrolabe rings on the horizon
 * - Drifting sunlit dust motes
 */
export class WorldBuilder {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.astrolabeRings = [];
    this.dustPoints = null;
    this.sunLight = null;

    this._buildSkyDome();
    this._buildLighting();
    this._buildCourtyard();
    this._buildAstrolabeMonument();
    this._buildDustMotes();
  }

  _buildSkyDome() {
    const skyGeo = new THREE.SphereGeometry(140, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#2c5887') },
        uMidColor: { value: new THREE.Color('#8bb0c9') },
        uHorizonColor: { value: new THREE.Color('#f4d8b3') },
        uGroundColor: { value: new THREE.Color('#d3ae83') },
        uSunDir: { value: new THREE.Vector3(-0.38, 0.34, -0.86).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = dir.y;
          vec3 col;
          if (h < 0.0) {
            col = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.25, h));
          } else {
            vec3 lower = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
            col = mix(lower, uTopColor, smoothstep(0.22, 0.85, h));
          }
          // Warm golden-hour sun disc & atmospheric halo
          float sunAmt = max(dot(dir, uSunDir), 0.0);
          col += vec3(1.0, 0.82, 0.52) * pow(sunAmt, 14.0) * 0.42;
          col += vec3(1.0, 0.96, 0.84) * smoothstep(0.9965, 0.9992, sunAmt) * 0.95;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(sky);

    // Warm golden atmospheric distance fog
    this.scene.fog = new THREE.FogExp2('#e9cfb0', 0.0135);
  }

  _buildLighting() {
    // Sky-to-sandstone hemisphere bounce light
    const hemi = new THREE.HemisphereLight('#b9d6ef', '#c99768', 1.15);
    this.scene.add(hemi);

    // Primary golden-hour sunlight with crisp architectural shadows
    const sun = new THREE.DirectionalLight('#fff0d2', 2.45);
    sun.position.set(-18, 22, -24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 85;
    sun.shadow.camera.left = -26;
    sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -12;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    this.sunLight = sun;

    // Gentle warm front-right fill so the player's foreground 3D ceramic-brass hand gleams cleanly
    const handFill = new THREE.DirectionalLight('#ffeed6', 0.85);
    handFill.position.set(5, 6, 8);
    this.scene.add(handFill);
  }

  _buildCourtyard() {
    const travTex = this.textures.travertine.clone();
    travTex.needsUpdate = true;
    travTex.repeat.set(8, 12);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: travTex,
      roughness: 0.82,
      metalness: 0.04,
    });

    const columnStoneTex = this.textures.travertine.clone();
    columnStoneTex.needsUpdate = true;
    columnStoneTex.repeat.set(1.5, 3);
    const columnMat = new THREE.MeshStandardMaterial({
      map: columnStoneTex,
      roughness: 0.78,
      metalness: 0.05,
    });

    const terraMat = new THREE.MeshStandardMaterial({
      map: this.textures.terracotta,
      roughness: 0.74,
      metalness: 0.06,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      map: this.textures.brushedBrass,
      roughness: 0.30,
      metalness: 0.86,
    });

    const cobaltMat = new THREE.MeshStandardMaterial({
      color: '#254a6e',
      roughness: 0.55,
      metalness: 0.18,
    });

    // Main sunlit sandstone plaza floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(44, 1, 66), stoneMat);
    floor.position.set(0, -0.5, -24);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Outer desert floor extending to horizon
    const desert = new THREE.Mesh(
      new THREE.CircleGeometry(135, 48),
      new THREE.MeshStandardMaterial({ color: '#d6b489', roughness: 0.96, metalness: 0.0 })
    );
    desert.rotation.x = -Math.PI / 2;
    desert.position.y = -0.55;
    this.scene.add(desert);

    // Foreground firing parapet (grounds the player's first-person vantage point)
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(11, 1.08, 0.7), columnMat);
    parapet.position.set(0, 0.54, -2.5);
    parapet.castShadow = true;
    parapet.receiveShadow = true;
    this.scene.add(parapet);

    const parapetCap = new THREE.Mesh(new THREE.BoxGeometry(11.3, 0.1, 0.84), terraMat);
    parapetCap.position.set(0, 1.12, -2.5);
    parapetCap.castShadow = true;
    parapetCap.receiveShadow = true;
    this.scene.add(parapetCap);

    // Inlaid brass firing strip on parapet
    const brassStrip = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.03, 0.12), brassMat);
    brassStrip.position.set(0, 1.18, -2.5);
    this.scene.add(brassStrip);

    // Three target lane sandstone walls + brass sliding rails (Near, Mid, Far)
    const lanes = [
      { z: -11.5, width: 15, height: 1.05 },
      { z: -19.5, width: 20, height: 1.45 },
      { z: -28.5, width: 25, height: 1.95 },
    ];
    for (const lane of lanes) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(lane.width, lane.height, 0.85), columnMat);
      wall.position.set(0, lane.height / 2, lane.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);

      // Terracotta cornice strip
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(lane.width + 0.3, 0.16, 1.02), terraMat);
      cornice.position.set(0, lane.height + 0.06, lane.z);
      cornice.castShadow = true;
      cornice.receiveShadow = true;
      this.scene.add(cornice);

      // Brass kinetic target rail embedded on top
      const rail = new THREE.Mesh(new THREE.BoxGeometry(lane.width - 1.2, 0.08, 0.16), brassMat);
      rail.position.set(0, lane.height + 0.17, lane.z);
      this.scene.add(rail);
    }

    // Flanking terracotta & sandstone colonnades with rhythmic arches
    for (const side of [-1, 1]) {
      const colX = side * 12.2;
      // Continuous low gallery wall
      const sideBase = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.5, 42), columnMat);
      sideBase.position.set(colX, 0.75, -18);
      sideBase.castShadow = true;
      sideBase.receiveShadow = true;
      this.scene.add(sideBase);

      // Top entablature beam
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.75, 42), terraMat);
      beam.position.set(colX, 7.6, -18);
      beam.castShadow = true;
      beam.receiveShadow = true;
      this.scene.add(beam);

      const brassTrim = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 42), brassMat);
      brassTrim.position.set(colX, 7.18, -18);
      this.scene.add(brassTrim);

      // Columns along the gallery
      for (let z = -4; z >= -36; z -= 6.4) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 6.2, 16), columnMat);
        col.position.set(colX, 4.3, z);
        col.castShadow = true;
        col.receiveShadow = true;
        this.scene.add(col);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.36, 1.3), terraMat);
        cap.position.set(colX, 7.1, z);
        cap.castShadow = true;
        this.scene.add(cap);

        // Cobalt glazed tile inlay band near column base
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.24, 16), cobaltMat);
        band.position.set(colX, 1.68, z);
        this.scene.add(band);
      }
    }

    // Monumental far temple backdrop archway at Z = -40
    const backWallLeft = new THREE.Mesh(new THREE.BoxGeometry(9.5, 9.2, 1.6), columnMat);
    backWallLeft.position.set(-9.6, 4.6, -40);
    backWallLeft.castShadow = true;
    backWallLeft.receiveShadow = true;
    this.scene.add(backWallLeft);

    const backWallRight = new THREE.Mesh(new THREE.BoxGeometry(9.5, 9.2, 1.6), columnMat);
    backWallRight.position.set(9.6, 4.6, -40);
    backWallRight.castShadow = true;
    backWallRight.receiveShadow = true;
    this.scene.add(backWallRight);

    const archLintel = new THREE.Mesh(new THREE.BoxGeometry(28.8, 1.5, 2.0), terraMat);
    archLintel.position.set(0, 9.8, -40);
    archLintel.castShadow = true;
    this.scene.add(archLintel);

    // Decorative brass arch ring framing the distant sky & astrolabe
    const archRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.8, 0.22, 12, 48, Math.PI),
      brassMat
    );
    archRing.position.set(0, 4.4, -39.2);
    this.scene.add(archRing);

    // Inlaid courtyard floor sundial compass lines
    const compassOuter = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.38, 48),
      new THREE.MeshStandardMaterial({ color: '#c99335', roughness: 0.35, metalness: 0.75 })
    );
    compassOuter.rotation.x = -Math.PI / 2;
    compassOuter.position.set(0, 0.015, -15.5);
    this.scene.add(compassOuter);
  }

  _buildAstrolabeMonument() {
    const brassMat = new THREE.MeshStandardMaterial({
      map: this.textures.brushedBrass,
      roughness: 0.26,
      metalness: 0.88,
      emissive: '#3d2508',
      emissiveIntensity: 0.18,
    });

    const pivot = new THREE.Group();
    pivot.position.set(0, 9.2, -52);
    this.scene.add(pivot);

    const radii = [7.4, 5.6, 3.8];
    radii.forEach((r, idx) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.16 - idx * 0.02, 12, 64), brassMat);
      ring.rotation.set(idx * 0.6, idx * 0.8, 0);
      pivot.add(ring);
      this.astrolabeRings.push({
        mesh: ring,
        speedX: (idx % 2 === 0 ? 1 : -1) * (0.12 + idx * 0.06),
        speedY: (idx % 2 === 0 ? -1 : 1) * (0.16 + idx * 0.05),
      });
    });

    // Central golden sun orb
    const sunOrb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 2),
      new THREE.MeshStandardMaterial({
        color: '#ffdf8c',
        emissive: '#e89524',
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.7,
      })
    );
    pivot.add(sunOrb);
    this.astrolabeRings.push({ mesh: sunOrb, speedX: 0.25, speedY: 0.4 });
  }

  _buildDustMotes() {
    const count = 160;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = 0.8 + Math.random() * 9.5;
      positions[i * 3 + 2] = -3 - Math.random() * 34;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#ffefc4',
      size: 0.09,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  update(dt, elapsed) {
    for (const item of this.astrolabeRings) {
      item.mesh.rotation.x += item.speedX * dt;
      item.mesh.rotation.y += item.speedY * dt;
    }
    if (this.dustPoints) {
      this.dustPoints.position.y = Math.sin(elapsed * 0.35) * 0.25;
      this.dustPoints.position.x = Math.cos(elapsed * 0.22) * 0.35;
    }
  }
}

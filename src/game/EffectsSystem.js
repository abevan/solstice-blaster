import * as THREE from 'three';

/**
 * High-impact visual juice for Solstice:
 * - Blazing volumetric solar bolts with rapid travel streak
 * - Expanding shockwave rings on bullseyes & prism hits
 * - Shattering 3D ceramic & brass debris shards with gravity and courtyard floor bounce
 */
export class EffectsSystem {
  constructor(scene) {
    this.scene = scene;
    this.bolts = [];
    this.shards = [];
    this.rings = [];

    this._shardGeo = new THREE.TetrahedronGeometry(0.13, 0);
    this._sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.16);
    this._ringGeo = new THREE.RingGeometry(0.22, 0.34, 28);
  }

  /** Spawn a rapid glowing solar plasma bolt from muzzle to hit point */
  spawnBolt(startPos, endPos, color = '#ffe082') {
    const dir = new THREE.Vector3().subVectors(endPos, startPos);
    const totalLen = Math.max(0.5, dir.length());

    const geo = new THREE.CylinderGeometry(0.022, 0.014, 1, 8);
    geo.translate(0, 0.5, 0);
    geo.rotateX(Math.PI / 2);

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(startPos);
    mesh.lookAt(endPos);
    mesh.scale.set(1, 1, totalLen);
    this.scene.add(mesh);

    // Hot white inner filament
    const coreGeo = new THREE.CylinderGeometry(0.008, 0.006, 1, 6);
    coreGeo.translate(0, 0.5, 0);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    mesh.add(core);

    this.bolts.push({
      mesh,
      core,
      age: 0,
      life: 0.13,
    });
  }

  /** Spawn shattering ceramic/brass shards + golden spark burst at impact point */
  spawnImpactBurst(position, primaryColor = '#d45d34', isBullseye = false) {
    const shardCount = isBullseye ? 18 : 12;

    for (let i = 0; i < shardCount; i++) {
      const isSpark = i >= shardCount * 0.55;
      const mat = new THREE.MeshStandardMaterial({
        color: isSpark ? '#ffdf7d' : i % 3 === 0 ? '#f5efe4' : primaryColor,
        emissive: isSpark ? '#ff9d24' : '#000000',
        emissiveIntensity: isSpark ? 1.5 : 0,
        roughness: isSpark ? 0.2 : 0.6,
        metalness: isSpark ? 0.6 : 0.15,
      });

      const mesh = new THREE.Mesh(isSpark ? this._sparkGeo : this._shardGeo, mat);
      mesh.position.copy(position);
      const scale = isSpark ? 0.7 + Math.random() * 0.7 : 0.65 + Math.random() * 1.1;
      mesh.scale.setScalar(scale);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);

      const speed = (isBullseye ? 6.5 : 4.6) + Math.random() * 5.0;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.75;
      const vel = new THREE.Vector3(
        Math.cos(theta) * Math.sin(phi) * speed,
        Math.cos(phi) * speed * 0.85 + 2.2,
        Math.sin(theta) * Math.sin(phi) * speed + 1.8
      );

      this.shards.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        ),
        age: 0,
        life: 0.65 + Math.random() * 0.5,
      });
    }

    // Shockwave halo ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: isBullseye ? '#ffe896' : '#ffbd69',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isBullseye ? 0.92 : 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this._ringGeo, ringMat);
    ring.position.copy(position);
    ring.position.z += 0.12;
    this.scene.add(ring);

    this.rings.push({
      mesh: ring,
      age: 0,
      life: isBullseye ? 0.42 : 0.28,
      maxScale: isBullseye ? 4.8 : 2.8,
    });
  }

  /** Soft sandstone dust puff on missed shots hitting walls/floor */
  spawnMissPuff(position) {
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#f2dec0',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this._shardGeo, mat);
      mesh.position.copy(position);
      mesh.scale.setScalar(0.45);
      this.scene.add(mesh);

      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2.5,
        1.2 + Math.random() * 1.8,
        0.8 + Math.random() * 1.5
      );
      this.shards.push({
        mesh,
        vel,
        rotVel: new THREE.Vector3(4, 5, 3),
        age: 0,
        life: 0.38,
      });
    }
  }

  update(dt) {
    // Update solar bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      const t = b.age / b.life;
      if (t >= 1) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.material.dispose();
        b.core.geometry.dispose();
        b.core.material.dispose();
        this.bolts.splice(i, 1);
      } else {
        const fade = 1 - t;
        b.mesh.material.opacity = fade * 0.92;
        b.core.material.opacity = fade;
        b.mesh.scale.x = 0.6 + fade * 1.1;
        b.mesh.scale.y = 0.6 + fade * 1.1;
      }
    }

    // Update shattering debris shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.age += dt;
      const t = s.age / s.life;
      if (t >= 1) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        this.shards.splice(i, 1);
      } else {
        s.vel.y -= 15.5 * dt; // Gravity
        s.mesh.position.addScaledVector(s.vel, dt);
        if (s.mesh.position.y < 0.08) {
          s.mesh.position.y = 0.08;
          s.vel.y = Math.abs(s.vel.y) * 0.42;
          s.vel.x *= 0.72;
          s.vel.z *= 0.72;
        }
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        s.mesh.rotation.z += s.rotVel.z * dt;
        if (t > 0.65) {
          const shrink = 1 - (t - 0.65) / 0.35;
          s.mesh.scale.multiplyScalar(Math.max(0.01, Math.pow(shrink, dt * 6)));
        }
      }
    }

    // Update shockwave halo rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = r.age / r.life;
      if (t >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        r.mesh.scale.setScalar(0.5 + ease * r.maxScale);
        r.mesh.material.opacity = (1 - t) * 0.85;
      }
    }
  }
}

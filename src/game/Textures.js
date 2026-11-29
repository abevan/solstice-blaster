import * as THREE from 'three';

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/**
 * Generates procedural PBR CanvasTextures at startup so zero external texture files are needed
 * and every surface has tactile architectural grain, patina, or kiln variation.
 */
export function createGameTextures() {
  return {
    travertine: makeTravertineTexture(),
    terracotta: makeTerracottaTexture(),
    brushedBrass: makeBrushedBrassTexture(),
    ceramicIvory: makeCeramicIvoryTexture(),
    walnut: makeWalnutTexture(),
    targetDisc: makeTargetDiscTexture('#c9532b', '#f7f1e6', '#d89b32'),
    targetGlider: makeTargetDiscTexture('#264f78', '#f5efe4', '#e5b24c'),
    targetDecoy: makeTargetDecoyTexture(),
  };
}

function makeTravertineTexture() {
  const c = createCanvas(512, 512);
  const ctx = c.getContext('2d');

  // Warm limestone base
  ctx.fillStyle = '#e3d2b9';
  ctx.fillRect(0, 0, 512, 512);

  // Horizontal sedimentary veining
  for (let y = 0; y < 512; y += 2) {
    const wave = Math.sin(y * 0.045) * 8 + Math.sin(y * 0.13) * 4;
    const shade = 220 + Math.round(wave + (Math.random() - 0.5) * 10);
    ctx.fillStyle = `rgba(${shade}, ${shade - 18}, ${shade - 42}, 0.32)`;
    ctx.fillRect(0, y, 512, 2);
  }

  // Subtle ashlar stone block joints
  ctx.strokeStyle = 'rgba(130, 102, 70, 0.24)';
  ctx.lineWidth = 2;
  const rows = 4;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();

    const offset = (r % 2) * 128;
    for (let x = offset; x < 512; x += 256) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + rowH);
      ctx.stroke();
    }
  }

  // Travertine micro-pores
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 1 + Math.random() * 5;
    const h = 1 + Math.random() * 1.5;
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(125, 96, 65, 0.16)' : 'rgba(255, 249, 238, 0.22)';
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeTerracottaTexture() {
  const c = createCanvas(512, 512);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#c55b35';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle kiln-baked clay bands
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 16 + Math.random() * 48;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = Math.random() > 0.5;
    g.addColorStop(0, warm ? 'rgba(224, 128, 76, 0.16)' : 'rgba(142, 48, 22, 0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine sandy grain
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,228,200,0.12)' : 'rgba(84,26,12,0.14)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeBrushedBrassTexture() {
  const c = createCanvas(256, 256);
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#d8a649');
  grad.addColorStop(0.5, '#e8be6b');
  grad.addColorStop(1, '#c58f32');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Anisotropic horizontal brushed metal lines
  for (let y = 0; y < 256; y++) {
    const a = 0.04 + Math.random() * 0.09;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,244,210,${a})` : `rgba(110,74,18,${a})`;
    ctx.fillRect(0, y, 256, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeCeramicIvoryTexture() {
  const c = createCanvas(256, 256);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f2ece1';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(180,162,138,0.12)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // Subtle architectural panel seam accent
  ctx.strokeStyle = 'rgba(155, 130, 96, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(10, 10, 236, 236);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeWalnutTexture() {
  const c = createCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5a3a26';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 2) {
    const tone = Math.sin(x * 0.14) * 14 + (Math.random() - 0.5) * 12;
    ctx.fillStyle = `rgba(${86 + tone}, ${54 + tone * 0.6}, ${34 + tone * 0.4}, 0.45)`;
    ctx.fillRect(x, 0, 2, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeTargetDiscTexture(outerColor, ringColor, goldColor) {
  const c = createCanvas(512, 512);
  const ctx = c.getContext('2d');
  const cx = 256;
  const cy = 256;

  // Background fill
  ctx.fillStyle = outerColor;
  ctx.fillRect(0, 0, 512, 512);

  const rings = [
    { r: 248, color: '#243544' }, // dark slate rim
    { r: 234, color: outerColor },
    { r: 174, color: ringColor },
    { r: 122, color: outerColor },
    { r: 74, color: goldColor },
    { r: 44, color: '#fff4cf' },
  ];

  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.fillStyle = ring.color;
    ctx.fill();
  }

  // Decorative sundial radial ticks
  ctx.strokeStyle = 'rgba(36, 53, 68, 0.28)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 130, cy + Math.sin(a) * 130);
    ctx.lineTo(cx + Math.cos(a) * 168, cy + Math.sin(a) * 168);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeTargetDecoyTexture() {
  const c = createCanvas(512, 512);
  const ctx = c.getContext('2d');
  const cx = 256;
  const cy = 256;

  ctx.fillStyle = '#22262d';
  ctx.fillRect(0, 0, 512, 512);

  // Crimson hazard ring
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.strokeStyle = '#c43e34';
  ctx.lineWidth = 22;
  ctx.stroke();

  // Bold X emblem
  ctx.strokeStyle = '#e0574c';
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(156, 156);
  ctx.lineTo(356, 356);
  ctx.moveTo(356, 156);
  ctx.lineTo(156, 356);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

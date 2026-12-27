import type { SpatialMotionState } from '../../../core/spatialLighting.ts';

interface CrystalParticle {
  // Normalized world position inside [-1.35..1.35, -1.35..1.35, 0.25..2.8]
  x: number;
  y: number;
  z: number;
  // Base home offsets for gentle independent orbital drift
  vx: number;
  vy: number;
  vz: number;
  phaseA: number;
  phaseB: number;
  driftAmpX: number;
  driftAmpY: number;
  driftFreq: number;
  // Independent 3D tumble angles & rates
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  // Size & shape variant (0=octahedron, 1=elongated prism, 2=flat diamond shard)
  size: number;
  shape: 0 | 1 | 2;
  hueMix: number; // 0=cyan, 0.5=ice-white/violet, 1=magenta
  sparkleSeed: number;
  impulseX: number;
  impulseY: number;
  spinBoost: number;
}

interface DustSpeck {
  x: number;
  y: number;
  z: number;
  r: number;
  speedX: number;
  speedY: number;
  twinklePhase: number;
  twinkleRate: number;
  tint: 0 | 1 | 2; // cyan, white, violet
}

interface Shockwave {
  x: number; // screen px
  y: number;
  r: number;
  life: number;
  maxR: number;
}

// Deterministic PRNG so crystal swarm always feels balanced & rich on mount
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Precomputed 3D polyhedron geometry definitions (vertices + triangular faces)
const OCTA_VERTS: Array<[number, number, number]> = [
  [0, 1.0, 0],
  [0, -1.0, 0],
  [0.72, 0, 0],
  [-0.72, 0, 0],
  [0, 0, 0.72],
  [0, 0, -0.72],
];
const OCTA_FACES: Array<[number, number, number]> = [
  [0, 4, 2],
  [0, 2, 5],
  [0, 5, 3],
  [0, 3, 4],
  [1, 2, 4],
  [1, 5, 2],
  [1, 3, 5],
  [1, 4, 3],
];

const PRISM_VERTS: Array<[number, number, number]> = [
  [0, 1.55, 0],
  [0, -1.55, 0],
  [0.48, 0.42, 0],
  [-0.48, 0.42, 0],
  [0, 0.42, 0.48],
  [0, 0.42, -0.48],
  [0.48, -0.42, 0],
  [-0.48, -0.42, 0],
  [0, -0.42, 0.48],
  [0, -0.42, -0.48],
];
const PRISM_FACES: Array<[number, number, number]> = [
  [0, 4, 2],
  [0, 2, 5],
  [0, 5, 3],
  [0, 3, 4],
  [4, 8, 6],
  [4, 6, 2],
  [2, 6, 9],
  [2, 9, 5],
  [5, 9, 7],
  [5, 7, 3],
  [3, 7, 8],
  [3, 8, 4],
  [1, 6, 8],
  [1, 9, 6],
  [1, 7, 9],
  [1, 8, 7],
];

const SHARD_VERTS: Array<[number, number, number]> = [
  [0, 1.32, 0],
  [0.64, 0.14, 0.08],
  [0, -0.95, 0.24],
  [-0.58, 0.08, -0.06],
  [0, 0.06, -0.42],
  [0, 0.08, 0.44],
];
const SHARD_FACES: Array<[number, number, number]> = [
  [0, 5, 1],
  [0, 1, 4],
  [0, 4, 3],
  [0, 3, 5],
  [2, 1, 5],
  [2, 4, 1],
  [2, 3, 4],
  [2, 5, 3],
];

const SHAPES = [
  { verts: OCTA_VERTS, faces: OCTA_FACES },
  { verts: PRISM_VERTS, faces: PRISM_FACES },
  { verts: SHARD_VERTS, faces: SHARD_FACES },
];

export interface LiveWorldRenderer {
  updateAndDraw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    elapsed: number,
    motion: Readonly<SpatialMotionState>,
    isDark: boolean,
    animated: boolean
  ): number; // returns dynamic world light flash intensity [0..1]
  onPulse(nx: number, ny: number, width: number, height: number): void;
  onDrag?(nx: number, ny: number, width: number, height: number): void;
}

export function createCrystalSwarmWorld(lowPower = false): LiveWorldRenderer {
  const rng = makeRng(20261225);
  const crystalCount = lowPower ? 210 : 340;
  const dustCount = lowPower ? 150 : 260;

  const crystals: CrystalParticle[] = [];
  for (let i = 0; i < crystalCount; i += 1) {
    // Rich dense swarm of VERY small 3D faceted prisms & diamond shards across deep layers
    const zRand = Math.pow(rng(), 0.72);
    const z = 0.42 + zRand * 2.5;
    const sizeBase = 0.0085 + rng() * 0.0175;
    const size = i % 14 === 0 ? sizeBase * 1.42 : sizeBase;
    crystals.push({
      x: (rng() - 0.5) * 2.55,
      y: (rng() - 0.5) * 2.85,
      z,
      vx: (rng() - 0.5) * 0.045,
      vy: (rng() - 0.5) * 0.055 - 0.012,
      vz: (rng() - 0.5) * 0.035,
      phaseA: rng() * Math.PI * 2,
      phaseB: rng() * Math.PI * 2,
      driftAmpX: 0.03 + rng() * 0.075,
      driftAmpY: 0.03 + rng() * 0.085,
      driftFreq: 0.25 + rng() * 0.65,
      rx: rng() * Math.PI * 2,
      ry: rng() * Math.PI * 2,
      rz: rng() * Math.PI * 2,
      vrx: (rng() - 0.5) * 1.35,
      vry: (rng() - 0.5) * 1.55,
      vrz: (rng() - 0.5) * 0.85,
      size,
      shape: (i % 3) as 0 | 1 | 2,
      hueMix: rng(),
      sparkleSeed: rng() * 100,
      impulseX: 0,
      impulseY: 0,
      spinBoost: 0,
    });
  }

  const dust: DustSpeck[] = [];
  for (let i = 0; i < dustCount; i += 1) {
    dust.push({
      x: (rng() - 0.5) * 2.4,
      y: (rng() - 0.5) * 2.4,
      z: 0.4 + rng() * 2.4,
      r: 0.55 + rng() * 1.65,
      speedX: (rng() - 0.5) * 0.035,
      speedY: (rng() - 0.5) * 0.042 - 0.008,
      twinklePhase: rng() * Math.PI * 2,
      twinkleRate: 1.4 + rng() * 3.4,
      tint: (i % 3) as 0 | 1 | 2,
    });
  }

  const shockwaves: Shockwave[] = [];
  let flash = 0;

  // Scratch buffer for transformed vertices (zero GC churn per frame)
  const tvx = new Float32Array(12);
  const tvy = new Float32Array(12);
  const tvz = new Float32Array(12);
  const psx = new Float32Array(12);
  const psy = new Float32Array(12);

  function applyImpulseAt(nx: number, ny: number, strength: number): void {
    const worldX = nx * 0.9;
    const worldY = ny * 1.05;
    for (let i = 0; i < crystals.length; i += 1) {
      const c = crystals[i];
      const dx = c.x - worldX;
      const dy = c.y - worldY;
      const d2 = dx * dx + dy * dy + 0.08;
      if (d2 < 0.72) {
        const f = (strength / d2) * 0.055;
        const len = Math.sqrt(d2);
        c.impulseX += (dx / len) * f;
        c.impulseY += (dy / len) * f;
        c.spinBoost = Math.min(8, c.spinBoost + f * 7.5);
      }
    }
  }

  return {
    onPulse(nx, ny, width, height) {
      applyImpulseAt(nx, ny, 1.35);
      shockwaves.push({
        x: (nx * 0.5 + 0.5) * width,
        y: (ny * 0.5 + 0.5) * height,
        r: 6,
        life: 1.0,
        maxR: Math.max(width, height) * 0.34,
      });
      if (shockwaves.length > 5) shockwaves.shift();
      flash = Math.max(flash, 0.85);
    },

    onDrag(nx, ny) {
      applyImpulseAt(nx, ny, 0.36);
      flash = Math.max(flash, 0.25);
    },

    updateAndDraw(ctx, width, height, dt, elapsed, motion, isDark, animated) {
      const safeDt = animated ? Math.min(0.05, Math.max(0.001, dt)) : 0;
      flash *= Math.exp(-Math.max(0.008, dt) * 2.8);

      const minDim = Math.min(width, height);
      const focal = minDim * 0.95;
      const cx = width * 0.5;
      const cy = height * 0.5;

      // Real phone-tilt / pointer camera angles (pronounced 3D parallax!)
      const camYaw = motion.x * 0.42 + (animated ? Math.sin(elapsed * 0.14) * 0.08 : 0);
      const camPitch = motion.y * 0.34 + (animated ? Math.cos(elapsed * 0.11) * 0.06 : 0);
      const camShiftX = -motion.x * 0.42;
      const camShiftY = -motion.y * 0.36;

      // 1. Deep cosmic atmospheric background with living colored light orbs
      const bg = ctx.createLinearGradient(0, 0, width, height);
      if (isDark) {
        bg.addColorStop(0, '#040818');
        bg.addColorStop(0.45, '#090b24');
        bg.addColorStop(1, '#130824');
      } else {
        bg.addColorStop(0, '#d8e8ff');
        bg.addColorStop(0.5, '#e6e4ff');
        bg.addColorStop(1, '#f3e1fb');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Living colored volumetric light nebulae following phone tilt + independent orbit
      const l1x = width * (0.26 + motion.x * 0.28 + Math.sin(elapsed * 0.32) * 0.14);
      const l1y = height * (0.28 + motion.y * 0.22 + Math.cos(elapsed * 0.24) * 0.12);
      const g1 = ctx.createRadialGradient(l1x, l1y, 0, l1x, l1y, minDim * 1.25);
      if (isDark) {
        g1.addColorStop(0, `rgba(56, 189, 248, ${0.36 + flash * 0.2})`);
        g1.addColorStop(0.42, 'rgba(37, 99, 235, 0.16)');
        g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        g1.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
        g1.addColorStop(0.55, 'rgba(125, 211, 252, 0.12)');
        g1.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const l2x = width * (0.76 - motion.x * 0.26 + Math.cos(elapsed * 0.27) * 0.14);
      const l2y = height * (0.72 - motion.y * 0.22 + Math.sin(elapsed * 0.36) * 0.12);
      const g2 = ctx.createRadialGradient(l2x, l2y, 0, l2x, l2y, minDim * 1.15);
      if (isDark) {
        g2.addColorStop(0, `rgba(217, 70, 239, ${0.32 + flash * 0.18})`);
        g2.addColorStop(0.45, 'rgba(126, 34, 206, 0.14)');
        g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        g2.addColorStop(0, 'rgba(217, 70, 239, 0.22)');
        g2.addColorStop(0.55, 'rgba(192, 132, 252, 0.10)');
        g2.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // Subtle third emerald-teal depth pocket for rich multi-color atmosphere
      const l3x = width * (0.52 + Math.sin(elapsed * 0.19) * 0.28 + motion.x * 0.12);
      const l3y = height * (0.82 + Math.cos(elapsed * 0.21) * 0.1);
      const g3 = ctx.createRadialGradient(l3x, l3y, 0, l3x, l3y, minDim * 0.85);
      g3.addColorStop(0, isDark ? 'rgba(45, 212, 191, 0.14)' : 'rgba(45, 212, 191, 0.16)');
      g3.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g3;
      ctx.fillRect(0, 0, width, height);

      // Key light vectors driven by phone tilt + independent slow orbits
      const L1x = Math.sin(elapsed * 0.55) * 0.45 + motion.x * 0.85;
      const L1y = -0.55 + Math.cos(elapsed * 0.38) * 0.25 + motion.y * 0.65;
      const L1z = 0.72;
      const l1Len = Math.hypot(L1x, L1y, L1z) || 1;
      const lx1 = L1x / l1Len;
      const ly1 = L1y / l1Len;
      const lz1 = L1z / l1Len;

      const L2x = -0.6 - motion.x * 0.55;
      const L2y = 0.52 - motion.y * 0.45;
      const L2z = 0.62;
      const l2Len = Math.hypot(L2x, L2y, L2z) || 1;
      const lx2 = L2x / l2Len;
      const ly2 = L2y / l2Len;
      const lz2 = L2z / l2Len;

      const cosY = Math.cos(camYaw);
      const sinY = Math.sin(camYaw);
      const cosP = Math.cos(camPitch);
      const sinP = Math.sin(camPitch);

      // 2. Micro stardust field (independent twinkling & drifting parallax specks)
      for (let i = 0; i < dust.length; i += 1) {
        const d = dust[i];
        if (animated) {
          d.x += (d.speedX + motion.velX * 0.04) * safeDt;
          d.y += (d.speedY + motion.velY * 0.04) * safeDt;
          if (d.x > 1.35) d.x = -1.35;
          if (d.x < -1.35) d.x = 1.35;
          if (d.y > 1.35) d.y = -1.35;
          if (d.y < -1.35) d.y = 1.35;
        }
        const px = d.x + camShiftX / (d.z * 1.15);
        const py = d.y + camShiftY / (d.z * 1.15);
        const sx = cx + (px / d.z) * focal;
        const sy = cy + (py / d.z) * focal;
        if (sx < -4 || sx > width + 4 || sy < -4 || sy > height + 4) continue;

        const tw = 0.42 + 0.58 * Math.sin(elapsed * d.twinkleRate + d.twinklePhase);
        const alpha = (0.28 + 0.58 * (1 - d.z / 3.0)) * tw * (isDark ? 1 : 0.65);
        const rr = (d.r / (0.65 + d.z * 0.55)) * (1 + flash * 0.25);

        if (d.tint === 0) {
          ctx.fillStyle = isDark
            ? `rgba(125, 211, 252, ${alpha.toFixed(2)})`
            : `rgba(14, 116, 144, ${alpha.toFixed(2)})`;
        } else if (d.tint === 1) {
          ctx.fillStyle = isDark
            ? `rgba(248, 250, 252, ${alpha.toFixed(2)})`
            : `rgba(79, 70, 229, ${alpha.toFixed(2)})`;
        } else {
          ctx.fillStyle = isDark
            ? `rgba(232, 121, 249, ${alpha.toFixed(2)})`
            : `rgba(162, 28, 175, ${alpha.toFixed(2)})`;
        }
        ctx.beginPath();
        ctx.arc(sx, sy, rr, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Update crystals (independent drift + gentle orbit + impulse decay)
      for (let i = 0; i < crystals.length; i += 1) {
        const c = crystals[i];
        if (animated) {
          c.x += (c.vx + c.impulseX + motion.velX * 0.028) * safeDt;
          c.y += (c.vy + c.impulseY + motion.velY * 0.028) * safeDt;
          c.z += c.vz * safeDt;

          // Wrap smoothly inside infinite 3D volume
          if (c.x > 1.38) c.x = -1.38;
          if (c.x < -1.38) c.x = 1.38;
          if (c.y > 1.52) c.y = -1.52;
          if (c.y < -1.52) c.y = 1.52;
          if (c.z > 2.85) c.z = 0.45;
          if (c.z < 0.45) c.z = 2.85;

          const spinMult = 1 + c.spinBoost;
          c.rx += c.vrx * spinMult * safeDt;
          c.ry += c.vry * spinMult * safeDt;
          c.rz += c.vrz * spinMult * safeDt;

          const damp = Math.exp(-safeDt * 3.1);
          c.impulseX *= damp;
          c.impulseY *= damp;
          c.spinBoost *= Math.exp(-safeDt * 2.4);
        }
      }

      // Sort back-to-front by depth for true crisp 3D occlusion
      crystals.sort((a, b) => b.z - a.z);

      // 4. Render every single tiny 3D faceted crystal with real per-face lighting!
      let brightGlints = 0;
      for (let i = 0; i < crystals.length; i += 1) {
        const c = crystals[i];
        const shape = SHAPES[c.shape];

        // Multi-axis independent organic bobbing + camera parallax rotation
        const ox = c.x + Math.sin(elapsed * c.driftFreq + c.phaseA) * c.driftAmpX;
        const oy = c.y + Math.cos(elapsed * c.driftFreq * 0.87 + c.phaseB) * c.driftAmpY;
        const oz = c.z;

        // World camera shift + subtle 3D yaw/pitch rotation around scene center
        const wx = ox + camShiftX * 0.55;
        const wy = oy + camShiftY * 0.55;
        const wz = oz - 1.55;

        const rzx = wx * cosY - wz * sinY;
        const rzz = wx * sinY + wz * cosY;
        const rzy = wy * cosP - rzz * sinP;
        const rzFinal = wy * sinP + rzz * cosP + 1.65;

        if (rzFinal < 0.25) continue;

        const screenCx = cx + (rzx / rzFinal) * focal;
        const screenCy = cy + (rzy / rzFinal) * focal;
        const projScale = (c.size * focal) / rzFinal;

        // Cull offscreen tiny crystals quickly
        if (
          screenCx < -projScale * 2.5 ||
          screenCx > width + projScale * 2.5 ||
          screenCy < -projScale * 2.5 ||
          screenCy > height + projScale * 2.5
        ) {
          continue;
        }

        // Depth fog factor (0 far -> 1 near)
        const depthFade = Math.max(0.14, Math.min(1, 1 - (rzFinal - 0.35) / 2.65));

        // Subtle glowing aura behind sharp foreground crystals
        if (projScale > 5.5 && i % 3 === 0) {
          const glowR = projScale * 2.7;
          const aura = ctx.createRadialGradient(screenCx, screenCy, 0, screenCx, screenCy, glowR);
          const auraAlpha = (0.14 + flash * 0.14) * depthFade;
          if (c.hueMix < 0.5) {
            aura.addColorStop(0, `rgba(56, 189, 248, ${auraAlpha.toFixed(2)})`);
          } else {
            aura.addColorStop(0, `rgba(217, 70, 239, ${auraAlpha.toFixed(2)})`);
          }
          aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = aura;
          ctx.fillRect(screenCx - glowR, screenCy - glowR, glowR * 2, glowR * 2);
        }

        // Rotate local polyhedron vertices
        const cxr = Math.cos(c.rx);
        const sxr = Math.sin(c.rx);
        const cyr = Math.cos(c.ry);
        const syr = Math.sin(c.ry);
        const czr = Math.cos(c.rz);
        const szr = Math.sin(c.rz);

        const verts = shape.verts;
        for (let v = 0; v < verts.length; v += 1) {
          const vx0 = verts[v][0];
          const vy0 = verts[v][1];
          const vz0 = verts[v][2];
          // Rotate X
          const y1 = vy0 * cxr - vz0 * sxr;
          const z1 = vy0 * sxr + vz0 * cxr;
          // Rotate Y
          const x2 = vx0 * cyr + z1 * syr;
          const z2 = -vx0 * syr + z1 * cyr;
          // Rotate Z
          const x3 = x2 * czr - y1 * szr;
          const y3 = x2 * szr + y1 * czr;

          tvx[v] = x3;
          tvy[v] = y3;
          tvz[v] = z2;

          // Mini perspective per-vertex for true 3D diamond foreshortening
          const persp = 1 / Math.max(0.45, 1 + z2 * 0.14);
          psx[v] = screenCx + x3 * projScale * persp;
          psy[v] = screenCy + y3 * projScale * persp;
        }

        // Base crystal hue interpolated between electric cyan, prism sapphire, and magenta
        const baseR = isDark
          ? Math.round(32 + c.hueMix * 175)
          : Math.round(52 + c.hueMix * 145);
        const baseG = isDark
          ? Math.round(135 - c.hueMix * 55)
          : Math.round(145 - c.hueMix * 62);
        const baseB = isDark
          ? Math.round(235 - c.hueMix * 12)
          : Math.round(225 - c.hueMix * 18);

        const faces = shape.faces;
        for (let f = 0; f < faces.length; f += 1) {
          const a = faces[f][0];
          const b = faces[f][1];
          const d = faces[f][2];

          const ax = tvx[b] - tvx[a];
          const ay = tvy[b] - tvy[a];
          const az = tvz[b] - tvz[a];
          const bx = tvx[d] - tvx[a];
          const by = tvy[d] - tvy[a];
          const bz = tvz[d] - tvz[a];

          // Face normal via cross product
          const nx = ay * bz - az * by;
          const ny = az * bx - ax * bz;
          const nz = ax * by - ay * bx;

          // Back-face cull (viewer faces +Z toward screen)
          if (nz <= 0) continue;

          const nLen = Math.hypot(nx, ny, nz) || 1;
          const unx = nx / nLen;
          const uny = ny / nLen;
          const unz = nz / nLen;

          const diff1 = Math.max(0, unx * lx1 + uny * ly1 + unz * lz1);
          const diff2 = Math.max(0, unx * lx2 + uny * ly2 + unz * lz2);

          // Blinn-Phong specular glint off half-vector toward camera (0,0,1)
          const hx = lx1;
          const hy = ly1;
          const hz = lz1 + 1;
          const hLen = Math.hypot(hx, hy, hz) || 1;
          const spec = Math.pow(
            Math.max(0, (unx * hx + uny * hy + unz * hz) / hLen),
            18
          );

          // Fresnel crystalline edge gleam
          const fresnel = Math.pow(1 - Math.max(0, unz), 2.1);

          let r = baseR * (0.28 + diff1 * 0.65) + 56 * diff2 * 0.35 + 230 * spec * (0.7 + flash * 0.5) + 190 * fresnel * 0.38;
          let g = baseG * (0.28 + diff1 * 0.65) + 189 * diff2 * 0.25 + 245 * spec * (0.7 + flash * 0.5) + 230 * fresnel * 0.35;
          let bl = baseB * (0.34 + diff1 * 0.68) + 248 * diff2 * 0.40 + 255 * spec * (0.7 + flash * 0.5) + 255 * fresnel * 0.45;

          if (!isDark) {
            r = Math.min(255, r * 0.88 + 42);
            g = Math.min(255, g * 0.88 + 42);
            bl = Math.min(255, bl * 0.92 + 38);
          }

          const alpha = (0.48 + 0.46 * depthFade) * (isDark ? 0.96 : 0.78);
          ctx.fillStyle = `rgba(${Math.min(255, Math.round(r))},${Math.min(255, Math.round(g))},${Math.min(255, Math.round(bl))},${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(psx[a], psy[a]);
          ctx.lineTo(psx[b], psy[b]);
          ctx.lineTo(psx[d], psy[d]);
          ctx.closePath();
          ctx.fill();

          // Sharp crystal facet specular edge highlight
          if (fresnel > 0.32 || spec > 0.35) {
            ctx.strokeStyle = `rgba(255, 255, 255, ${((spec * 0.85 + fresnel * 0.26) * depthFade).toFixed(2)})`;
            ctx.lineWidth = Math.max(0.45, projScale * 0.045);
            ctx.stroke();
          }

          // Starburst glint sparkle when a facet directly hits the key light!
          if (spec > 0.72 && depthFade > 0.38 && brightGlints < 18) {
            brightGlints += 1;
            const gr = Math.max(3.2, projScale * 1.15);
            const gAlpha = (spec - 0.6) * 2.3 * depthFade;
            ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(0.95, gAlpha).toFixed(2)})`;
            ctx.lineWidth = 1.05;
            ctx.beginPath();
            ctx.moveTo(screenCx - gr, screenCy);
            ctx.lineTo(screenCx + gr, screenCy);
            ctx.moveTo(screenCx, screenCy - gr);
            ctx.lineTo(screenCx, screenCy + gr);
            ctx.stroke();
          }
        }
      }

      // 5. Expanding touch shockwave rings
      for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
        const sw = shockwaves[i];
        sw.life -= Math.max(0.012, dt) * 1.65;
        sw.r += (sw.maxR - sw.r) * Math.min(1, Math.max(0.012, dt) * 4.2);
        if (sw.life <= 0.02) {
          shockwaves.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(125, 211, 252, ${(sw.life * 0.55).toFixed(2)})`;
        ctx.lineWidth = 1.8 * sw.life + 0.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Soft edge vignette keeps floating UI super readable
      const vig = ctx.createRadialGradient(
        cx,
        cy * 0.92,
        minDim * 0.28,
        cx,
        cy,
        Math.max(width, height) * 0.78
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, isDark ? 'rgba(2, 6, 20, 0.42)' : 'rgba(148, 163, 184, 0.20)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      return Math.min(1, flash + brightGlints * 0.04);
    },
  };
}

// 分形高度场生成与三角网格构建。
// 主要算法：菱形-正方形中点位移、Perlin fBm、脊状分形，以及岛屿掩膜。

import { Perlin2D, mulberry32, hashSeed } from './noise.js';
import { clamp, smoothstep } from './math.js';

export const WORLD_SIZE = 100;
export const DEFAULT_WATER_LEVEL = 0.205;

function normalizeField(field) {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < field.length; i++) {
    if (field[i] < min) min = field[i];
    if (field[i] > max) max = field[i];
  }
  const span = max - min || 1;
  for (let i = 0; i < field.length; i++) {
    field[i] = (field[i] - min) / span;
  }
  return { min, max };
}

// 菱形-正方形算法。size 必须为 2^n + 1。
export function diamondSquare(size, seed, roughness = 0.56) {
  const n = size - 1;
  const field = new Float32Array(size * size);
  const random = mulberry32(seed);
  field[0] = random();
  field[n] = random();
  field[n * size] = random();
  field[n * size + n] = random();

  let step = n;
  let amplitude = 0.62;
  while (step > 1) {
    const half = step >> 1;

    // Diamond：由正方形四角生成中心点。
    for (let z = half; z < n; z += step) {
      for (let x = half; x < n; x += step) {
        const a = field[(z - half) * size + (x - half)];
        const b = field[(z - half) * size + (x + half)];
        const c = field[(z + half) * size + (x - half)];
        const d = field[(z + half) * size + (x + half)];
        field[z * size + x] = (a + b + c + d) * 0.25 + (random() * 2 - 1) * amplitude;
      }
    }

    // Square：由相邻菱形中心生成边中点，边界处只平均有效邻点。
    for (let z = 0; z <= n; z += half) {
      for (let x = 0; x <= n; x += half) {
        if (((x / half) + (z / half)) % 2 === 0) continue;
        let sum = 0;
        let count = 0;
        if (x >= half) { sum += field[z * size + x - half]; count++; }
        if (x + half <= n) { sum += field[z * size + x + half]; count++; }
        if (z >= half) { sum += field[(z - half) * size + x]; count++; }
        if (z + half <= n) { sum += field[(z + half) * size + x]; count++; }
        field[z * size + x] = sum / count + (random() * 2 - 1) * amplitude;
      }
    }

    amplitude *= Math.pow(0.5, roughness);
    step = half;
  }
  return field;
}

function fractalField(size, seed, octaves, persistence, lacunarity) {
  const perlin = new Perlin2D(seed ^ 0x9e3779b9);
  const ridged = new Perlin2D(seed ^ 0x85ebca6b);
  const field = new Float32Array(size * size);
  const n = size - 1;
  const offset = ((seed % 997) / 997) * 31.7;

  for (let z = 0; z <= n; z++) {
    for (let x = 0; x <= n; x++) {
      const nx = (x / n) * 2 - 1;
      const nz = (z / n) * 2 - 1;
      // 域扭曲让山脉走向更自然，避免噪声呈现规则的方向性。
      const wx = perlin.noise(nx * 1.35 + 5.2 + offset, nz * 1.35 - 3.7);
      const wz = perlin.noise(nx * 1.35 - 8.1, nz * 1.35 + 2.4 + offset);
      const base = perlin.fbm(
        nx * 2.15 + wx * 0.42 + offset,
        nz * 2.15 + wz * 0.42,
        octaves,
        persistence,
        lacunarity
      );
      const ridge = ridged.ridged(
        nx * 1.65 + 11.3,
        nz * 1.65 - 7.9,
        Math.max(3, octaves - 1),
        persistence,
        lacunarity
      );
      field[z * size + x] = clamp(base * 0.5 + 0.5, 0, 1) * 0.86 + ridge * 0.14;
    }
  }
  return field;
}

function smoothField(field, size, passes = 2) {
  let source = field;
  let target = new Float32Array(field.length);
  for (let pass = 0; pass < passes; pass++) {
    for (let z = 0; z < size; z++) {
      const zm = Math.max(0, z - 1);
      const zp = Math.min(size - 1, z + 1);
      for (let x = 0; x < size; x++) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(size - 1, x + 1);
        const center = source[z * size + x] * 4;
        const axial =
          source[z * size + xm] + source[z * size + xp] +
          source[zm * size + x] + source[zp * size + x];
        const diagonal =
          source[zm * size + xm] + source[zm * size + xp] +
          source[zp * size + xm] + source[zp * size + xp];
        target[z * size + x] = (center + axial * 2 + diagonal) / 16;
      }
    }
    const swap = source;
    source = target;
    target = swap;
  }
  return source;
}

function applyIslandMask(field, size, strength = 1) {
  const n = size - 1;
  for (let z = 0; z <= n; z++) {
    for (let x = 0; x <= n; x++) {
      const nx = (x / n) * 2 - 1;
      const nz = (z / n) * 2 - 1;
      const radius = Math.sqrt(nx * nx * 0.94 + nz * nz * 1.06);
      const mask = 1 - smoothstep(0.69, 1.01, radius);
      const idx = z * size + x;
      field[idx] = field[idx] * (1 - strength + strength * mask) + 0.045 * (1 - mask);
    }
  }
}

export function generateHeightField(options = {}) {
  const started = performance.now();
  const {
    size = 257,
    seed = 20261102,
    algorithm = 'hybrid',
    octaves = 6,
    persistence = 0.51,
    lacunarity = 2.03,
    roughness = 0.56,
  } = options;

  if (!Number.isSafeInteger(size) || size < 3 || size > 1025 || ((size - 1) & (size - 2)) !== 0) {
    throw new Error('地形尺寸必须为 3 到 1025 之间的 2^n + 1');
  }

  const seedValue = typeof seed === 'string' ? hashSeed(seed) : seed >>> 0;
  let field;
  if (algorithm === 'diamond') {
    field = diamondSquare(size, seedValue, roughness);
  } else if (algorithm === 'fbm') {
    field = fractalField(size, seedValue, octaves, persistence, lacunarity);
  } else {
    const base = diamondSquare(size, seedValue, roughness);
    const detail = fractalField(size, seedValue, octaves, persistence, lacunarity);
    field = new Float32Array(size * size);
    for (let i = 0; i < field.length; i++) {
      field[i] = base[i] * 0.72 + detail[i] * 0.28;
    }
  }

  field = smoothField(field, size, 1);
  applyIslandMask(field, size, algorithm === 'fbm' ? 0.92 : 1.0);
  normalizeField(field);

  // 轻微的高度对比增强，让河谷与山脊的层次更清楚。
  for (let i = 0; i < field.length; i++) {
    field[i] = Math.pow(clamp(field[i], 0, 1), 1.14);
  }
  normalizeField(field);

  let sum = 0;
  let water = 0;
  for (let i = 0; i < field.length; i++) {
    sum += field[i];
    if (field[i] < DEFAULT_WATER_LEVEL) water++;
  }

  const elapsed = performance.now() - started;
  return {
    size,
    field,
    seed: seedValue,
    algorithm,
    octaves,
    persistence,
    lacunarity,
    roughness,
    mean: sum / field.length,
    waterCoverage: water / field.length,
    generateMs: elapsed,
  };
}

export function buildTerrainMesh(heightField, heightScale = 18) {
  const { size, field } = heightField;
  const n = size - 1;
  const cell = WORLD_SIZE / n;
  const vertexCount = size * size;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const heights = new Float32Array(vertexCount);

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const i = z * size + x;
      const h = field[i];
      positions[i * 3] = (x / n - 0.5) * WORLD_SIZE;
      positions[i * 3 + 1] = h * heightScale;
      positions[i * 3 + 2] = (z / n - 0.5) * WORLD_SIZE;
      heights[i] = h;

      const xl = Math.max(0, x - 1);
      const xr = Math.min(n, x + 1);
      const zl = Math.max(0, z - 1);
      const zr = Math.min(n, z + 1);
      const dx = (field[z * size + xr] - field[z * size + xl]) / ((xr - xl) * cell);
      const dz = (field[zr * size + x] - field[zl * size + x]) / ((zr - zl) * cell);
      const nx = -dx * heightScale;
      const ny = 1;
      const nz = -dz * heightScale;
      const inv = 1 / Math.hypot(nx, ny, nz);
      normals[i * 3] = nx * inv;
      normals[i * 3 + 1] = ny * inv;
      normals[i * 3 + 2] = nz * inv;
    }
  }

  const indices = new Uint32Array(n * n * 6);
  let p = 0;
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const a = z * size + x;
      const b = a + 1;
      const c = a + size;
      const d = c + 1;
      // 逆时针绕序，面法线朝上。
      indices[p++] = a; indices[p++] = c; indices[p++] = b;
      indices[p++] = b; indices[p++] = c; indices[p++] = d;
    }
  }

  const lineCount = 2 * n * (n + 1);
  const lineIndices = new Uint32Array(lineCount * 2);
  p = 0;
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const i = z * size + x;
      if (x < n) { lineIndices[p++] = i; lineIndices[p++] = i + 1; }
      if (z < n) { lineIndices[p++] = i; lineIndices[p++] = i + size; }
    }
  }

  return {
    positions,
    normals,
    heights,
    indices,
    lineIndices,
    vertexCount,
    triangleCount: n * n * 2,
    lineCount,
    size,
    heightScale,
    worldSize: WORLD_SIZE,
  };
}

// 应用入口：组织高度场生成、网格上传、渲染循环与控制台交互。

import { TerrainRenderer, LIGHT_PRESETS } from './renderer.js';
import { OrbitCamera } from './camera.js';
import { TerrainUI } from './ui.js';
import { drawMinimap } from './minimap.js';
import {
  generateHeightField,
  buildTerrainMesh,
  DEFAULT_WATER_LEVEL,
} from './terrain.js';
import { clamp } from './math.js';

const state = {
  seed: 20261102,
  algorithm: 'hybrid',
  resolution: 257,
  octaves: 6,
  persistence: 0.51,
  lacunarity: 2.03,
  roughness: 0.56,
  heightScale: 17,
  waterLevel: DEFAULT_WATER_LEVEL,
  wireframe: false,
  contour: false,
  autoRotate: true,
  light: 'dawn',
  view: 'overview',
};

function applyQuery() {
  const query = new URLSearchParams(window.location.search);
  const number = (name, fallback) => {
    if (!query.has(name)) return fallback;
    const raw = query.get(name);
    if (raw === null || raw.trim() === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  };
  if (query.has('seed')) state.seed = query.get('seed') || state.seed;
  if (['hybrid', 'diamond', 'fbm'].includes(query.get('algorithm'))) {
    state.algorithm = query.get('algorithm');
  }
  state.resolution = [129, 257, 513].includes(number('res', 0))
    ? number('res', 257) : state.resolution;
  state.octaves = clamp(number('octaves', state.octaves), 3, 8);
  state.persistence = clamp(number('persistence', state.persistence), 0.3, 0.72);
  state.lacunarity = clamp(number('lacunarity', state.lacunarity), 1.6, 2.8);
  state.roughness = clamp(number('roughness', state.roughness), 0.42, 0.72);
  state.heightScale = clamp(number('height', state.heightScale), 8, 30);
  state.waterLevel = clamp(number('water', state.waterLevel), 0.08, 0.42);
  state.wireframe = query.get('wire') === '1';
  state.contour = query.get('contour') === '1';
  state.autoRotate = query.get('auto') !== '0';
  if (LIGHT_PRESETS[query.get('light')]) state.light = query.get('light');
  if (['overview', 'close', 'water', 'top'].includes(query.get('view'))) {
    state.view = query.get('view');
  }
  if (query.get('ui') === '0') document.body.classList.add('hide-ui');
}

applyQuery();

const canvas = document.getElementById('gl');
let renderer;
let camera;
try {
  renderer = new TerrainRenderer(canvas);
  camera = new OrbitCamera(canvas);
  camera.setPreset(state.view);
} catch (error) {
  const errorBox = document.getElementById('error');
  const errorText = document.getElementById('errorText');
  if (errorBox && errorText) {
    errorBox.hidden = false;
    errorText.textContent = String(error.message || error);
  }
  document.body.classList.add('ready');
  throw error;
}

let currentField = null;
let currentMesh = null;
let rebuildTimer = 0;
let lastStats = null;

function rebuild() {
  window.clearTimeout(rebuildTimer);
  const started = performance.now();
  const field = generateHeightField({
    size: state.resolution,
    seed: state.seed,
    algorithm: state.algorithm,
    octaves: state.octaves,
    persistence: state.persistence,
    lacunarity: state.lacunarity,
    roughness: state.roughness,
  });
  const mesh = buildTerrainMesh(field, state.heightScale);
  renderer.setTerrain(mesh);
  currentField = field;
  currentMesh = mesh;

  const total = performance.now() - started;
  lastStats = {
    triangles: mesh.triangleCount,
    vertices: mesh.vertexCount,
    generateMs: total,
    waterCoverage: field.waterCoverage,
  };
  ui.updateStats(lastStats);
  drawMinimap(
    document.getElementById('minimap'),
    field.field,
    field.size,
    state.waterLevel,
    camera.target
  );
  document.body.classList.add('ready');
}

function scheduleRebuild(delay = 140) {
  window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(rebuild, delay);
}

const handlers = {
  onChange(key) {
    if (key === 'waterLevel') {
      if (currentField) {
        drawMinimap(
          document.getElementById('minimap'),
          currentField.field,
          currentField.size,
          state.waterLevel,
          camera.target
        );
      }
      return;
    }
    if (key === 'heightScale') scheduleRebuild(120);
    else scheduleRebuild(160);
  },
  onGenerate() {
    scheduleRebuild(20);
  },
  onDisplay() {},
  onView(name) {
    camera.setPreset(name);
  },
  onDownload() {
    renderer.render({ camera, state, time: performance.now() / 1000 });
    canvas.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `fractal-terrain-${state.seed}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    }, 'image/png');
  },
};

const ui = new TerrainUI(state, handlers);
ui.sync(state);

function resize() {
  renderer.resize(canvas.clientWidth, canvas.clientHeight, Math.min(window.devicePixelRatio || 1, 2));
}
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(canvas);
resize();
rebuild();

let lastTime = performance.now();
let fpsWindow = 0;
let fpsFrames = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  if (state.autoRotate) camera.autoRotate(dt);
  renderer.render({ camera, state, time: now / 1000 });

  fpsWindow += dt;
  fpsFrames++;
  if (fpsWindow >= 0.55) {
    ui.updateFps(fpsFrames / fpsWindow);
    fpsWindow = 0;
    fpsFrames = 0;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 方便调试与自动化截图。
window.__terrain = {
  state,
  camera,
  renderer,
  rebuild,
  get field() { return currentField; },
  get mesh() { return currentMesh; },
  get stats() { return lastStats; },
};

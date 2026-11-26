// 轨道相机：支持左键旋转、右键/Shift 平移、滚轮缩放和自动环绕。

import { clamp, mat4LookAt, v3add, v3cross, v3normalize, v3scale, vec3 } from './math.js';

const PRESETS = {
  overview: { yaw: 0.92, pitch: 0.47, distance: 132, target: [0, 6.8, 0] },
  close: { yaw: 2.28, pitch: 0.31, distance: 78, target: [-2, 6.2, 4] },
  top: { yaw: 0.42, pitch: 1.34, distance: 142, target: [0, 2.0, 0] },
  water: { yaw: 1.16, pitch: 0.15, distance: 76, target: [0, 4.5, 2] },
};

export class OrbitCamera {
  constructor(canvas) {
    this.canvas = canvas;
    this.fov = 43;
    this.yaw = PRESETS.overview.yaw;
    this.pitch = PRESETS.overview.pitch;
    this.distance = PRESETS.overview.distance;
    this.target = vec3(...PRESETS.overview.target);
    this.dragging = false;
    this.panning = false;
    this.lastX = 0;
    this.lastY = 0;
    this.bindEvents();
  }

  bindEvents() {
    const canvas = this.canvas;
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      this.dragging = true;
      this.panning = event.button === 2 || event.shiftKey;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.dragging) return;
      const dx = event.clientX - this.lastX;
      const dy = event.clientY - this.lastY;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      if (this.panning) {
        this.pan(dx, dy);
      } else {
        this.yaw -= dx * 0.0052;
        this.pitch = clamp(this.pitch + dy * 0.0042, 0.06, 1.46);
      }
    });
    const end = (event) => {
      this.dragging = false;
      this.panning = false;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.distance = clamp(this.distance * Math.exp(event.deltaY * 0.0011), 32, 270);
    }, { passive: false });
  }

  pan(dx, dy) {
    const forward = v3normalize(vec3(
      this.target[0] - this.eye()[0],
      this.target[1] - this.eye()[1],
      this.target[2] - this.eye()[2]
    ));
    const right = v3normalize(v3cross(forward, vec3(0, 1, 0)));
    const up = v3normalize(v3cross(right, forward));
    const scale = this.distance * 0.0016;
    const move = v3add(v3scale(right, -dx * scale), v3scale(up, dy * scale));
    this.target = v3add(this.target, move);
    this.target[1] = clamp(this.target[1], -2, 24);
  }

  eye() {
    const cp = Math.cos(this.pitch);
    return vec3(
      this.target[0] + Math.sin(this.yaw) * cp * this.distance,
      this.target[1] + Math.sin(this.pitch) * this.distance,
      this.target[2] + Math.cos(this.yaw) * cp * this.distance
    );
  }

  viewMatrix() {
    return mat4LookAt(this.eye(), this.target, vec3(0, 1, 0));
  }

  setPreset(name) {
    const preset = PRESETS[name] || PRESETS.overview;
    this.yaw = preset.yaw;
    this.pitch = preset.pitch;
    this.distance = preset.distance;
    this.target = vec3(...preset.target);
  }

  autoRotate(dt) {
    this.yaw += dt * 0.075;
  }
}

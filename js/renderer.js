// WebGL2 渲染器：阴影贴图、天空、地形、水面、等高线与线框覆盖层。

import {
  mat4LookAt,
  mat4Multiply,
  mat4Ortho,
  mat4Perspective,
  mat4Invert,
  v3normalize,
  v3scale,
  v3add,
  vec3,
} from './math.js';
import {
  skyVertex,
  skyFragment,
  terrainVertex,
  terrainFragment,
  depthVertex,
  depthFragment,
  waterVertex,
  waterFragment,
  wireVertex,
  wireFragment,
} from './shaders.js';

export const LIGHT_PRESETS = {
  dawn: {
    label: '晨光',
    sunDir: [0.80, 0.38, 0.28],
    sunColor: [1.0, 0.83, 0.61],
    zenith: [0.16, 0.35, 0.55],
    horizon: [0.87, 0.82, 0.74],
    fog: [0.64, 0.71, 0.74],
  },
  noon: {
    label: '正午',
    sunDir: [0.55, 0.78, 0.22],
    sunColor: [1.0, 0.97, 0.87],
    zenith: [0.17, 0.42, 0.72],
    horizon: [0.73, 0.85, 0.93],
    fog: [0.75, 0.84, 0.90],
  },
  dusk: {
    label: '黄昏',
    sunDir: [0.86, 0.15, 0.18],
    sunColor: [1.0, 0.50, 0.30],
    zenith: [0.12, 0.15, 0.29],
    horizon: [0.92, 0.51, 0.36],
    fog: [0.57, 0.41, 0.38],
  },
};

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`着色器编译失败：${log}`);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`着色器链接失败：${log}`);
  }
  return program;
}

function getUniforms(gl, program) {
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name);
  }
  return uniforms;
}

export class TerrainRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!this.gl) throw new Error('当前浏览器不支持 WebGL2');

    const gl = this.gl;
    this.programs = {
      sky: createProgram(gl, skyVertex, skyFragment),
      terrain: createProgram(gl, terrainVertex, terrainFragment),
      depth: createProgram(gl, depthVertex, depthFragment),
      water: createProgram(gl, waterVertex, waterFragment),
      wire: createProgram(gl, wireVertex, wireFragment),
    };
    this.uniforms = {};
    for (const [name, program] of Object.entries(this.programs)) {
      this.uniforms[name] = getUniforms(gl, program);
    }

    this.shadowSize = 2048;
    this.shadowEnabled = this.createShadowTarget();
    this.createSky();
    this.createWater();
    this.terrain = null;
    this.width = 1;
    this.height = 1;
    this.light = LIGHT_PRESETS.dawn;
    this.lightVP = mat4Ortho(-1, 1, -1, 1, 0.1, 10);
  }

  createShadowTarget() {
    const gl = this.gl;
    const depthTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depthTexture);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24,
      this.shadowSize, this.shadowSize, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTexture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.shadowTexture = depthTexture;
    this.shadowFbo = fbo;
    return ok;
  }

  createSky() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.skyVao = vao;
  }

  createWater() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1200, 0, -1200,
        1200, 0, -1200,
        -1200, 0, 1200,
        1200, 0, 1200,
      ]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.waterVao = vao;
  }

  setTerrain(mesh) {
    const gl = this.gl;
    this.terrain = mesh;

    if (this.terrainVao) gl.deleteVertexArray(this.terrainVao);
    if (this.lineVao) gl.deleteVertexArray(this.lineVao);
    if (this.terrainVbo) gl.deleteBuffer(this.terrainVbo);
    if (this.normalVbo) gl.deleteBuffer(this.normalVbo);
    if (this.heightVbo) gl.deleteBuffer(this.heightVbo);
    if (this.terrainIbo) gl.deleteBuffer(this.terrainIbo);
    if (this.lineIbo) gl.deleteBuffer(this.lineIbo);

    this.terrainVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

    this.normalVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalVbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);

    this.heightVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.heightVbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.heights, gl.STATIC_DRAW);

    this.terrainIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    this.terrainVao = gl.createVertexArray();
    gl.bindVertexArray(this.terrainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.heightVbo);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIbo);
    gl.bindVertexArray(null);

    this.lineIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.lineIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.lineIndices, gl.STATIC_DRAW);

    this.lineVao = gl.createVertexArray();
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.lineIbo);
    gl.bindVertexArray(null);

    this.updateLightMatrix(LIGHT_PRESETS.dawn, mesh.heightScale);
  }

  updateLightMatrix(light, heightScale = 18) {
    this.light = light;
    const dir = v3normalize(vec3(...light.sunDir));
    const center = vec3(0, heightScale * 0.28, 0);
    const eye = v3add(center, v3scale(dir, 170));
    const view = mat4LookAt(eye, center, vec3(0, 1, 0));
    const proj = mat4Ortho(-72, 72, -72, 72, 1, 330);
    this.lightVP = mat4Multiply(proj, view);
  }

  resize(width, height, dpr) {
    const gl = this.gl;
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.width = w;
    this.height = h;
    gl.viewport(0, 0, w, h);
  }

  render(scene) {
    const gl = this.gl;
    const { camera, state, time } = scene;
    if (!this.terrain) return;

    const aspect = this.width / this.height;
    const view = camera.viewMatrix();
    const proj = mat4Perspective((camera.fov * Math.PI) / 180, aspect, 0.5, 1800);
    const viewProj = mat4Multiply(proj, view);
    const invViewProj = mat4Invert(viewProj);
    const light = LIGHT_PRESETS[state.light] || LIGHT_PRESETS.dawn;
    this.updateLightMatrix(light, this.terrain.heightScale);
    const waterY = state.waterLevel * this.terrain.heightScale;

    if (this.shadowEnabled) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(4.0, 8.0);
      gl.useProgram(this.programs.depth);
      gl.uniformMatrix4fv(this.uniforms.depth.uLightVP, false, this.lightVP);
      gl.bindVertexArray(this.terrainVao);
      gl.drawElements(gl.TRIANGLES, this.terrain.indices.length, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(light.fog[0], light.fog[1], light.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 天空：全屏三角形，关闭深度写入。
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(this.programs.sky);
    const su = this.uniforms.sky;
    gl.uniformMatrix4fv(su.uInvViewProj, false, invViewProj);
    gl.uniform3fv(su.uCameraPos, camera.eye());
    gl.uniform3fv(su.uSunDir, v3normalize(vec3(...light.sunDir)));
    gl.uniform3fv(su.uSunColor, new Float32Array(light.sunColor));
    gl.uniform3fv(su.uZenith, new Float32Array(light.zenith));
    gl.uniform3fv(su.uHorizon, new Float32Array(light.horizon));
    gl.uniform1f(su.uTime, time);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);

    // 地形主通道。
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(this.programs.terrain);
    const tu = this.uniforms.terrain;
    gl.uniformMatrix4fv(tu.uViewProj, false, viewProj);
    gl.uniformMatrix4fv(tu.uLightVP, false, this.lightVP);
    gl.uniform3fv(tu.uSunDir, v3normalize(vec3(...light.sunDir)));
    gl.uniform3fv(tu.uSunColor, new Float32Array(light.sunColor));
    gl.uniform3fv(tu.uSkyColor, new Float32Array(light.zenith));
    gl.uniform3fv(tu.uFogColor, new Float32Array(light.fog));
    gl.uniform3fv(tu.uCameraPos, camera.eye());
    gl.uniform1f(tu.uWaterLevel, state.waterLevel);
    gl.uniform1f(tu.uContour, state.contour ? 1 : 0);
    gl.uniform1f(tu.uWireMode, state.wireframe ? 1 : 0);
    gl.uniform1f(tu.uShadowEnabled, this.shadowEnabled ? 1 : 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.uniform1i(tu.uShadowMap, 1);
    gl.bindVertexArray(this.terrainVao);
    gl.drawElements(gl.TRIANGLES, this.terrain.indices.length, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);

    // 水面：透明混合，不写深度。
    if (!state.wireframe) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.programs.water);
      const wu = this.uniforms.water;
      gl.uniformMatrix4fv(wu.uViewProj, false, viewProj);
      gl.uniform1f(wu.uWaterY, waterY);
      gl.uniform1f(wu.uTime, time);
      gl.uniform3fv(wu.uCameraPos, camera.eye());
      gl.uniform3fv(wu.uSunDir, v3normalize(vec3(...light.sunDir)));
      gl.uniform3fv(wu.uSunColor, new Float32Array(light.sunColor));
      gl.uniform3fv(wu.uSkyColor, new Float32Array(light.zenith));
      gl.uniform3fv(wu.uFogColor, new Float32Array(light.fog));
      gl.bindVertexArray(this.waterVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // 线框覆盖层。
    if (state.wireframe) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.programs.wire);
      gl.uniformMatrix4fv(this.uniforms.wire.uViewProj, false, viewProj);
      gl.uniform3fv(this.uniforms.wire.uColor, new Float32Array([0.96, 0.92, 0.78]));
      gl.bindVertexArray(this.lineVao);
      gl.drawElements(gl.LINES, this.terrain.lineIndices.length, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}

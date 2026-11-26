// GLSL ES 3.00 着色器源码。所有光照、雾、水面与等高线均在 GPU 端完成。

export const skyVertex = `#version 300 es
layout(location = 0) in vec2 aPosition;
out vec2 vUV;
void main() {
  vUV = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

export const skyFragment = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;

uniform mat4 uInvViewProj;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uTime;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmCloud(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += valueNoise(p) * amp;
    p = p * 2.03 + 11.7;
    amp *= 0.5;
  }
  return sum;
}

void main() {
  vec4 ray = uInvViewProj * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(ray.xyz / ray.w - uCameraPos);

  float h = clamp(dir.y, 0.0, 1.0);
  vec3 color = mix(uHorizon, uZenith, pow(h, 0.52));
  color = mix(color, uHorizon * 1.06, smoothstep(0.16, 0.0, abs(dir.y)) * 0.75);

  float sunDot = max(dot(dir, uSunDir), 0.0);
  color += uSunColor * pow(sunDot, 900.0) * 3.2;
  color += uSunColor * pow(sunDot, 18.0) * 0.22;

  if (dir.y > 0.015) {
    vec2 cloudUV = dir.xz / (dir.y + 0.12) * 1.15;
    cloudUV += vec2(uTime * 0.0035, uTime * 0.0012);
    float cloud = fbmCloud(cloudUV * 1.3);
    cloud = smoothstep(0.48, 0.72, cloud);
    float horizonFade = smoothstep(0.0, 0.24, dir.y);
    color = mix(color, vec3(0.96, 0.95, 0.92), cloud * horizonFade * 0.34);
  }

  fragColor = vec4(color, 1.0);
}`;

export const terrainVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aHeight;

uniform mat4 uViewProj;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNormal;
out float vHeight;
out vec4 vShadowCoord;

void main() {
  vWorldPos = aPosition;
  vNormal = aNormal;
  vHeight = aHeight;
  vShadowCoord = uLightVP * vec4(aPosition + aNormal * 0.22, 1.0);
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}`;

export const terrainFragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;

in vec3 vWorldPos;
in vec3 vNormal;
in float vHeight;
in vec4 vShadowCoord;
out vec4 fragColor;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uFogColor;
uniform vec3 uCameraPos;
uniform float uWaterLevel;
uniform float uContour;
uniform float uWireMode;
uniform float uShadowEnabled;
uniform sampler2DShadow uShadowMap;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float shadowFactor(vec4 sc) {
  if (uShadowEnabled < 0.5) return 1.0;
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.z > 1.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float bias = 0.0034;
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(uShadowMap, vec3(p.xy + vec2(x, y) * texel, p.z - bias));
    }
  }
  return sum / 9.0;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 detailN = normalize(vec3(
    sin(vWorldPos.x * 1.37 + vWorldPos.z * 0.71),
    3.2,
    cos(vWorldPos.z * 1.19 - vWorldPos.x * 0.63)
  ));
  N = normalize(N + detailN * 0.055);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCameraPos - vWorldPos);
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float h = vHeight;
  if (h < uWaterLevel - 0.003) discard;

  vec3 sand = vec3(0.78, 0.69, 0.49);
  vec3 grass = vec3(0.33, 0.51, 0.27);
  vec3 forest = vec3(0.16, 0.34, 0.18);
  vec3 rock = vec3(0.47, 0.43, 0.37);
  vec3 snow = vec3(0.91, 0.92, 0.89);

  vec3 albedo = mix(sand, grass, smoothstep(0.205, 0.30, h));
  albedo = mix(albedo, forest, smoothstep(0.34, 0.56, h));
  albedo = mix(albedo, rock, smoothstep(0.66, 0.78, h));
  albedo = mix(albedo, snow, smoothstep(0.84, 0.91, h));
  albedo = mix(albedo, rock * 1.02, smoothstep(0.40, 0.72, slope) * 0.62);

  float grain = hash21(floor(vWorldPos.xz * 1.7));
  albedo *= 0.94 + grain * 0.12;
  float wet = 1.0 - smoothstep(0.0, 0.028, abs(h - uWaterLevel));
  albedo *= 1.0 - wet * 0.22;

  float shadow = shadowFactor(vShadowCoord);
  float ndl = max(dot(N, L), 0.0);
  vec3 ambient = mix(vec3(0.18, 0.21, 0.22), uSkyColor * 0.88, 0.55 + 0.45 * N.y);
  vec3 diffuse = uSunColor * ndl * shadow * 1.34;
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 44.0) * 0.14 * shadow * smoothstep(0.35, 0.8, N.y);

  vec3 color = albedo * (ambient + diffuse) + vec3(spec);
  color = mix(color, vec3(dot(color, vec3(0.299, 0.587, 0.114))), uWireMode * 0.72);
  color = mix(color, vec3(0.72, 0.69, 0.61), uWireMode * 0.16);

  if (uContour > 0.5) {
    float c = h * 25.0;
    float w = fwidth(c);
    float line = 1.0 - smoothstep(0.0, 1.25 * w + 0.012, abs(fract(c + 0.5) - 0.5));
    color = mix(color, vec3(0.06, 0.07, 0.06), line * 0.5);
  }

  float dist = length(uCameraPos - vWorldPos);
  float fog = 1.0 - exp(-dist * 0.00125);
  color = mix(color, uFogColor, clamp(fog, 0.0, 0.68));

  fragColor = vec4(color, 1.0);
}`;

export const depthVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * vec4(aPosition, 1.0);
}`;

export const depthFragment = `#version 300 es
precision highp float;
out vec4 fragColor;
void main() { fragColor = vec4(1.0); }`;

export const waterVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
uniform mat4 uViewProj;
uniform float uWaterY;
out vec3 vWorldPos;
void main() {
  vec3 p = vec3(aPosition.x, uWaterY, aPosition.z);
  vWorldPos = p;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const waterFragment = `#version 300 es
precision highp float;
in vec3 vWorldPos;
out vec4 fragColor;

uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;

void main() {
  vec2 p = vWorldPos.xz;
  float t = uTime;

  // 三组不同方向、不同波长的正弦波叠加，构造细碎的水面法线。
  float dx =
    cos(p.x * 0.72 + t * 1.15) * 0.34 * 0.72 +
    cos((p.x * 0.55 + p.y * 0.85) * 0.63 + t * 1.45) * 0.24 * 0.63 +
    cos(p.x * 1.55 - t * 1.9) * 0.12 * 1.55;
  float dz =
    cos(p.y * 0.66 - t * 0.92) * 0.30 * 0.66 +
    cos((p.x * 0.85 + p.y * 0.55) * 0.58 + t * 1.25) * 0.22 * 0.58 +
    cos(p.y * 1.42 + t * 1.7) * 0.10 * 1.42;
  vec3 N = normalize(vec3(-dx * 0.20, 1.0, -dz * 0.20));

  vec3 V = normalize(uCameraPos - vWorldPos);
  float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 deep = vec3(0.032, 0.145, 0.19);
  vec3 shallow = vec3(0.09, 0.33, 0.35);
  vec3 color = mix(deep, shallow, 0.32);
  color = mix(color, uFogColor * 1.06, clamp(fresnel * 0.72, 0.0, 0.52));

  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 360.0);
  color += uSunColor * spec * 0.45;
  color *= 0.97 + 0.03 * sin(p.x * 0.09 + p.y * 0.13 + t * 0.4);

  float dist = length(uCameraPos - vWorldPos);
  float fog = 1.0 - exp(-dist * 0.0014);
  color = mix(color, uFogColor, clamp(fog, 0.0, 0.55));

  fragColor = vec4(color, 0.985);
}`;

export const wireVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
uniform mat4 uViewProj;
void main() {
  vec4 p = uViewProj * vec4(aPosition, 1.0);
  p.z -= 0.0007 * p.w;
  gl_Position = p;
}`;

export const wireFragment = `#version 300 es
precision highp float;
out vec4 fragColor;
uniform vec3 uColor;
void main() { fragColor = vec4(uColor, 0.52); }`;

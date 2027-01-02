const CLOTH_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uVP;

out vec3 vWorldPos;
out vec3 vNorm;
out vec2 vUv;

void main() {
  vWorldPos = aPos;
  vNorm = aNorm;
  vUv = aUv;
  gl_Position = uVP * vec4(aPos, 1.0);
}
`;

const CLOTH_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNorm;
in vec2 vUv;

uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uBaseColor;
uniform float uFloorY;

out vec4 outColor;

void main() {
  vec3 N = normalize(vNorm);
  if (!gl_FrontFacing) N = -N;

  vec3 L = normalize(uLightDir);
  vec3 V = normalize(uCamPos - vWorldPos);

  float wrap = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.24;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.16;

  float weave = 0.94 + 0.06 * sin(vUv.x * 220.0) * sin(vUv.y * 220.0);
  float hemi = mix(0.28, 0.52, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  float ao = clamp((vWorldPos.y - uFloorY) * 0.16 + 0.72, 0.72, 1.0);

  vec3 col = uBaseColor * weave * (hemi + wrap * 0.78) * ao;
  col += vec3(0.95, 0.92, 0.88) * spec;
  col += vec3(0.45, 0.62, 0.85) * rim;

  float dist = length(uCamPos - vWorldPos);
  float fog = smoothstep(14.0, 38.0, dist);
  col = mix(col, vec3(0.055, 0.063, 0.078), fog);

  outColor = vec4(col, 1.0);
}
`;

const WIRE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
uniform mat4 uVP;

void main() {
  gl_Position = uVP * vec4(aPos, 1.0);
}
`;

const WIRE_FS = `#version 300 es
precision highp float;

out vec4 outColor;

void main() {
  outColor = vec4(0.78, 0.84, 0.92, 0.32);
}
`;

const SPHERE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;

uniform mat4 uVP;
uniform vec3 uCenter;
uniform float uRadius;

out vec3 vWorldPos;
out vec3 vNorm;

void main() {
  vec3 wp = uCenter + aPos * uRadius;
  vWorldPos = wp;
  vNorm = aNorm;
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

const SPHERE_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNorm;

uniform vec3 uCamPos;
uniform vec3 uLightDir;

out vec4 outColor;

void main() {
  vec3 N = normalize(vNorm);
  vec3 L = normalize(uLightDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  float diff = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 48.0) * 0.65;
  vec3 col = vec3(0.16, 0.20, 0.26) * (0.32 + diff * 0.78) + vec3(0.92, 0.95, 1.0) * spec;
  outColor = vec4(col, 1.0);
}
`;

const FLOOR_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
uniform mat4 uVP;
out vec3 vWorldPos;

void main() {
  vWorldPos = aPos;
  gl_Position = uVP * vec4(aPos, 1.0);
}
`;

const FLOOR_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
uniform vec3 uBallPos;
uniform float uBallRadius;
uniform float uBallEnabled;

out vec4 outColor;

void main() {
  vec2 g = abs(fract(vWorldPos.xz * 0.8) - 0.5);
  float line = smoothstep(0.47, 0.495, max(g.x, g.y));
  vec3 col = mix(vec3(0.055, 0.063, 0.078), vec3(0.13, 0.15, 0.19), line * 0.55);

  float dCenter = length(vWorldPos.xz);
  float shadow = smoothstep(4.2, 0.4, dCenter) * 0.34;
  if (uBallEnabled > 0.5) {
    float db = length(vWorldPos.xz - uBallPos.xz);
    shadow = max(shadow, smoothstep(uBallRadius * 2.2, uBallRadius * 0.35, db) * 0.45);
  }
  col *= (1.0 - shadow);

  float fade = smoothstep(3.0, 20.0, length(vWorldPos.xz));
  col = mix(col, vec3(0.055, 0.063, 0.078), fade);
  outColor = vec4(col, 1.0);
}
`;

const PIN_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
uniform mat4 uVP;

void main() {
  gl_Position = uVP * vec4(aPos, 1.0);
  gl_PointSize = 6.0;
}
`;

const PIN_FS = `#version 300 es
precision highp float;

out vec4 outColor;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  outColor = vec4(0.84, 0.87, 0.92, 1.0);
}
`;
// Shaders del árbol. Todo lo que antes se recalculaba en JavaScript cuadro a cuadro
// (luces, estrella, texto, fuegos, nieve…) ahora lo calcula la placa de video.

const DEFS = /* glsl */`
#define TOP 112.0
#define BASE_F 16.0
#define RMAX 44.0
#define TIERS 7.0
#define TAU 6.28318530718
#define PI 3.14159265359
`;

// ---------- partículas de luz (aditivas) ----------
export const GLOW_COMMON = DEFS + /* glsl */`
uniform float uSize, uMaxPt;
varying vec3 vColor; varying float vAlpha;
float coneR(float y){ return RMAX * max(0.0, 1.0 - (y - BASE_F) / (TOP - BASE_F)); }
float skirtR(float y){
  if (y < BASE_F) return 0.0;
  float h = (TOP - BASE_F) / TIERS, k = (y - BASE_F) / h, f = fract(k), yb = BASE_F + floor(k) * h;
  return coneR(yb) * (1.08 - 0.42 * f) + 2.0;
}
void place(vec3 p, float s, float a){
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dz = -mv.z;
  gl_PointSize = clamp(uSize * s / max(dz, 0.01), 0.5, uMaxPt);
  vAlpha = a * smoothstep(2.0, 10.0, dz);
  if (vAlpha <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // fuera de pantalla: no gasta nada
}
`;

export const FS_GLOW = /* glsl */`
varying vec3 vColor; varying float vAlpha;
void main(){
  vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
  float a = pow(1.0 - d * 2.0, 1.7) + 0.5 * pow(1.0 - d * 2.0, 6.0);
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}`;

export const VS_SKYSTARS = DEFS + /* glsl */`
attribute vec3 aCol; attribute vec3 aSPS; // tamaño, fase, velocidad del titileo
uniform float uTime, uDPR;
varying vec3 vColor; varying float vAlpha;
void main(){
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSPS.x * uDPR;
  vColor = aCol; vAlpha = 0.35 + 0.3 * sin(uTime * aSPS.z + aSPS.y);
}`;

export const VS_SNOW = GLOW_COMMON + /* glsl */`
attribute vec2 aSA; attribute vec2 aVP; // tamaño/alfa, velocidad/fase
uniform float uTime;
void main(){
  vec3 p = position;
  p.y = mod(position.y - aVP.x * uTime, 220.0);
  p.x += sin(uTime * 0.6 + aVP.y) * 2.5;
  vColor = vec3(0.9);
  place(p, aSA.x, aSA.y);
}`;

export const VS_LIGHTS = GLOW_COMMON + /* glsl */`
attribute vec3 aCol; attribute vec2 aBP; // tamaño base, fase
uniform float uTime, uFront, uWaveT;
void main(){
  float on = smoothstep(position.y + 2.0, position.y + 6.0, uFront);
  float ch = 0.55 + 0.45 * sin(uTime * 2.2 + aBP.y);
  float wt = uTime - uWaveT;
  float wy = mix(-10.0, TOP + 10.0, wt / 2.6);
  float wb = (wt > 0.0 && wt < 2.8) ? exp(-((position.y - wy) / 7.0) * ((position.y - wy) / 7.0)) : 0.0;
  vColor = aCol;
  place(position, aBP.x * (1.0 + wb * 2.2), on * (ch + wb * 3.5));
}`;

export const VS_STAR = GLOW_COMMON + /* glsl */`
attribute vec3 aCol; attribute vec2 aSP; // tamaño, fase
uniform float uTime, uStarY, uK, uAng, uAlpha;
void main(){
  float ca = cos(uAng), sa = sin(uAng);
  vec3 l = vec3(position.x, position.y + 0.08, position.z) * uK;
  vec3 p = vec3(l.x * ca + l.z * sa, uStarY + l.y, -l.x * sa + l.z * ca);
  vColor = aCol;
  place(p, aSP.x * (1.0 + 0.25 * sin(uTime * 3.0 + aSP.y)), uAlpha);
}`;

export const VS_TEXT = GLOW_COMMON + /* glsl */`
attribute vec3 aCol; attribute vec2 aTgt; attribute vec3 aVel; attribute vec2 aIP; // retardo, fase
uniform float uTime, uBt, uStarY, uTxA, uWW;
uniform vec3 uC, uRX, uUY;
void main(){
  vec3 T = uC + uRX * (aTgt.x / 0.9 * uWW) + uUY * (aTgt.y / 0.9 * uWW);
  float t = clamp(uBt - 0.6 - aIP.x * 0.9, 0.0, 9.0);
  float k = smoothstep(0.6, 3.2, t);
  float burst = (1.0 - exp(-t * 2.2)) * 0.9;
  vec3 from = vec3(aVel.x * burst, uStarY + aVel.y * burst, aVel.z * burst); // sale disparada desde la estrella
  vColor = aCol;
  place(mix(from, T, k), 2.1 + (1.0 - k) * 1.2, step(0.0001, t) * (1.1 + 0.35 * sin(uTime * 4.0 + aIP.y)) * uTxA);
}`;

export const VS_FIREWORK = GLOW_COMMON + /* glsl */`
attribute vec3 aCol; attribute vec3 aVel; attribute vec2 aTL; // inicio, vida
uniform float uTime;
void main(){
  float t = uTime - aTL.x;
  if (t < 0.0 || t > aTL.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vAlpha = 0.0; vColor = vec3(0.0); return; }
  float dr = (1.0 - exp(-t * 1.6)) / 1.6;
  vec3 p = position + aVel * dr - vec3(0.0, 2.5 * t * t, 0.0);
  float l = 1.0 - t / aTL.y;
  vColor = aCol;
  place(p, 1.8 + l * 1.8, l * (0.6 + 0.4 * l) * 1.5);
}`;

export const VS_SWIRL = GLOW_COMMON + /* glsl */`
attribute vec3 aCol; attribute float aOff;
uniform float uSt, uStarY;
void main(){
  float k = clamp(uSt / 4.2 - aOff * 0.35, 0.0, 1.0), y = k * (uStarY - 2.0);
  float R = (y < BASE_F ? 18.0 : skirtR(min(y, TOP)) + 7.0) * (1.0 - 0.25 * k), a = k * 5.0 * TAU + aOff * 2.0;
  float alive = step(0.0001, k) * step(k, 0.9999);
  vColor = aCol;
  place(vec3(cos(a) * R, y, sin(a) * R), 1.6 + aOff * 1.6, alive * sin(k * PI) * 1.2 * (1.0 - smoothstep(4.6, 5.2, uSt)));
}`;

export const VS_SHOOT = GLOW_COMMON + /* glsl */`
attribute vec3 aCol; attribute float aI;
uniform vec3 uA, uB; uniform float uK;
void main(){
  float kk = clamp(uK - aI * 0.0032, 0.0, 1.0), fi = aI / 90.0;
  vColor = aCol;
  place(mix(uA, uB, kk), aI < 4.0 ? 4.0 : 2.8 * (1.0 - fi), 1.7 * (1.0 - fi) * (1.0 - smoothstep(0.85, 1.1, uK)) * step(0.0001, kk));
}`;

// ---------- árbol: partículas sólidas con luz, sombra y oclusión (motor del ramo) ----------
export const VS_TREE = /* glsl */`
attribute vec3 aCol; attribute vec2 aMisc; attribute float aEmi; attribute vec2 aOcc; attribute float aRnd;
uniform float uTime, uAssemble, uBreath, uSize, uMaxPt;
uniform vec4 uOrn[N_ORN];
varying vec3 vColor; varying vec3 vN; varying vec3 vView; varying vec2 vOcc; varying float vEmi; varying float vFly; varying float vTw;
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
void main(){
  // cada partícula sale con su retardo: primero las raíces y el tronco, al final la copa
  float h = clamp(position.y / 125.0 + 0.04, 0.0, 1.0);
  float r2 = fract(aRnd * 7.31), r3 = fract(aRnd * 13.7);
  float d = h * 0.5 + aRnd * 0.3;
  float l = clamp((uAssemble - d * 0.62) / 0.38, 0.0, 1.0);
  float f = pow(1.0 - l, 3.0);                 // cuánto le falta (llegada suave)
  vFly = f;
  // remolino: gira alrededor del tronco, más abierto mientras viaja
  float ang = f * (2.6 + r2 * 3.5) + f * uTime * (0.35 + r3 * 0.4);
  vec3 p = position;
  p.xz = rot(p.xz, ang) * (1.0 + f * (0.6 + r2 * 1.4));
  p.xz += f * vec2(cos(aRnd * 40.0), sin(aRnd * 40.0)) * (14.0 + r3 * 28.0);
  p.y += f * ((r2 - 0.5) * 90.0 + sin(uTime * 0.7 + aRnd * 20.0) * 6.0);
  // respiración muy sutil una vez armado
  p.xz *= 1.0 + uBreath * sin(uTime * 1.1 + position.y * 0.03) * 0.008;
  vec3 n = normal; n.xz = rot(n.xz, ang);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * n); vView = normalize(-mv.xyz);
  // durante el vuelo solo se ve una parte (polvo, no una pared)
  float keep = step(fract(aRnd * 31.7), mix(1.0, 0.2, smoothstep(0.15, 0.85, f)));
  // las agujas no atraviesan las esferas con recuerdo: les dejamos un hueco alrededor
  float clear = 1.0;
  for (int i = 0; i < N_ORN; i++) clear *= step(uOrn[i].w, distance(position, uOrn[i].xyz));
  float dz = -mv.z;
  float s = aMisc.x * mix(1.0, 0.5, f) * keep * smoothstep(3.0, 8.0, dz) * mix(1.0, clear, step(f, 0.01));
  gl_PointSize = clamp(uSize * s / max(dz, 0.01), 1.0, uMaxPt);
  gl_Position = projectionMatrix * mv;
  if (s < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vTw = 0.8 + 0.2 * sin(uTime * (0.6 + aMisc.y * 2.5) + aMisc.y * 40.0);
  vColor = aCol; vOcc = aOcc; vEmi = aEmi;
}`;

export const FS_TREE = /* glsl */`
uniform vec3 uKey, uRim;
varying vec3 vColor; varying vec3 vN; varying vec3 vView; varying vec2 vOcc; varying float vEmi; varying float vFly; varying float vTw;
void main(){
  vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;
  vec3 N = normalize(vN), V = normalize(vView);
  if (dot(N, V) < 0.0) N = -N;
  float sh = vOcc.x, ao = vOcc.y;
  float ndl = dot(N, uKey);
  vec3 moon = vec3(0.78, 0.88, 1.0) * clamp((ndl + 0.35) / 1.35, 0.0, 1.0) * mix(0.3, 1.0, sh);
  vec3 warm = vec3(1.0, 0.8, 0.55) * 0.24 * ao;             // el reflejo cálido de las luces del árbol
  vec3 amb = vec3(0.1, 0.17, 0.2) * ao;
  float fres = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 2.5);
  vec3 rim = vec3(0.55, 1.0, 0.85) * (fres * 0.4) * max(dot(N, uRim) * 0.5 + 0.5, 0.0) * ao; // contraluz de la aurora
  vec3 H = normalize(uKey + V);
  float spec = pow(clamp(dot(N, H), 0.0, 1.0), 24.0) * 0.12 * sh;
  vec3 col = vColor * (moon * 0.95 + warm + amb + rim) + spec;
  col *= mix(1.0, vTw, 0.5);
  col += vColor * vEmi * vTw * 1.25;                         // vetas mágicas que brillan solas
  // mientras vuela, brilla como polvo de luz con un toque de su color
  vec3 glow = mix(vec3(0.95, 1.0, 0.92), vColor, 0.45) * 0.85;
  col = mix(col, glow, smoothstep(0.0, 0.6, vFly) * 0.8);
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- esferas de vidrio (instanciadas: todas en una sola llamada) ----------
export const VS_ORN = /* glsl */`
attribute vec3 iPos; attribute vec3 iCol; attribute vec2 iSG; // tamaño, brillo
uniform float uFront, uOrnA;
varying vec2 vUV; varying vec3 vC; varying float vGlow; varying float vA; varying float vCz; varying float vR;
void main(){
  vUV = position.xy;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  vCz = mv.z; vR = iSG.x / 1.26;
  mv.xy += position.xy * iSG.x;
  gl_Position = projectionMatrix * mv;
  vA = uOrnA * smoothstep(iPos.y - 8.0, iPos.y + 2.0, uFront);
  vC = iCol; vGlow = iSG.y;
}`;

export const FS_ORN = /* glsl */`
uniform float uTime; uniform mat4 projectionMatrix;
varying vec2 vUV; varying vec3 vC; varying float vGlow; varying float vA; varying float vCz; varying float vR;
void main(){
  if (vA < 0.01) discard;
  vec2 uv = vUV * 1.26;
  float zv = vCz + sqrt(max(0.0, 1.0 - dot(uv, uv))) * vR + (dot(uv, uv) > 1.0 ? 0.3 * vR : 0.0);
  gl_FragDepth = ((projectionMatrix[2][2] * zv + projectionMatrix[3][2]) / -zv) * 0.5 + 0.5;
  vec3 L = normalize(vec3(-0.5, 0.7, 0.6));
  vec3 gold = vec3(1.0, 0.78, 0.38);
  // argollita arriba
  float ring = abs(length(uv - vec2(0.0, 1.13)) - 0.065);
  if (ring < 0.02 && uv.y > 1.06) { gl_FragColor = vec4(gold * (0.55 + 0.45 * (1.0 - ring / 0.02)) * 1.1, vA); return; }
  // tapita: cilindro metálico con ranuras
  if (abs(uv.x) < 0.21 && uv.y > 0.84 && uv.y < 1.08) {
    float cx = uv.x / 0.21;
    vec3 n = normalize(vec3(cx, 0.15, sqrt(max(0.0, 1.0 - cx * cx))));
    float dif = max(dot(n, L), 0.0);
    float spec = pow(max(dot(reflect(-L, n), vec3(0, 0, 1)), 0.0), 18.0);
    float flute = 0.82 + 0.18 * cos(cx * 3.14159 * 7.0);
    vec3 c = gold * (0.22 + 0.9 * dif) * flute + vec3(1.0, 0.95, 0.85) * spec * 1.3;
    c = mix(c, gold * 1.25, smoothstep(1.035, 1.06, uv.y) * 0.7);
    c *= 1.0 - (1.0 - smoothstep(0.84, 0.875, uv.y)) * 0.35;
    gl_FragColor = vec4(c, vA); return;
  }
  float r = length(uv); if (r > 1.0) discard;
  vec3 n = vec3(uv, sqrt(1.0 - r * r));
  float dif = max(dot(n, L), 0.0);
  float spec = pow(max(dot(reflect(-L, n), vec3(0, 0, 1)), 0.0), 40.0);
  float rim = pow(1.0 - n.z, 2.5);
  float band = smoothstep(0.08, 0.0, abs(uv.y + 0.05 + sin(uv.x * 6.0 + 1.0) * 0.06)) * 0.6;
  vec3 col = vC * (0.18 + 0.85 * dif) + vec3(1.0) * spec * 1.2 + vC * rim * 0.9 + vec3(1.0, 0.9, 0.7) * band * dif;
  col += vC * vGlow * (0.6 + 0.4 * sin(uTime * 3.0)) * 0.3;
  col *= 1.0 - exp(-(uv.x / 0.3) * (uv.x / 0.3)) * smoothstep(0.62, 0.95, uv.y) * 0.45;      // sombra de la tapita
  col += gold * exp(-(uv.x / 0.22) * (uv.x / 0.22)) * smoothstep(0.86, 0.97, uv.y) * 0.25;    // reflejo dorado
  gl_FragColor = vec4(col, vA);
}`;

// halo de las esferas con mensaje
export const VS_ORN_HALO = /* glsl */`
attribute vec3 iPos; attribute vec3 iCol; attribute vec2 iSG;
uniform float uFront, uOrnA;
varying vec2 vUV; varying vec3 vC; varying float vA;
void main(){
  vUV = position.xy;
  float g = iSG.x * (2.4 + iSG.y * 2.0);
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  mv.xy += position.xy * g;
  gl_Position = projectionMatrix * mv;
  float a = uOrnA * smoothstep(iPos.y - 8.0, iPos.y + 2.0, uFront);
  vA = 0.22 * a + iSG.y * 0.28; vC = iCol;
}`;
export const FS_HALO = /* glsl */`
varying vec2 vUV; varying vec3 vC; varying float vA;
void main(){ float a = pow(max(0.0, 1.0 - length(vUV)), 2.6); gl_FragColor = vec4(vC * a * vA, 1.0); }`;

// ---------- brillos sueltos (estrella, raíces) y piso nevado ----------
export const VS_SPRITE = /* glsl */`
uniform vec3 uC; uniform float uS; varying vec2 vUV;
void main(){ vUV = position.xy; vec4 mv = modelViewMatrix * vec4(uC, 1.0); mv.xy += position.xy * uS; gl_Position = projectionMatrix * mv; }`;
export const FS_SPRITE = /* glsl */`
uniform vec3 uCol; uniform float uA; varying vec2 vUV;
void main(){ float a = pow(max(0.0, 1.0 - length(vUV)), 2.6); gl_FragColor = vec4(uCol * a * uA, 1.0); }`;
export const VS_FLOOR = /* glsl */`
uniform vec3 uC; uniform float uS; varying vec2 vUV;
void main(){ vUV = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(uC + vec3(position.x * uS, 0.0, position.y * uS), 1.0); }`;
export const FS_FLOOR = /* glsl */`
uniform vec3 uCol; uniform float uA; varying vec2 vUV;
void main(){ float a = smoothstep(1.0, 0.0, length(vUV)); gl_FragColor = vec4(uCol * a * a * uA, 1.0); }`;

// ---------- cielo: gradiente + aurora boreal ----------
export const VS_SKY = /* glsl */`varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const FS_SKY = /* glsl */`
varying vec2 vP; uniform float uTime, uYaw, uPitch, uAur, uAspect;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.1; a *= 0.5; } return v; }
void main(){
  float y = vP.y * 0.5 + 0.5 + uPitch;
  vec3 col = mix(vec3(0.02, 0.05, 0.09), vec3(0.0, 0.0, 0.02), clamp(y, 0.0, 1.0));
  col += vec3(0.05, 0.08, 0.12) * smoothstep(0.55, 0.0, y);
  float x = vP.x * uAspect * 0.6 + uYaw * 0.35;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float band = 0.62 + fi * 0.09 + 0.08 * sin(x * (1.3 + fi * 0.4) + uTime * 0.12 + fi) + 0.05 * fbm(vec2(x * 2.0, uTime * 0.05 + fi));
    float d = y - band;
    float curtain = smoothstep(0.0, 0.03, d + 0.02) * exp(-max(d, 0.0) * (7.0 + fi * 3.0));
    float rays = 0.55 + 0.45 * fbm(vec2(x * 14.0 + fi * 7.0, uTime * 0.25));
    vec3 c = mix(vec3(0.15, 0.95, 0.6), vec3(0.55, 0.3, 0.95), smoothstep(0.0, 0.2, d) + fi * 0.25);
    col += c * curtain * rays * 0.32 * uAur;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

// filtro de seguridad antes del brillo: si algún píxel sale inválido (NaN o infinito),
// el bloom lo esparcía por toda la pantalla y se veía un parpadeo negro
export const SANITIZE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(clamp(c.rgb, 0.0, 32.0), 1.0); }',
};

// viñeta suave (igual que en el ramo, más liviana)
export const VIGNETTE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = (vUv - 0.5) * vec2(1.0, 1.2); c.rgb *= mix(1.0, 0.68, smoothstep(0.3, 0.9, length(d))); gl_FragColor = c; }',
};

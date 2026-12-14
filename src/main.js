// Árbol de Navidad tipo Yggdrasil para Su, hecho con el motor del ramo de lirios:
// las partículas llegan en remolino y arman el árbol → la cámara baja a las raíces →
// sube en espiral parando en cada esfera → estrella → "¡Feliz Navidad!" con luces → modo libre.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CONFIG } from './config.js';
import { DIM, KEY_LIGHT, skirtR, buildTree } from './tree-gen.js';
import * as S from './shaders.js';

const { TOP, BASE_F } = DIM;
const $ = (id) => document.getElementById(id);
const qp = new URLSearchParams(location.search);
if (qp.get('para')) CONFIG.nombre = qp.get('para');
$('iTitle').textContent = CONFIG.titulo; $('iSub').textContent = CONFIG.subtitulo;

const TAU = Math.PI * 2, rnd = Math.random;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const vlerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a, b, t) => { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87;

// ---------- reloj propio: se pausa si ella cambia de app, así la historia no se desfasa ----------
let clockMs = 0;
const timers = [];
const now = () => clockMs;
const later = (ms, f) => { timers.push({ at: clockMs + ms, f }); };
function runTimers() {
  for (let i = 0; i < timers.length; i++) if (timers[i].at <= clockMs) { const t = timers.splice(i--, 1)[0]; t.f(); }
}
function cine(txt, ms) { const c = $('cine'); c.innerHTML = ''; const sp = document.createElement('span'); sp.textContent = txt; c.append(sp); c.classList.add('on'); later(ms, () => c.classList.remove('on')); }

/* =========================================================
   Render
   ========================================================= */
const isMobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
} catch (err) {
  document.body.classList.add('no-gl'); $('intro').style.display = 'none';
  throw err;
}
// mismos colores que el árbol original: sin corrección de color ni tone mapping
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x02040a);
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const FOV = 55;
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.5, 4000);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new ShaderPass(S.SANITIZE));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.5, 0.45, 0.72);
composer.addPass(bloom);
composer.addPass(new ShaderPass(S.VIGNETTE));

// niveles de calidad: [pixel ratio máximo, brillo (bloom), fracción de partículas]. Baja solo si no llega a los fps.
const QUALITY = [[2, true, 1], [1.5, true, 1], [1.25, true, 0.8], [1, false, 0.65], [1, false, 0.45]];
let quality = qp.get('calidad') === 'baja' ? 3 : isMobile ? 1 : 0;
let W = innerWidth, H = innerHeight, PORT = H > W, DPR = 1;
const BIG = innerWidth * innerHeight * Math.min(devicePixelRatio || 1, 2) ** 2 > 1600000;

const glowBlend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
const sized = []; // [material, tamaño base] — se reescalan con el pixel ratio
function glowPoints(attrs, vs, uniforms = {}, { base = 140, depthTest = true, order = 3 } = {}) {
  const g = new THREE.BufferGeometry();
  for (const [name, arr, n] of attrs) g.setAttribute(name, new THREE.BufferAttribute(arr, n));
  const m = new THREE.ShaderMaterial({ uniforms: { uSize: { value: 1 }, uMaxPt: { value: 26 }, ...uniforms }, vertexShader: vs, fragmentShader: S.FS_GLOW, depthTest, ...glowBlend });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false; p.renderOrder = order; scene.add(p);
  sized.push([m, base]);
  return p;
}
const quad = new THREE.PlaneGeometry(2, 2);
function sprite(vs, fs, { depthTest = false, order = 4 } = {}) {
  const m = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Vector3() }, uS: { value: 1 }, uCol: { value: new THREE.Color() }, uA: { value: 0 } }, vertexShader: vs, fragmentShader: fs, depthTest, ...glowBlend });
  const mesh = new THREE.Mesh(quad, m);
  mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh);
  const u = m.uniforms;
  return (c, s, col, a) => { mesh.visible = a > 0.002; u.uC.value.set(c[0], c[1], c[2]); u.uS.value = s; u.uCol.value.setRGB(col[0], col[1], col[2]); u.uA.value = a; };
}

/* ---------- cielo ---------- */
const skyU = { uTime: { value: 0 }, uYaw: { value: 0 }, uPitch: { value: 0 }, uAur: { value: 0.35 }, uAspect: { value: 1 } };
{
  const m = new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: S.VS_SKY, fragmentShader: S.FS_SKY, depthTest: false, depthWrite: false });
  const sky = new THREE.Mesh(quad, m); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
}

/* ---------- estrellas del cielo ---------- */
const NB = 2500;
const skyStarsU = { uTime: { value: 0 }, uDPR: { value: 1 } };
{
  const p = new Float32Array(NB * 3), c = new Float32Array(NB * 3), s = new Float32Array(NB * 3);
  for (let i = 0; i < NB; i++) {
    const th = rnd() * TAU, ph = Math.acos(rnd() * 0.95), rr = 1500;
    p.set([rr * Math.sin(ph) * Math.cos(th), rr * Math.cos(ph) * 0.9 + 40, rr * Math.sin(ph) * Math.sin(th)], i * 3);
    c.set(rnd() < 0.2 ? [1, 0.9, 0.75] : [0.85, 0.92, 1], i * 3);
    s.set([1 + rnd() * 1.4, rnd() * TAU, 0.5 + (i % 5) * 0.3], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(c, 3)); g.setAttribute('aSPS', new THREE.BufferAttribute(s, 3));
  const m = new THREE.ShaderMaterial({ uniforms: skyStarsU, vertexShader: S.VS_SKYSTARS, fragmentShader: S.FS_GLOW, ...glowBlend });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 1; scene.add(pts);
}

/* ---------- piso nevado y brillo de las raíces ---------- */
const floorA = sprite(S.VS_FLOOR, S.FS_FLOOR, { depthTest: true, order: 1 });
const floorB = sprite(S.VS_FLOOR, S.FS_FLOOR, { depthTest: true, order: 1 });
const rootGlow = sprite(S.VS_SPRITE, S.FS_SPRITE);

/* ---------- árbol (se arma en segundo plano) ---------- */
let tree = null;
const treeU = {
  uTime: { value: 0 }, uAssemble: { value: 0 }, uBreath: { value: 0 }, uSize: { value: 165 }, uMaxPt: { value: 9 },
  uKey: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() },
  uOrn: { value: [] },
};
const KEY_W = new THREE.Vector3(...KEY_LIGHT), RIM_W = new THREE.Vector3(0.2, 0.45, -1).normalize();
const density = parseFloat(qp.get('d') || '1');
function loadTree() {
  const opts = { big: BIG, density };
  return new Promise((res) => {
    try {
      const w = new Worker(new URL('./tree-worker.js', import.meta.url), { type: 'module' });
      const to = setTimeout(() => { w.terminate(); res(null); }, 9000);
      w.onmessage = (e) => { clearTimeout(to); w.terminate(); res(e.data); };
      w.onerror = () => { clearTimeout(to); w.terminate(); res(null); };
      w.postMessage(opts);
    } catch { res(null); }
  }).then((t) => t || buildTree(opts)); // si el navegador no soporta workers de módulo, lo arma acá
}
function addTree(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(b.nrm, 3));
  g.setAttribute('aCol', new THREE.BufferAttribute(b.col, 3));
  g.setAttribute('aMisc', new THREE.BufferAttribute(b.misc, 2));
  g.setAttribute('aEmi', new THREE.BufferAttribute(b.emi, 1));
  g.setAttribute('aOcc', new THREE.BufferAttribute(b.occ, 2));
  g.setAttribute('aRnd', new THREE.BufferAttribute(b.rnd, 1));
  const m = new THREE.ShaderMaterial({ uniforms: treeU, defines: { N_ORN: Math.max(1, ORN.length) }, vertexShader: S.VS_TREE, fragmentShader: S.FS_TREE });
  tree = new THREE.Points(g, m);
  tree.frustumCulled = false; tree.visible = false; tree.userData.count = b.count;
  scene.add(tree);
  resize();
}

/* ---------- guirnalda de luces ---------- */
const NL = 1400;
const lights = (() => {
  const p = new Float32Array(NL * 3), c = new Float32Array(NL * 3), bp = new Float32Array(NL * 2);
  const COLS = [[1, 0.85, 0.55], [1, 0.35, 0.35], [0.4, 0.7, 1], [1, 0.75, 0.3], [0.75, 0.5, 1], [1, 1, 1]];
  for (let i = 0; i < NL; i++) {
    const t = i / NL, y = BASE_F + 3 + t * (TOP - BASE_F - 8), a = t * 6.5 * TAU, R = skirtR(y) * 0.97 + 0.8;
    p.set([Math.cos(a) * R, y - 1.5, Math.sin(a) * R], i * 3); c.set(COLS[i % COLS.length], i * 3);
    bp.set([i % 3 === 0 ? 3.4 : 2.2, rnd() * TAU], i * 2);
  }
  return glowPoints([['position', p, 3], ['aCol', c, 3], ['aBP', bp, 2]], S.VS_LIGHTS, { uTime: { value: 0 }, uFront: { value: -99 }, uWaveT: { value: -99 } });
})();

/* ---------- esferas ---------- */
const ORN_COLS = [[0.95, 0.12, 0.18], [1, 0.72, 0.2], [0.15, 0.45, 1], [0.6, 0.25, 0.95], [0.62, 0.68, 0.8], [0.1, 0.75, 0.45], [1, 0.4, 0.6], [0.2, 0.85, 1]];
const ORN = CONFIG.esferas.map((e, i) => {
  const n = CONFIG.esferas.length;
  const y = 24 + (i / Math.max(1, n - 1)) * (TOP - 38);
  const a = i * 2.35 + 0.6;
  const R = skirtR(y + 2) * 0.93;
  return { pos: [Math.cos(a) * R, y, Math.sin(a) * R], a, y, size: 2.6 + (1 - i / n) * 0.9, col: ORN_COLS[i % ORN_COLS.length], glow: 0, flashT: -1e9 };
});
treeU.uOrn.value = ORN.map((o) => new THREE.Vector4(o.pos[0], o.pos[1], o.pos[2], (o.size / 1.26) * 1.3));
const DECOR = [];
for (let tries = 0; DECOR.length < 46 && tries < 3000; tries++) {
  const y = BASE_F + 4 + rnd() * (TOP - BASE_F - 14), a = rnd() * TAU, R = skirtR(y + 1.5) * 0.9;
  const pos = [Math.cos(a) * R, y, Math.sin(a) * R], size = 1.1 + rnd() * 0.9;
  const far = (o, m) => Math.hypot(pos[0] - o.pos[0], pos[1] - o.pos[1], pos[2] - o.pos[2]) > (size + o.size) * m;
  if (!ORN.every((o) => far(o, 2.6)) || !DECOR.every((o) => far(o, 1.5))) continue;
  DECOR.push({ pos, size, col: ORN_COLS[(rnd() * ORN_COLS.length) | 0] });
}
const ornU = { uFront: { value: -99 }, uOrnA: { value: 0 }, uTime: { value: 0 } };
const ornSG = (() => {
  const all = [...ORN, ...DECOR], n = all.length;
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((o) => o.pos)), 3);
  const iCol = new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((o) => o.col)), 3);
  const iSG = new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((o) => [o.size, 0])), 2);
  iSG.setUsage(THREE.DynamicDrawUsage);
  const mk = (count, vs, fs, extra, order) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('iPos', iPos); g.setAttribute('iCol', iCol); g.setAttribute('iSG', iSG);
    g.instanceCount = count;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: ornU, vertexShader: vs, fragmentShader: fs, ...extra }));
    mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh);
  };
  mk(n, S.VS_ORN, S.FS_ORN, { transparent: true, depthWrite: true }, 2);
  mk(ORN.length, S.VS_ORN_HALO, S.FS_HALO, { depthTest: false, ...glowBlend }, 4);
  return iSG;
})();

/* ---------- estrella 3D de la punta ---------- */
const STAR_Y = TOP + 9, STAR_R = 7.5, NS = 3600;
const starU = { uTime: { value: 0 }, uStarY: { value: STAR_Y }, uK: { value: STAR_R }, uAng: { value: 0 }, uAlpha: { value: 0 } };
const star = (() => {
  const loc = new Float32Array(NS * 3), col = new Float32Array(NS * 3), sp = new Float32Array(NS * 2);
  const V = []; for (let j = 0; j < 10; j++) { const a = Math.PI / 2 + (j * Math.PI) / 5, rr = j % 2 ? 0.42 : 1; V.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
  const inside = (x, y) => { let c = false; for (let i = 0, j = 9; i < 10; j = i++) { const [xi, yi] = V[i], [xj, yj] = V[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const segD = (x, y, A, B) => { const dx = B[0] - A[0], dy = B[1] - A[1]; const t = clamp(((x - A[0]) * dx + (y - A[1]) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(x - A[0] - dx * t, y - A[1] - dy * t); };
  const edgeD = (x, y) => { let d = 9; for (let k = 0; k < 10; k++) d = Math.min(d, segD(x, y, V[k], V[(k + 1) % 10])); return d; };
  for (let i = 0; i < NS; i++) {
    let x, y, z, c; const kind = rnd(), w = rnd();
    if (kind < 0.28) { const e = (rnd() * 10) | 0, t = rnd(), A = V[e], B = V[(e + 1) % 10]; x = A[0] + (B[0] - A[0]) * t; y = A[1] + (B[1] - A[1]) * t; z = gauss() * 0.015; c = w < 0.6 ? [1, 0.86, 0.5] : [1, 0.97, 0.9]; }
    else if (kind < 0.4) { const k = (rnd() * 10) | 0, t = rnd(); x = V[k][0] * t; y = V[k][1] * t; z = (rnd() < 0.5 ? 1 : -1) * 0.42 * (1 - t) * (k % 2 ? 0.55 : 1); c = [1, 0.95, 0.82]; }
    else { do { x = rnd() * 2 - 1; y = rnd() * 2 - 1; } while (!inside(x, y)); z = (rnd() < 0.5 ? 1 : -1) * 0.42 * clamp(edgeD(x, y) / 0.33, 0, 1); c = w < 0.6 ? [1, 0.74, 0.32] : [1, 0.9, 0.7]; }
    loc.set([x, y, z], i * 3); col.set(c, i * 3); sp.set([(kind < 0.4 ? 1.1 : 0.7) + rnd() * 1.2, rnd() * TAU], i * 2);
  }
  return glowPoints([['position', loc, 3], ['aCol', col, 3], ['aSP', sp, 2]], S.VS_STAR, starU);
})();
const starGlow = sprite(S.VS_SPRITE, S.FS_SPRITE), starRing = sprite(S.VS_SPRITE, S.FS_SPRITE);

/* ---------- nieve ---------- */
const NSN = BIG ? 3500 : 2400;
const snow = (() => {
  const p = new Float32Array(NSN * 3), sa = new Float32Array(NSN * 2), vp = new Float32Array(NSN * 2);
  for (let i = 0; i < NSN; i++) { p.set([(rnd() - 0.5) * 340, rnd() * 220, (rnd() - 0.5) * 340], i * 3); sa.set([0.8 + rnd() * 1.6, 0.35 + rnd() * 0.5], i * 2); vp.set([2 + rnd() * 4, rnd() * TAU], i * 2); }
  return glowPoints([['position', p, 3], ['aSA', sa, 2], ['aVP', vp, 2]], S.VS_SNOW, { uTime: { value: 0 } }, { base: 110, order: 5 });
})();

/* ---------- texto final con luces ---------- */
const NX = BIG ? 9000 : 6500;
const textU = { uTime: { value: 0 }, uBt: { value: 0 }, uStarY: { value: STAR_Y }, uTxA: { value: 1 }, uWW: { value: 1 }, uC: { value: new THREE.Vector3() }, uRX: { value: new THREE.Vector3() }, uUY: { value: new THREE.Vector3() } };
const text = (() => {
  const col = new Float32Array(NX * 3), ip = new Float32Array(NX * 2);
  for (let i = 0; i < NX; i++) { const w = rnd(); col.set(w < 0.45 ? [1, 0.88, 0.55] : w < 0.75 ? [1, 1, 0.95] : w < 0.88 ? [1, 0.5, 0.55] : [0.6, 1, 0.85], i * 3); ip.set([(i % 97) / 97, rnd() * TAU], i * 2); }
  const t = glowPoints([['position', new Float32Array(NX * 3), 3], ['aCol', col, 3], ['aTgt', new Float32Array(NX * 2), 2], ['aVel', new Float32Array(NX * 3), 3], ['aIP', ip, 2]], S.VS_TEXT, textU, { base: 78, depthTest: false, order: 6 });
  t.visible = false;
  return t;
})();
const fontsReady = document.fonts ? Promise.all([document.fonts.load('italic 500 100px Cormorant'), document.fonts.load('600 100px Caveat')]).catch(() => {}) : Promise.resolve();
function buildTextTargets() {
  const cw = PORT ? 900 : 1400, ch = PORT ? 700 : 520;
  const c = document.createElement('canvas'); c.width = cw; c.height = ch; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const fit = (txt, max, size, f) => { let s = size; do { x.font = `${f} ${s}px ${f.includes('600') ? 'Caveat, cursive' : 'Cormorant, Georgia, serif'}`; s -= 4; } while (x.measureText(txt).width > max && s > 20); return s + 4; };
  const s1 = fit(CONFIG.final.titulo, cw * 0.92, PORT ? 170 : 190, 'italic 500'), s2 = fit(CONFIG.nombre, cw * 0.8, PORT ? 210 : 230, '600');
  x.font = `italic 500 ${s1}px Cormorant, Georgia, serif`; x.fillText(CONFIG.final.titulo, cw / 2, ch * 0.3);
  x.font = `600 ${s2}px Caveat, cursive`; x.fillText(CONFIG.nombre, cw / 2, ch * 0.72);
  const data = x.getImageData(0, 0, cw, ch).data, pts = [];
  for (let py = 0; py < ch; py += 3) for (let px = 0; px < cw; px += 3) if (data[(py * cw + px) * 4 + 3] > 140) pts.push([px, py]);
  // el texto se guarda en coordenadas "de pantalla" y se ubica delante de la cámara en cada cuadro
  const sc = 0.9 / cw, tg = text.geometry.getAttribute('aTgt'), vel = text.geometry.getAttribute('aVel');
  for (let i = 0; i < NX; i++) {
    const p = pts[(rnd() * pts.length) | 0];
    tg.array[i * 2] = (p[0] - cw / 2) * sc; tg.array[i * 2 + 1] = -(p[1] - ch / 2) * sc;
    const th = rnd() * TAU, ph = Math.acos(2 * rnd() - 1), v = 20 + rnd() * 30;
    vel.array.set([v * Math.sin(ph) * Math.cos(th), v * Math.cos(ph), v * Math.sin(ph) * Math.sin(th)], i * 3);
  }
  tg.needsUpdate = true; vel.needsUpdate = true;
}

/* ---------- fuegos artificiales ---------- */
const NFW = 4000;
let fNext = 0;
const fw = glowPoints([['position', new Float32Array(NFW * 3), 3], ['aCol', new Float32Array(NFW * 3), 3], ['aVel', new Float32Array(NFW * 3), 3], ['aTL', new Float32Array(NFW * 2).fill(-99), 2]], S.VS_FIREWORK, { uTime: { value: 0 } }, { base: 150 });
const FW = [[1, 0.82, 0.4], [1, 0.35, 0.4], [0.45, 0.95, 0.7], [0.5, 0.7, 1], [1, 1, 1], [0.8, 0.55, 1]];
function firework(p, time, big) {
  const A = fw.geometry.attributes;
  const c1 = FW[(rnd() * FW.length) | 0], c2 = FW[(rnd() * FW.length) | 0], sp = (9 + rnd() * 6) * (big ? 2.4 : 1);
  for (let k = 0; k < (big ? 340 : 240); k++) {
    const i = fNext; fNext = (fNext + 1) % NFW;
    const th = rnd() * TAU, ph = Math.acos(2 * rnd() - 1), v = sp * (0.75 + rnd() * 0.25);
    A.aVel.array.set([v * Math.sin(ph) * Math.cos(th), v * Math.cos(ph), v * Math.sin(ph) * Math.sin(th)], i * 3);
    A.position.array.set(p, i * 3); A.aTL.array.set([time, 1.6 + rnd() * 1.1], i * 2); A.aCol.array.set(rnd() < 0.7 ? c1 : c2, i * 3);
  }
  A.aVel.needsUpdate = A.position.needsUpdate = A.aTL.needsUpdate = A.aCol.needsUpdate = true;
}

/* ---------- mini eventos: remolino mágico y estrella fugaz ---------- */
const NSW = 700;
const swirl = (() => {
  const c = new Float32Array(NSW * 3), off = new Float32Array(NSW);
  for (let i = 0; i < NSW; i++) { off[i] = rnd(); const w = rnd(); c.set(w < 0.6 ? [1, 0.8, 0.4] : w < 0.85 ? [1, 0.97, 0.9] : [0.6, 1, 0.85], i * 3); }
  const s = glowPoints([['position', new Float32Array(NSW * 3), 3], ['aCol', c, 3], ['aOff', off, 1]], S.VS_SWIRL, { uSt: { value: -1 }, uStarY: { value: STAR_Y } }, { base: 260 });
  s.visible = false; return s;
})();
const NSH = 90;
const shoot = (() => {
  const c = new Float32Array(NSH * 3), idx = new Float32Array(NSH);
  for (let i = 0; i < NSH; i++) { c.set(i < 4 ? [1, 1, 1] : [0.75, 0.9, 1], i * 3); idx[i] = i; }
  const s = glowPoints([['position', new Float32Array(NSH * 3), 3], ['aCol', c, 3], ['aI', idx, 1]], S.VS_SHOOT, { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uK: { value: 0 } }, { base: 520 });
  s.visible = false; return s;
})();

function runEvents(rdt, time) {
  evTimer -= rdt; if (evTimer > 0) return;
  evTimer = 6 + rnd() * 6;
  let e; do { e = (rnd() * 7) | 0; } while (e === evLast); evLast = e;
  if (e === 0) { // fuegos artificiales
    const n = 3 + ((rnd() * 3) | 0);
    for (let k = 0; k < n; k++) later(k * 420, () => { const a = Math.atan2(eye[2], eye[0]) + Math.PI + (rnd() - 0.5) * 2.2, r = 40 + rnd() * 60; firework([Math.cos(a) * r, 95 + rnd() * 60, Math.sin(a) * r], now() / 1000, true); });
  } else if (e === 1) { // estrella fugaz
    const a = Math.atan2(eye[2], eye[0]) + Math.PI + (rnd() - 0.5) * 1.2, side = rnd() < 0.5 ? 1 : -1;
    const c = [Math.cos(a) * 150, 150 + rnd() * 30, Math.sin(a) * 150], t = [-Math.sin(a) * side, -0.3, Math.cos(a) * side];
    shoot.material.uniforms.uA.value.set(c[0] - t[0] * 200, c[1] - t[1] * 200, c[2] - t[2] * 200);
    shoot.material.uniforms.uB.value.set(c[0] + t[0] * 200, c[1] + t[1] * 200, c[2] + t[2] * 200);
    shootT = time;
  } else if (e === 2) waveT = time;                                                            // ola de luces
  else if (e === 3) ORN.forEach((o, i) => later(i * 260, () => { o.flashT = now(); }));        // esferas en cadena
  else if (e === 4) { swirlT = time; later(4200, () => { pulseT = now() / 1000; }); }           // remolino que termina en la estrella
  else if (e === 5) pulseT = time;                                                             // latido de la estrella
  else aurT = time;                                                                            // aurora intensa
}

/* =========================================================
   Cámara: tomas con velocidad continua (sin tirones entre una y otra)
   ========================================================= */
let eye = [0, 70, 300], tgt = [0, 62, 0], velE = [0, 0, 0], prevE = eye.slice();
let shot = null, orbit = null, lockFn = null, lockT0 = 0;
const h10 = (x) => x * x * x - 2 * x * x + x; // término de Hermite que conserva la velocidad con la que venía
function setLock(fn) { lockFn = fn; lockT0 = now(); }
function camAt(a, y, d, lookY) { return { e: [Math.cos(a) * d, y, Math.sin(a) * d], t: [0, lookY === undefined ? y : lookY, 0] }; }
function ornShot(o) {
  const d = o.size * (PORT ? 7.5 : 6) + 6;
  return { e: [o.pos[0] + Math.cos(o.a) * d, o.pos[1] + 2.2, o.pos[2] + Math.sin(o.a) * d], t: [o.pos[0], o.pos[1] + (PORT ? -1.5 : 0), o.pos[2]] };
}
function moveTo(fn, dur, done, ease) { shot = { fromE: eye.slice(), fromT: tgt.slice(), v0: velE.slice(), fn, dur, t0: now(), ease: ease || easeIO, done }; lockFn = null; }
// viaje en espiral alrededor del tronco entre dos esferas
function spiralTo(o, dur, done) {
  const a0 = Math.atan2(eye[2], eye[0]); let a1 = o.a; while (a1 < a0 + 0.4) a1 += TAU; if (a1 - a0 > TAU + 0.4) a1 -= TAU;
  const y0 = eye[1], d0 = Math.hypot(eye[0], eye[2]), end = ornShot(o), d1 = Math.hypot(end.e[0], end.e[2]);
  const fromT = tgt.slice(), v0 = velE.slice();
  shot = {
    custom: (k, x) => {
      const a = lerp(a0, a1, k), y = lerp(y0, end.e[1], k), d = lerp(d0, d1, k) + Math.sin(k * Math.PI) * 18, hv = h10(x) * dur;
      eye = [Math.cos(a) * d + v0[0] * hv, y + v0[1] * hv, Math.sin(a) * d + v0[2] * hv];
      const look = [Math.cos(a) * Math.max(0, d - 40), y - 2, Math.sin(a) * Math.max(0, d - 40)];
      tgt = vlerp(vlerp(fromT, look, smooth(0, 0.25, k)), end.t, smooth(0.7, 1, k));
    },
    dur, t0: now(), ease: easeIO, done: () => { setLock(() => ornShot(o)); done && done(); },
  };
  lockFn = null;
}

/* ---------- interacción (modo libre al final): arrastrar con inercia, pellizcar para acercar ---------- */
const ptrs = new Map(); let moved = 0, pinch0 = 0, d0 = 0, dragA = 0;
const glc = renderer.domElement;
glc.addEventListener('pointerdown', (e) => {
  glc.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0;
  if (ptrs.size === 2 && orbit) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); d0 = orbit.d; }
  if (spotM) spotBox.classList.remove('open');
});
glc.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
  if (!orbit) return;
  if (ptrs.size === 1) { orbit.a += dx * 0.006; dragA += dx * 0.006; orbit.y = clamp(orbit.y - dy * 0.25, 8, 150); }
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; orbit.d = clamp((d0 * pinch0) / Math.hypot(a.x - b.x, a.y - b.y), 70, 360); }
});
glc.addEventListener('pointerup', (e) => {
  ptrs.delete(e.pointerId);
  if (moved < 8 && waitingTap) { waitingTap(); return; }
  if (moved < 8 && orbit && !tapStar(e.clientX, e.clientY)) tapOrn(e.clientX, e.clientY);
});
glc.addEventListener('pointercancel', (e) => ptrs.delete(e.pointerId));
glc.addEventListener('wheel', (e) => { e.preventDefault(); if (orbit) orbit.d = clamp(orbit.d * Math.exp(e.deltaY * 0.001), 70, 360); }, { passive: false });

/* =========================================================
   Historia
   ========================================================= */
let started = false, T0 = 0, front = -99, aur = 0, step = -1, waitingTap = null, activeOrn = -1;
let starBurst = -1, textOn = false, fwTimer = 0, finale = false, starAppear = 0, textFadeT = 0;
let evTimer = 0, evLast = -1, waveT = -99, swirlT = -99, pulseT = -99, aurT = -99, shootT = -99;

function begin() {
  started = true; T0 = now(); step = -1; finale = false; textOn = false; starBurst = -1; orbit = null; activeOrn = -1;
  tree.visible = true;
  $('againBtn').classList.remove('on'); $('finalText').classList.remove('on'); $('hint').classList.remove('on');
  // plano general lejano, mientras las partículas llegan en remolino y arman el árbol
  const far = PORT ? 290 : 230;
  eye = [Math.cos(0.9) * far, 40, Math.sin(0.9) * far]; tgt = [0, 66, 0]; velE = [0, 0, 0]; prevE = eye.slice();
  moveTo(() => camAt(1.25, 70, PORT ? 235 : 190, 62), 9, null, (x) => x * x * (3 - 2 * x) * 0.35 + x * 0.65);
  later(1200, () => cine(CONFIG.inicio, 4300));
  // bajada a las raíces
  later(8000, () => {
    moveTo(() => ({ e: [Math.cos(1.6) * (PORT ? 95 : 80), 26, Math.sin(1.6) * (PORT ? 95 : 80)], t: [0, 4, 0] }), 4.2, () => {
      setLock(() => ({ e: [Math.cos(1.6) * (PORT ? 95 : 80), 26, Math.sin(1.6) * (PORT ? 95 : 80)], t: [0, 4, 0] }));
      cine(CONFIG.raices, 3600);
      later(3800, () => nextOrn());
    });
  });
}

// texto de la tarjeta letra por letra (como la tarjeta del ramo)
function typeText(el, txt) {
  el.textContent = '';
  if (!txt) return;
  let d = 0;
  txt.split(' ').forEach((word, wi) => {
    if (wi > 0) { el.append(' '); d += 0.012; }
    const w = document.createElement('span'); w.className = 'word';
    for (const ch of word) {
      const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch;
      s.style.setProperty('--d', `${d.toFixed(3)}s`); d += 0.022; w.append(s);
    }
    el.append(w);
  });
}
function showCard(i, btn) {
  const e = CONFIG.esferas[i], ph = $('oPhoto');
  $('oNum').textContent = `${e.clip ? 'Recuerdo' : 'Esfera'} ${i + 1} de ${ORN.length}`;
  $('orn').classList.toggle('clip', !!e.clip);
  playClip(i);
  typeText($('oText'), e.texto || '');
  $('oSmall').textContent = e.chico || ''; $('oSmall').style.display = e.chico ? '' : 'none';
  if (e.foto) { ph.src = e.foto; ph.classList.add('on'); } else { ph.removeAttribute('src'); ph.classList.remove('on'); }
  $('oNext').textContent = btn;
  $('orn').classList.add('on');
}
function hideCard() { $('orn').classList.remove('on'); activeOrn = -1; stopClip(); }

function nextOrn() {
  hideCard();
  step++;
  if (step >= ORN.length) { toStar(); return; }
  const o = ORN[step], s = step;
  spiralTo(o, s === 0 ? 4.6 : 3.8, () => {
    activeOrn = s;
    later(450, () => showCard(s, s === ORN.length - 1 ? 'Ir a la estrella ⭐' : 'Seguir subiendo ✨'));
  });
}
$('oNext').onclick = () => { if (orbit) { hideCard(); return; } if (shot) return; nextOrn(); };
// en el modo libre: tocar una esfera vuelve a mostrar su mensaje
const _v = new THREE.Vector3();
function tapOrn(x, y) {
  let best = -1, bd = 1e9;
  const focal = H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  ORN.forEach((o, i) => {
    _v.set(...o.pos).applyMatrix4(camera.matrixWorldInverse); if (_v.z > -1) return;
    const k = focal / -_v.z;
    _v.set(...o.pos).project(camera);
    const sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H, d = Math.hypot(x - sx, y - sy);
    if (d < Math.max(26, o.size * k * 1.4) && d < bd) { bd = d; best = i; }
  });
  if (best < 0) { hideCard(); return; }
  activeOrn = best; showCard(best, 'Cerrar');
}

function showFinalText() {
  $('finalText').innerHTML = ''; $('finalText').append(CONFIG.final.texto);
  if (CONFIG.firma) { const f = document.createElement('div'); f.className = 'firma'; f.textContent = CONFIG.firma; $('finalText').append(f); }
  $('finalText').classList.add('on');
}
function screenOf(p) { // posición en pantalla y píxeles por unidad a esa distancia
  _v.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse); if (_v.z > -1) return null;
  const k = H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)) / -_v.z;
  _v.set(p[0], p[1], p[2]).project(camera);
  return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, k };
}
// modo libre: tocar la estrella → latido, anillo de luz, fuegos, ola de luz por el árbol y el mensaje de nuevo
let starTapT = -99, finalTok = 0;
function tapStar(x, y) {
  const sp = screenOf([0, STAR_Y, 0]);
  if (!sp || Math.hypot(x - sp.x, y - sp.y) > Math.max(40, STAR_R * sp.k * 1.3)) return false;
  const time = now() / 1000;
  if (time - starTapT < 3) return true; // pausa entre toques: no se satura
  starTapT = time;
  hideCard();
  evTimer = Math.max(evTimer, 9);           // las animaciones automáticas esperan
  if (time - pulseT > 1.6) pulseT = time;   // si ya estaba latiendo, no se reinicia de golpe
  if (time - waveT > 2.8) waveT = time + 0.4;
  for (let k = 0; k < 4; k++) later(250 + k * 320, () => { const a = rnd() * TAU; firework([Math.cos(a) * 30, STAR_Y + 8 + rnd() * 26, Math.sin(a) * 30], now() / 1000, k % 2 === 0); });
  showFinalText();
  const tok = ++finalTok;
  later(7000, () => { if (tok === finalTok) $('finalText').classList.remove('on'); });
  return true;
}

function toStar() {
  const ang = Math.atan2(eye[2], eye[0]) + 0.9, d = PORT ? 62 : 46;
  const view = () => ({ e: [Math.cos(ang) * d, STAR_Y + 3, Math.sin(ang) * d], t: [0, STAR_Y, 0] });
  moveTo(view, 4.2, () => {
    setLock(view);
    cine('Tocá la estrella ⭐', 99999);
    waitingTap = () => { waitingTap = null; $('cine').classList.remove('on'); burst(ang); };
  });
}
function burst(ang) {
  finale = true; starBurst = now();
  // plano final: la cima del árbol de frente, un poco más lejos, con espacio para el texto
  const d = PORT ? 150 : 105;
  const E = [Math.cos(ang) * d, STAR_Y + 4, Math.sin(ang) * d], Tt = [0, STAR_Y + 4, 0];
  moveTo(() => ({ e: E, t: Tt }), 2.6, () => setLock(() => ({ e: E, t: Tt })));
  fontsReady.then(buildTextTargets);
  later(700, () => { textOn = true; textFadeT = 0; });
  fwTimer = 1.2;
  later(6500, showFinalText);
  later(9500, () => {
    // el texto se desvanece, la estrella se vuelve a armar y la cámara se aleja para ver todo el árbol
    textFadeT = now(); starBurst = -1; starAppear = now(); finale = false;
    const D = PORT ? 270 : 205;
    moveTo(() => camAt(ang + 0.5, 66, D, 58), 4.5, () => {
      orbit = { a: ang + 0.5, y: 66, d: D, look: 58, va: 0, t0: now() }; lockFn = null; evTimer = 2.5;
      $('againBtn').classList.add('on'); $('hint').textContent = 'Girá el árbol y tocá las esferas o la estrella ✨'; $('hint').classList.add('on');
      later(6000, () => $('hint').classList.remove('on'));
    });
    later(9000, () => $('finalText').classList.remove('on'));
  });
}
$('againBtn').onclick = () => {
  timers.length = 0; // nada pendiente de la vuelta anterior
  $('againBtn').classList.remove('on'); $('finalText').classList.remove('on'); $('hint').classList.remove('on'); hideCard();
  textOn = false; finale = false; started = false; starAppear = 0; textFadeT = 0; waitingTap = null; shot = null; lockFn = null;
  later(400, begin);
};

/* =========================================================
   Clips: el video va siempre sin sonido y el audio se reproduce aparte con Web Audio,
   que queda habilitado con el toque de "Empezar". Así en iPhone suena aunque el clip
   aparezca segundos después. Suena la primera pasada; después sigue en bucle en silencio.
   ========================================================= */
let actx = null, musicGain = null, clipSrc = null, clipToken = 0;
const clipBuf = [];
const vid = $('oVideo'), clipBox = $('oClip');
function initAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || actx) return;
  actx = new AC();
  actx.resume().catch(() => {});
  const b = actx.createBuffer(1, 1, 22050), s0 = actx.createBufferSource(); // destraba el audio en iOS
  s0.buffer = b; s0.connect(actx.destination); s0.start(0);
  if (audio) {
    try { musicGain = actx.createGain(); musicGain.gain.value = 0; actx.createMediaElementSource(audio).connect(musicGain).connect(actx.destination); } catch { musicGain = null; }
  }
  // los sonidos de los clips se bajan y decodifican de a uno, sin competir con el árbol
  let chain = Promise.resolve();
  CONFIG.esferas.forEach((e, i) => {
    if (!e.clip) return;
    clipBuf[i] = chain = chain.then(() => fetch(`${e.clip}.m4a`))
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((a) => new Promise((res, rej) => actx.decodeAudioData(a, res, rej)))
      .catch(() => null);
  });
}
function ramp(param, v, sec) { const t = actx.currentTime; param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(v, t + sec); }
function duck(on) { if (musicGain) ramp(musicGain.gain, on ? 0.15 : 1, on ? 0.5 : 1.2); }
function playClip(i) {
  stopClip();
  const e = CONFIG.esferas[i];
  if (!e.clip) { clipBox.classList.remove('on'); vid.removeAttribute('src'); return; }
  const token = clipToken;
  // portada del clip nuevo de fondo; el video aparece recién cuando el nuevo ya se está reproduciendo
  clipBox.style.backgroundImage = `url("${e.clip}.jpg")`;
  vid.src = `${e.clip}.mp4`; vid.muted = true; vid.loop = true;
  clipBox.classList.add('on');
  const onPlaying = async () => {
    vid.removeEventListener('playing', onPlaying);
    if (token === clipToken) vid.classList.add('ready');
    if (!actx || !clipBuf[i]) return;
    const buf = await clipBuf[i];
    if (!buf || token !== clipToken || vid.paused) return;
    const at = vid.currentTime; // si el sonido tardó en estar listo, arranca donde va el video
    if (at > buf.duration - 0.2) return;
    const src = actx.createBufferSource(), g = actx.createGain();
    src.buffer = buf; src.connect(g).connect(actx.destination);
    src.start(0, at);
    clipSrc = { src, g }; duck(true);
    src.onended = () => { if (clipSrc && clipSrc.src === src) { clipSrc = null; duck(false); } };
  };
  vid.addEventListener('playing', onPlaying);
  vid.play().catch(() => {});
}
function stopClip() {
  clipToken++;
  if (clipSrc) { const { src, g } = clipSrc; clipSrc = null; ramp(g.gain, 0, 0.3); try { src.stop(actx.currentTime + 0.35); } catch {} duck(false); }
  vid.classList.remove('ready');
  if (!vid.paused) vid.pause();
  vid.removeAttribute('src'); vid.load(); // el reproductor queda vacío: el clip anterior no puede reaparecer
  clipBox.style.backgroundImage = 'none';
}

/* =========================================================
   Cuadro a cuadro
   ========================================================= */
// altura hasta donde el árbol ya está armado (las esferas y luces aparecen detrás de ese frente)
function frontFrom(asm) { return (((asm - 0.2) / 0.62 - 0.15) / 0.5 - 0.04) * 125; }
let lastYaw = 0, yawU = 0; // ángulo acumulado: la aurora no salta al dar la vuelta
const RX = new THREE.Vector3(), UY = new THREE.Vector3(), FWD = new THREE.Vector3();

function update(rdt) {
  const dt = Math.min(0.05, rdt);
  clockMs += Math.min(rdt, 0.1) * 1000;
  runTimers();
  const nowMs = now(), time = nowMs / 1000, T = started ? (nowMs - T0) / 1000 : 0;

  /* armado del árbol */
  const asm = started ? clamp((T - 0.6) / 8.5, 0, 1) : 0;
  front = started ? frontFrom(asm) : -99;
  aur = smooth(0.5, 5, T);

  /* cámara */
  if (shot) {
    const x = clamp((nowMs - shot.t0) / 1000 / shot.dur, 0, 1), k = shot.ease(x);
    if (shot.custom) shot.custom(k, x);
    else {
      const s = shot.fn(), hv = h10(x) * shot.dur;
      eye = vlerp(shot.fromE, s.e, k).map((v, i) => v + shot.v0[i] * hv);
      tgt = vlerp(shot.fromT, s.t, k);
    }
    if (x >= 1) { const d = shot.done; shot = null; d && d(); }
  } else if (orbit) {
    const auto = 0.08 * smooth(0, 2.5, (nowMs - orbit.t0) / 1000);
    if (ptrs.size) { orbit.va = dt > 0 ? lerp(orbit.va, dragA / dt, 0.5) : orbit.va; }
    else { orbit.a += orbit.va * dt; orbit.va = lerp(orbit.va, auto, 1 - Math.exp(-dt * 1.4)); }
    dragA = 0;
    eye = [Math.cos(orbit.a) * orbit.d, orbit.y, Math.sin(orbit.a) * orbit.d];
    tgt = [0, orbit.look + (orbit.y - 66) * 0.5, 0];
  } else if (lockFn) {
    const s = lockFn(), amp = smooth(0, 1.5, (nowMs - lockT0) / 1000); // la "respiración" entra de a poco: sin salto
    eye = [s.e[0] + Math.sin(time * 0.5) * 0.8 * amp, s.e[1] + Math.sin(time * 0.7) * 0.5 * amp, s.e[2]]; tgt = s.t;
  }
  if (dt > 0) { for (let i = 0; i < 3; i++) velE[i] = lerp(velE[i], (eye[i] - prevE[i]) / dt, 0.5); }
  prevE = eye.slice();

  ORN.forEach((o, i) => { o.glow = lerp(o.glow, i === activeOrn || nowMs - o.flashT < 900 ? 1 : 0, dt * 3); ornSG.array[i * 2 + 1] = o.glow; });
  ornSG.needsUpdate = true;
  if (orbit) runEvents(rdt, time);

  camera.position.set(eye[0], eye[1], eye[2]);
  camera.lookAt(tgt[0], tgt[1], tgt[2]);
  camera.updateMatrixWorld();
  const me = camera.matrixWorld.elements;
  RX.set(me[0], me[1], me[2]); UY.set(me[4], me[5], me[6]); FWD.set(-me[8], -me[9], -me[10]);

  /* uniforms */
  const yaw = Math.atan2(FWD.z, FWD.x); let dy = yaw - lastYaw; dy -= TAU * Math.round(dy / TAU); lastYaw = yaw; yawU += dy;
  skyU.uTime.value = time; skyU.uYaw.value = yawU; skyU.uPitch.value = -FWD.y * 0.9;
  skyU.uAur.value = (started ? aur : 0.35) * (1 + 1.3 * Math.exp(-Math.pow((time - aurT - 2.5) / 1.6, 2)));
  skyStarsU.uTime.value = time;
  snow.material.uniforms.uTime.value = time;
  const inv = camera.matrixWorldInverse;
  treeU.uTime.value = time; treeU.uAssemble.value = asm; treeU.uBreath.value = smooth(8, 11, T);
  treeU.uKey.value.copy(KEY_W).transformDirection(inv); treeU.uRim.value.copy(RIM_W).transformDirection(inv);

  const ornA = smooth(3, 7, T);
  ornU.uFront.value = front; ornU.uOrnA.value = started ? ornA : 0; ornU.uTime.value = time;
  const lu = lights.material.uniforms; lu.uTime.value = time; lu.uFront.value = front; lu.uWaveT.value = waveT;
  lights.visible = started;

  floorA([0, -0.2, 0], 150, [0.16, 0.24, 0.32], started ? 0.9 : 0);
  floorB([0, 0.1, 0], 60, [0.25, 0.35, 0.3], smooth(1, 5, T) * 0.8);
  rootGlow([0, 3, 0], 34, [0.3, 0.6, 0.55], 0.25 * smooth(1, 5, T));

  /* estrella de la punta */
  const sOn = started ? smooth(TOP - 4, TOP + 14, front) : 0;
  const bt = starBurst > 0 ? (nowMs - starBurst) / 1000 : -1;
  const ap = starAppear > 0 ? clamp((nowMs - starAppear) / 1500, 0, 1) : 1, apE = ap < 1 ? 1 + 2.25 * Math.pow(ap - 1, 3) + 1.25 * Math.pow(ap - 1, 2) : 1;
  const pk = Math.exp(-Math.pow((time - pulseT) / 0.25, 2));
  const sScale = (bt < 0 ? apE : bt < 0.35 ? 1 + bt * 1.2 : Math.max(0, 1.42 - (bt - 0.35) * 2.2)) * (1 + pk * 0.35);
  const sAlpha = sOn * (bt < 0 ? Math.min(1, ap * 3) : 1 - smooth(0.35, 0.9, bt));
  const glowA = (bt < 0 ? 0.5 + 0.15 * Math.sin(time * 2.4) + pk * 1.4 + (ap < 1 ? (1 - ap) * 1.2 : 0) : 1.6 * Math.exp(-bt * 2.5)) * sOn;
  const gs = 22 + (bt > 0 ? bt * 60 : 0) + pk * 30;
  starGlow([0, STAR_Y, 0], gs, [1, 0.78, 0.4], glowA);
  const rt = time - pulseT;
  starRing([0, STAR_Y, 0], 10 + rt * 90, [1, 0.85, 0.55], rt > 0 && rt < 1.6 ? 0.5 * (1 - rt / 1.6) : 0);
  star.visible = sAlpha > 0.01;
  starU.uTime.value = time; starU.uAng.value = time * 0.6; starU.uAlpha.value = sAlpha; starU.uK.value = STAR_R * sScale * (1 + 0.04 * Math.sin(time * 2.4));

  /* texto con luces */
  const txA = textFadeT > 0 ? 1 - smooth(0, 2.2, (nowMs - textFadeT) / 1000) : 1;
  if (textOn && txA <= 0) textOn = false;
  text.visible = textOn;
  if (textOn) {
    const tdist = 60, half = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * tdist, ww = 2 * half * (W / H) * (PORT ? 0.92 : 0.62), up = half * (PORT ? 0.32 : 0.28);
    textU.uC.value.set(eye[0], eye[1], eye[2]).addScaledVector(FWD, tdist).addScaledVector(UY, up);
    textU.uRX.value.copy(RX); textU.uUY.value.copy(UY); textU.uWW.value = ww;
    textU.uBt.value = Math.max(0, bt); textU.uTime.value = time; textU.uTxA.value = txA;
  }

  /* fuegos artificiales */
  if (finale) { fwTimer -= rdt; if (fwTimer <= 0 && bt > 1.5) { fwTimer = 0.5 + rnd() * 0.7; const a = rnd() * TAU; firework([Math.cos(a) * 40, STAR_Y + 10 + rnd() * 40, Math.sin(a) * 40], time); } }
  fw.material.uniforms.uTime.value = time;
  fw.material.uniforms.uSize.value = (orbit ? 330 : 150) * DPR;

  /* remolino y estrella fugaz */
  const st = time - swirlT;
  swirl.visible = st > 0 && st < 5.2; swirl.material.uniforms.uSt.value = st;
  const sh = time - shootT;
  shoot.visible = sh > 0 && sh < 1.8; shoot.material.uniforms.uK.value = sh / 1.6;
}

/* ---------- tamaño y calidad ---------- */
function resize() {
  const Q = QUALITY[quality];
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight); PORT = H > W;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q[0]));
  DPR = renderer.getPixelRatio();
  renderer.setSize(W, H); composer.setPixelRatio(DPR); composer.setSize(W, H);
  bloom.enabled = Q[1]; bloom.setSize(W / 2, H / 2);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  skyU.uAspect.value = W / H; skyStarsU.uDPR.value = DPR;
  for (const [m, base] of sized) { m.uniforms.uSize.value = base * DPR; m.uniforms.uMaxPt.value = 26 * DPR; }
  treeU.uSize.value = 165 * DPR; treeU.uMaxPt.value = 7.5 * DPR;
  if (tree) tree.geometry.setDrawRange(0, Math.floor(tree.userData.count * Q[2]));
}
addEventListener('resize', resize);

const FRAME_MS = 1000 / 60; // tope de 60 fps (en pantallas de 120 Hz ahorra batería)
let lastFrame = 0, rafId = 0, running = true, perfSum = 0, perfN = 0, perfSince = 0;
const frozen = qp.has('freeze');
function adapt(rt, rdt) {
  if (!started || rt < perfSince || quality >= QUALITY.length - 1 || rdt <= 0) return;
  perfSum += rdt; perfN++;
  if (perfN >= 75) {
    if (perfN / perfSum < 40) { quality++; resize(); perfSince = rt + 1500; }
    perfSum = 0; perfN = 0;
  }
}
function frame(rt) {
  if (!running) return;
  rafId = requestAnimationFrame(frame);
  if (lastFrame && rt - lastFrame < FRAME_MS - 1) return;
  const rdt = lastFrame ? Math.min(0.5, (rt - lastFrame) / 1000) : 0;
  lastFrame = rt;
  adapt(rt, rdt);
  if (!frozen) update(rdt);
  composer.render();
}

/* =========================================================
   Música e inicio
   ========================================================= */
let audio = null, userMuted = false;
if (CONFIG.musica) { audio = new Audio(CONFIG.musica); audio.preload = 'auto'; audio.loop = true; }
function fadeAudioIn() {
  if (musicGain) { ramp(musicGain.gain, 1, 2.5); return; } // en iPhone audio.volume no hace nada: se usa Web Audio
  const t0 = performance.now();
  (function stepVol() { const k = clamp((performance.now() - t0) / 2500, 0, 1); audio.volume = k; if (k < 1) requestAnimationFrame(stepVol); })();
}
const spotM = !CONFIG.musica && (CONFIG.spotify || '').match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track|artist)\/([A-Za-z0-9]+)/);
const spotBox = $('spotBox');
function startShow() {
  if (started || !tree) return;
  $('intro').classList.add('out');
  initAudio();
  if (audio) {
    // en iPhone el audio solo arranca dentro del toque del usuario: por eso se llama acá
    audio.volume = musicGain ? 1 : 0; audio.currentTime = 0;
    audio.play().then(() => { fadeAudioIn(); $('musicBtn').classList.add('on'); }).catch(() => {});
  }
  if (spotM) {
    spotBox.classList.add('fade');
    setTimeout(() => { spotBox.classList.remove('intro', 'fade'); spotBox.removeAttribute('style'); spotBox.classList.add('panel'); $('musicBtn').classList.add('on'); }, 1500);
  }
  perfSince = performance.now() + 2500;
  later(900, begin);
}
$('go').onclick = startShow; $('noMusic').onclick = startShow;
$('musicBtn').onclick = () => {
  if (spotM) { spotBox.classList.toggle('open'); return; }
  if (!audio) return;
  userMuted = !audio.paused;
  if (userMuted) audio.pause(); else audio.play().catch(() => {});
  $('musicBtn').classList.toggle('muted', userMuted);
};
if (spotM) {
  document.body.classList.add('spotify'); spotBox.classList.add('intro');
  const place = () => { if (!spotBox.classList.contains('intro')) return; const r = $('spotSlot').getBoundingClientRect(); Object.assign(spotBox.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); };
  place(); addEventListener('resize', place); const pi = setInterval(() => (started ? clearInterval(pi) : place()), 400);
  window.onSpotifyIframeApiReady = (API) => API.createController($('spotEmbed'), { uri: `spotify:${spotM[1]}:${spotM[2]}`, width: '100%', height: 152, theme: 'dark' },
    (c) => c.addListener('playback_update', (e) => { if (e && e.data && !e.data.isPaused && !e.data.isBuffering) startShow(); }));
  const sc = document.createElement('script'); sc.src = 'https://open.spotify.com/embed/iframe-api/v1'; sc.async = true; document.head.appendChild(sc);
}

// si cambia de app o de pestaña: todo se pausa (animación, historia y música) y sigue donde quedó
document.addEventListener('visibilitychange', () => {
  running = !document.hidden;
  cancelAnimationFrame(rafId);
  if (running) {
    lastFrame = 0; perfSince = performance.now() + 1500; perfSum = 0; perfN = 0;
    if (audio && started && !userMuted) audio.play().catch(() => {});
    if (actx) actx.resume().catch(() => {});
    if (clipBox.classList.contains('on') && $('orn').classList.contains('on')) vid.play().catch(() => {});
    rafId = requestAnimationFrame(frame);
  } else {
    if (audio) audio.pause();
    if (actx) actx.suspend().catch(() => {});
    vid.pause();
  }
});

resize();
rafId = requestAnimationFrame(frame);
loadTree().then((b) => {
  addTree(b);
  const go = $('go'); go.disabled = false; go.innerHTML = '<span class="label">Empezar ✨</span>';
  window.__ready = true;
});

// modo diagnóstico: agregar ?debug al link para ver la placa de video y los fps
if (qp.has('debug')) {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;top:8px;padding:8px 10px;background:rgba(0,0,0,.7);color:#dfe;font:12px/1.5 monospace;border-radius:6px;z-index:9;max-width:90vw;white-space:pre-wrap;pointer-events:none';
  document.body.appendChild(box);
  let frames = 0, t0 = performance.now();
  (function tick() {
    frames++;
    const n = performance.now();
    if (n - t0 > 1000) {
      box.textContent = `GPU: ${gpu}\nfps: ${Math.round((frames * 1000) / (n - t0))}\npartículas: ${tree ? tree.geometry.drawRange.count.toLocaleString('es') : '…'}\ncalidad: nivel ${quality} de ${QUALITY.length - 1}`;
      frames = 0; t0 = n;
    }
    requestAnimationFrame(tick);
  })();
}

// para pruebas: avanzar la historia sin depender del tiempo real
window.__app = {
  start: startShow, step(sec) { for (let i = 0; i < Math.round(sec / 0.05); i++) update(0.05); },
  tap: () => waitingTap && waitingTap(), next: () => $('oNext').click(), starXY: () => screenOf([0, STAR_Y, 0]), final: () => $('finalText').classList.contains('on'),
  clip: () => ({ playing: !vid.paused, src: vid.getAttribute('src'), sound: !!clipSrc, ctx: actx && actx.state }),
  state: () => ({ step, started, shot: !!shot, orbit: !!orbit, front, T: (now() - T0) / 1000 }),
};

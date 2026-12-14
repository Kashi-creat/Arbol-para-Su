// Generador procedural del árbol en partículas (mismo motor que el ramo de lirios):
// cada partícula tiene posición, normal, color, tamaño, si brilla sola (vetas) y su sombra/oclusión.
// No depende de Three.js para poder correr dentro de un Web Worker sin trabar la página.

export const DIM = { TOP: 112, BASE_F: 16, RMAX: 44, TIERS: 7 };
const { TOP, BASE_F, RMAX, TIERS } = DIM;
const TAU = Math.PI * 2;

// luz de luna, de arriba a la izquierda y un poco hacia la cámara (en coordenadas del mundo)
export const KEY_LIGHT = (() => { const v = [-0.5, 0.8, 0.45], l = Math.hypot(...v); return v.map((x) => x / l); })();

export function coneR(y) { return RMAX * Math.max(0, 1 - (y - BASE_F) / (TOP - BASE_F)); }
// cada piso se abre hacia abajo (forma de árbol de Navidad por niveles)
export function skirtR(y) {
  if (y < BASE_F) return 0;
  const h = (TOP - BASE_F) / TIERS, k = (y - BASE_F) / h, f = k - Math.floor(k);
  const yb = BASE_F + Math.floor(k) * h;
  return coneR(yb) * (1.08 - 0.42 * f) + 2;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildTree({ big = true, density = 1, seed = 11 } = {}) {
  const R = mulberry32(seed);
  const gauss = () => (R() + R() + R() + R() - 2) * 0.87;
  const NF = Math.round((big ? 84000 : 58000) * density);
  const NT = Math.round((big ? 9000 : 6500) * density);
  const NR = Math.round((big ? 12000 : 9000) * density);
  const count = NF + NT + NR;

  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const misc = new Float32Array(count * 2); // tamaño, fase del titileo
  const emi = new Float32Array(count);      // cuánto brilla sola (vetas mágicas)
  let i = 0;
  function push(x, y, z, nx, ny, nz, c, size, e) {
    const l = Math.hypot(nx, ny, nz) || 1, j = (R() - 0.5) * 0.08; // micro-variación de color
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    nrm[i * 3] = nx / l; nrm[i * 3 + 1] = ny / l; nrm[i * 3 + 2] = nz / l;
    col[i * 3] = c[0] * (1 + j); col[i * 3 + 1] = c[1] * (1 + j); col[i * 3 + 2] = c[2] * (1 + j);
    misc[i * 2] = size; misc[i * 2 + 1] = R(); emi[i] = e; i++;
  }

  // ---------- follaje: ramas en espiral por pisos, más densas en la superficie ----------
  for (let n = 0; n < NF; n++) {
    const y = BASE_F + Math.pow(R(), 1.15) * (TOP - BASE_F);
    const Rr = skirtR(y), tier = Math.floor((y - BASE_F) / ((TOP - BASE_F) / TIERS));
    const branches = 9 + tier;
    const br = Math.floor(R() * branches);
    const a = (br / branches) * TAU + tier * 0.7 + gauss() * 0.16 + y * 0.02;
    const out = 0.55 + 0.45 * Math.sqrt(R()), rr = Rr * out;
    const droop = out * 3.5;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr, yy = y - droop + gauss() * 0.8;
    // normal: hacia afuera de la rama, un poco hacia arriba, con desorden de aguja
    const nx = Math.cos(a) + (R() - 0.5) * 1.1, ny = 0.55 + (R() - 0.5) * 0.9, nz = Math.sin(a) + (R() - 0.5) * 1.1;
    const g = R();
    let c = g < 0.5 ? [0.16, 0.74, 0.44] : g < 0.85 ? [0.12, 0.6, 0.52] : [0.34, 0.9, 0.58];
    const tipLight = 0.78 + 0.32 * out; // las puntas de las ramas un poco más claras
    c = c.map((v) => v * tipLight);
    if (R() < 0.09 * out) { // nieve en las puntas
      push(x, yy + 0.4, z, nx * 0.3, 1, nz * 0.3, [0.86, 0.94, 1.0], 1.3 + R() * 1.1, 0.12);
    } else {
      push(x, yy, z, nx, ny, nz, c, 1.1 + R() * 1.3, 0);
    }
  }

  // ---------- tronco retorcido con vetas de luz dorada ----------
  for (let n = 0; n < NT; n++) {
    const y = R() * (TOP - 30);
    const r = (6.2 - y * 0.04) * (0.9 + R() * 0.15) + (y < 8 ? (8 - y) * 0.7 : 0);
    const vein = R() < 0.3;
    const a = vein ? (Math.floor(R() * 7) / 7) * TAU + y * 0.07 + gauss() * 0.04 : R() * TAU + y * 0.07;
    if (vein) push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a), 0.1, Math.sin(a), [1, 0.72, 0.35], 1.4, 0.95);
    else push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a), 0.1, Math.sin(a), [0.5, 0.3, 0.17], 1.1, 0);
  }

  // ---------- raíces de Yggdrasil: se abren por el piso con vetas mágicas ----------
  const ROOTS = 9;
  for (let n = 0; n < NR; n++) {
    const k = n % ROOTS, t = Math.pow(R(), 0.8);
    const a0 = (k / ROOTS) * TAU + 0.3, a = a0 + t * 0.9 * (k % 2 ? 1 : -1) + Math.sin(t * 6 + k) * 0.08;
    const r = 5 + t * (55 + (k % 3) * 12);
    const th = (1 - t) * 2.6 + 0.3;
    const y = Math.max(0.2, 6 * Math.exp(-t * 4) + gauss() * th * 0.4);
    const off = gauss() * th;
    const x = Math.cos(a) * r + Math.cos(a + 1.57) * off, z = Math.sin(a) * r + Math.sin(a + 1.57) * off;
    // normal: arriba y hacia el costado de la raíz, según de qué lado del lomo esté
    const side = Math.sign(off) || 1;
    const nx = Math.cos(a + 1.57) * side * 0.8, nz = Math.sin(a + 1.57) * side * 0.8;
    if (R() < 0.55) push(x, y, z, nx, 1, nz, k % 2 ? [0.45, 0.95, 1] : [1, 0.8, 0.4], 1.8, 1.1 - t * 0.55);
    else push(x, y, z, nx, 1, nz, [0.62, 0.38, 0.2], 1.3, 0);
  }

  // mezclamos el orden: si el celular necesita dibujar menos partículas, se recorta parejo
  // (antes se cortaba la lista por el final y desaparecían las raíces y el tronco)
  for (let a = count - 1; a > 0; a--) {
    const b = Math.floor(R() * (a + 1));
    swap(pos, a, b, 3); swap(nrm, a, b, 3); swap(col, a, b, 3); swap(misc, a, b, 2); swap(emi, a, b, 1);
  }
  const rnd = new Float32Array(count);
  for (let k = 0; k < count; k++) rnd[k] = R();
  const occ = computeOcclusion(pos, count);
  return { pos, nrm, col, misc, emi, rnd, occ, count };
}

function swap(arr, a, b, n) {
  for (let k = 0; k < n; k++) { const t = arr[a * n + k]; arr[a * n + k] = arr[b * n + k]; arr[b * n + k] = t; }
}

// ---------- sombras propias + oclusión ambiental vía grilla de densidad (igual que en el ramo) ----------
function computeOcclusion(pos, count) {
  const min = [-92, -4, -92], cell = 2.4;
  const nx = Math.ceil(184 / cell), ny = Math.ceil(130 / cell), nz = Math.ceil(184 / cell);
  const grid = new Float32Array(nx * ny * nz);
  for (let p = 0; p < count; p++) {
    const i = Math.floor((pos[p * 3] - min[0]) / cell), j = Math.floor((pos[p * 3 + 1] - min[1]) / cell), k = Math.floor((pos[p * 3 + 2] - min[2]) / cell);
    if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) grid[(j * nz + k) * nx + i] += 1;
  }
  // normalizar por la densidad típica de una celda ocupada
  let sum = 0, used = 0; for (let i = 0; i < grid.length; i++) if (grid[i] > 0) { sum += grid[i]; used++; }
  const typical = sum / Math.max(1, used);
  for (let i = 0; i < grid.length; i++) grid[i] = Math.min(grid[i] / typical, 3);
  const g = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) ? 0 : grid[(j * nz + k) * nx + i];
  const sample = (x, y, z) => { // trilineal: sombras suaves, sin bloques
    const fx = (x - min[0]) / cell - 0.5, fy = (y - min[1]) / cell - 0.5, fz = (z - min[2]) / cell - 0.5;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
    const a = g(i, j, k) * (1 - u) + g(i + 1, j, k) * u, b = g(i, j + 1, k) * (1 - u) + g(i + 1, j + 1, k) * u;
    const c = g(i, j, k + 1) * (1 - u) + g(i + 1, j, k + 1) * u, d = g(i, j + 1, k + 1) * (1 - u) + g(i + 1, j + 1, k + 1) * u;
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w;
  };
  const L = KEY_LIGHT, out = new Float32Array(count * 2), dirs = [];
  for (let i = 0; i < 12; i++) { // direcciones en esfera (Fibonacci)
    const y = 1 - ((i + 0.5) / 12) * 2, r = Math.sqrt(1 - y * y), th = i * 2.39996;
    dirs.push([Math.cos(th) * r, y, Math.sin(th) * r]);
  }
  for (let p = 0; p < count; p++) {
    const x = pos[p * 3], y = pos[p * 3 + 1], z = pos[p * 3 + 2];
    let acc = 0; // sombra: marchar hacia la luz
    for (let s = 1; s <= 14; s++) {
      const d = cell * (0.8 + s * 1.25);
      acc += sample(x + L[0] * d, y + L[1] * d, z + L[2] * d) * (1 - s / 18);
    }
    let ao = 0; // oclusión: cuánta materia hay alrededor
    for (const dd of dirs) {
      ao += sample(x + dd[0] * cell * 2.2, y + dd[1] * cell * 2.2, z + dd[2] * cell * 2.2) * 0.6;
      ao += sample(x + dd[0] * cell * 4.8, y + dd[1] * cell * 4.8, z + dd[2] * cell * 4.8) * 0.4;
    }
    out[p * 2] = Math.exp(-acc * 0.32);
    out[p * 2 + 1] = 1 / (1 + Math.max(0, ao / dirs.length - 0.3) * 1.3);
  }
  return out;
}

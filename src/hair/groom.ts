import { BEARD_CM, CM, type Look } from '../looks.ts';
import type { Head } from './head.ts';

/** Точек в пряди. Единица длины сетки - 4,8 см. */
export const K = 20;
const UNIT = 4.8, GUIDES = 1700;

/* ---------- Математика ---------- */
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, a = 0, b = 1): number => v < a ? a : v > b ? b : v;
const step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function random(seed: number): () => number {
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/* ---------- Где растут волосы ---------- */
/** Линия роста: угол от лица (0) до затылка (180) - минимальная высота */
const LINE = [[0, 3.05], [22, 3.1], [36, 3.02], [46, 2.7], [53, 2.2], [57, 1.75], [59, 1.05], [68, 1.0], [71, 1.75], [76, 2.0], [92, 1.98], [102, 1.75], [109, 0.95], [122, 0.35], [145, 0.02], [180, -0.08]] as const;
function lineAt(x: number, z: number): number {
  const a = Math.atan2(Math.abs(x), z) * 180 / Math.PI;
  let i = 1; while (i < LINE.length - 1 && LINE[i][0] < a) i++;
  const [a0, y0] = LINE[i - 1], [a1, y1] = LINE[i];
  return mix(y0, y1, clamp((a - a0) / (a1 - a0)));
}
const scalp = (x: number, y: number, z: number): number => y - lineAt(x, z) - 0.035 * Math.sin(x * 9 + z * 5) * Math.sin(x * 5.3 - z * 11);

/** Борода и усы: положительное число внутри */
function beardMask(x: number, y: number, z: number): number {
  const ax = Math.abs(x), a = Math.atan2(ax, z) * 180 / Math.PI;
  if (z < 0.42 || a > 71) return -1;
  const cheek = a > 58 ? 1.15 : mix(0.5, 1.05, step(17, 58, a) ** 1.3), neck = mix(0.05, -0.98, step(0.45, 1.75, z));
  const lips = Math.hypot(ax / 0.62, (y - 0.43) / 0.2) - 1;
  const jaw = Math.min(cheek - y, y - neck);
  const moustache = Math.min(0.66 - ax, 0.84 - y + ax * -0.12, y - 0.45);
  return Math.min(Math.max(jaw, moustache), lips * 0.3);
}
/** Верх головы: 1, виски и затылок: 0 */
const topZone = (x: number, y: number, z: number): number => {
  const front = step(0.9, 1.6, z) * step(2.5, 2.9, y), back = step(-0.2, -1.7, z);
  return Math.max(front, step(2.6, mix(3.45, 4.1, back), y + 0.08 * (1.4 - Math.abs(x))));
};

/** Длина волоса в точке кожи, см */
function lengthAt(l: Look, x: number, y: number, z: number): number {
  const line = lineAt(x, z), t = topZone(x, y, z), top = CM[l.top];
  let side: number = CM[l.side];
  if (l.fade) {
    const [a, b] = [[0, 0], [line, line + 0.75], [Math.max(line, 1.0), 2.45], [Math.max(line, 1.9), 2.95]][l.fade];
    side *= step(a, Math.max(b, a + 0.4), y) ** 1.4;
  }
  return mix(side, top, t);
}

/* ---------- Подготовка: корни и соседи, один раз ---------- */
interface Roots { n: number; p: Float32Array; nor: Float32Array; rnd: Float32Array }
export interface Rig { head: Head; hair: Roots; guides: Roots; near: Uint16Array; w: Float32Array; beard: Roots; brows: Roots; count: number; normals: Float32Array<ArrayBuffer> }

function scatter(h: Head, count: number, seed: number, keep: (x: number, y: number, z: number, r: number) => boolean): Roots {
  const rnd = random(seed), { pos, nor, index } = h, tris: number[] = [], sum: number[] = []; let area = 0;
  const v = (t: number, k: number, c: number): number => pos[index[t + k] * 3 + c];
  for (let t = 0; t < index.length; t += 3) {
    const cx = (v(t, 0, 0) + v(t, 1, 0) + v(t, 2, 0)) / 3, cy = (v(t, 0, 1) + v(t, 1, 1) + v(t, 2, 1)) / 3, cz = (v(t, 0, 2) + v(t, 1, 2) + v(t, 2, 2)) / 3;
    if (![0, 1, 2].some(k => keep(v(t, k, 0), v(t, k, 1), v(t, k, 2), 0)) && !keep(cx, cy, cz, 0)) continue;
    const a = [0, 1, 2].map(c => v(t, 1, c) - v(t, 0, c)), b = [0, 1, 2].map(c => v(t, 2, c) - v(t, 0, c));
    area += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2; tris.push(t); sum.push(area);
  }
  const P: number[] = [], N: number[] = [], R: number[] = [];
  for (let i = 0, j = 0; i < count; i++) {
    const goal = (i + rnd()) / count * area; while (j < sum.length - 1 && sum[j] < goal) j++;
    let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const t = tris[j], q = [0, 1, 2].map(c => v(t, 0, c) * (1 - u - w) + v(t, 1, c) * u + v(t, 2, c) * w), r = rnd();
    if (!keep(q[0], q[1], q[2], r)) continue;
    const n = [0, 1, 2].map(c => nor[index[t] * 3 + c] * (1 - u - w) + nor[index[t + 1] * 3 + c] * u + nor[index[t + 2] * 3 + c] * w), m = Math.hypot(...n) || 1;
    P.push(...q); N.push(n[0] / m, n[1] / m, n[2] / m); R.push(rnd(), rnd(), rnd(), rnd());
  }
  return { n: P.length / 3, p: new Float32Array(P), nor: new Float32Array(N), rnd: new Float32Array(R) };
}

export function makeRig(head: Head, amount: number): Rig {
  const onScalp = (x: number, y: number, z: number, r: number): boolean => scalp(x, y, z) > r * r * 0.26 && !(Math.abs(x) > 1.52 && y < 1.95);
  const hair = scatter(head, amount, 7, onScalp), guides = scatter(head, GUIDES, 21, (x, y, z) => onScalp(x, y, z, 0));
  const beard = scatter(head, amount * 0.3, 33, (x, y, z, r) => beardMask(x, y, z) > r * r * 0.2);
  const brows = scatter(head, 1500, 45, (x, y, z, r) => {
    const a = Math.abs(x), mid = 1.98 + 0.13 * step(0.25, 0.8, a) - 0.12 * step(0.85, 1.2, a);
    return z > 1 && a > 0.3 && a < 1.16 && Math.abs(y - mid) < (0.085 - 0.05 * step(0.6, 1.16, a)) * (1 - r * 0.5);
  });
  const near = new Uint16Array(hair.n * 3), w = new Float32Array(hair.n * 3);
  // соседние направляющие ищем по сетке
  const cell = 0.4, grid = new Map<number, number[]>(), key = (x: number, y: number, z: number): number => (Math.floor(x / cell) + 32) * 4096 + (Math.floor(y / cell) + 32) * 64 + Math.floor(z / cell) + 32;
  for (let g = 0; g < guides.n; g++) { const k = key(guides.p[g * 3], guides.p[g * 3 + 1], guides.p[g * 3 + 2]); (grid.get(k) ?? grid.set(k, []).get(k)!).push(g); }
  for (let i = 0; i < hair.n; i++) {
    const x = hair.p[i * 3], y = hair.p[i * 3 + 1], z = hair.p[i * 3 + 2], best = [1e9, 1e9, 1e9], id = [0, 0, 0];
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const g of grid.get(key(x + a * cell, y + b * cell, z + c * cell)) ?? []) {
      const d = (guides.p[g * 3] - x) ** 2 + (guides.p[g * 3 + 1] - y) ** 2 + (guides.p[g * 3 + 2] - z) ** 2;
      let s = 0; while (s < 3 && best[s] <= d) s++;
      if (s < 3) { best.splice(s, 0, d); id.splice(s, 0, g); best.length = id.length = 3; }
    }
    for (let s = 0; s < 3; s++) { near[i * 3 + s] = id[s]; w[i * 3 + s] = best[s] > 1e8 ? 0 : 1 / (best[s] + 0.004); }
  }
  const count = hair.n + beard.n + brows.n, normals = new Float32Array(count * 4);
  let o = 0; for (const r of [hair, beard, brows]) for (let i = 0; i < r.n; i++, o++) normals.set([r.nor[i * 3], r.nor[i * 3 + 1], r.nor[i * 3 + 2], r.rnd[i * 4]], o * 4);
  return { head, hair, guides, near, w, beard, brows, count, normals };
}

/* ---------- Поле расстояний до головы ---------- */
const G = 52, LO = [-4.6, -4.4, -3.6], HI = [4.6, 4.8, 3.4], SC = LO.map((v, i) => (G - 1) / (HI[i] - v));
function dist(s: Int8Array, x: number, y: number, z: number): number {
  const fx = clamp((x - LO[0]) * SC[0], 0, G - 1.001), fy = clamp((y - LO[1]) * SC[1], 0, G - 1.001), fz = clamp((z - LO[2]) * SC[2], 0, G - 1.001);
  const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, o = (k * G + j) * G + i;
  const a = s[o] + (s[o + 1] - s[o]) * u, b = s[o + G] + (s[o + G + 1] - s[o + G]) * u, o2 = o + G * G;
  const c = s[o2] + (s[o2 + 1] - s[o2]) * u, d = s[o2 + G] + (s[o2 + G + 1] - s[o2 + G]) * u;
  const e = a + (b - a) * v; return (e + (c + (d - c) * v - e) * w) / 64;
}

/* ---------- Укладка ---------- */
const PART = -0.72;
/** С какой стороны пробора растёт волос; 0 - пробора нет */
function partSide(comb: number, long: boolean, x: number, z: number): number {
  if (z < -1.1) return 0;
  return comb === 1 ? (x > PART ? 1 : -1) : comb === 4 && long ? (x >= 0 ? 1 : -1) : 0;
}
function combAt(comb: number, long: boolean, part: number, top: number, x: number, z: number, n: number[]): number[] {
  const sx = Math.sign(x) || 1, back = step(-0.7, -1.5, z);
  const side = comb === 2 ? [0, -0.75, -0.8] : comb === 0 ? [0, -1, 0.18] : [0, -1, -0.22];
  let t: number[];
  if (comb === 0) t = z > -0.95 ? [x * 0.12, -0.25 - 0.9 * step(0.9, 1.7, z), 1] : [x * 0.5, -0.8, -0.6];
  else if (comb === 1) t = part >= 0 ? [1, 0.12, mix(-0.4, -0.9, back)] : [-0.7, -0.9, -0.3];
  else if (comb === 2) t = [x * 0.1, 0.05, -1];
  else if (comb === 3) t = [n[0] * 0.5, n[1] + 0.3, n[2] * 0.4 + 0.12];
  else if (long) t = [part * 1 || sx * 0.4, -0.1, mix(-0.25, -0.9, back)];
  else { const dx = x + 0.1, dz = z + 0.95, r = Math.hypot(dx, dz) || 1; t = [(dx + dz * 0.5) / r, -0.1, (dz - dx * 0.5) / r]; }
  return [0, 1, 2].map(c => mix(side[c], t[c], top));
}

const isLong = (l: Look): boolean => CM[l.top] > (l.wave === 2 ? 16 : 9);

function growGuides(rig: Rig, l: Look): { pts: Float32Array; len: Float32Array; trim: Float32Array } {
  const { guides: g, head: { sdf } } = rig, pts = new Float32Array(g.n * K * 3), len = new Float32Array(g.n);
  const topCm = CM[l.top], long = isLong(l), trim = new Float32Array(g.n).fill(1), curly = l.wave === 2 && !long, tame = curly ? 0.18 : l.comb === 4 ? 0.7 : mix(0.4, 1, step(12, 22, topCm));
  const edge = CM[l.side] < 5 ? [1.75, 1.9, 2.3, 2.66][l.fade] : -9, curl = l.wave === 2 ? 0.72 : l.wave === 1 ? 0.92 : 1;
  for (let i = 0; i < g.n; i++) {
    const x = g.p[i * 3], y = g.p[i * 3 + 1], z = g.p[i * 3 + 2], n = [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]];
    const top = topZone(x, y, z), part = partSide(l.comb, long, x, z), r = g.rnd[i * 4], cmLen = lengthAt(l, x, y, z);
    const full = Math.max(cmLen, 0.05) / UNIT * curl * mix(0.94, 1.04, g.rnd[i * 4 + 1]), clip = edge + (r - 0.5) * 0.22;
    // второй проход: мастер подстригает то, что свисает ниже перехода
    for (let pass = 0, L = full; pass < 2; pass++) {
    const seg = L / (K - 1), wide = 1.56 + CM[l.side] / UNIT * 0.7 + 0.1 + r * 0.12; let cut = 0; len[i] = L; trim[i] = L / full;
    const c = combAt(l.comb, long, part, top, x, z, n), up = l.comb === 3 ? top : 0;
    const lift = mix(mix(0.8, curly ? 0.86 : 0.36, step(0.8, 4, cmLen)), 1, up), cl = Math.hypot(c[0], c[1], c[2]) || 1;
    let d = [0, 1, 2].map(k => n[k] * lift + c[k] / cl * (1.05 - lift)), m = Math.hypot(...d); d = d.map(v => v / m);
    let px = x, py = y, pz = z;
    const o = i * K * 3; pts[o] = x; pts[o + 1] = y; pts[o + 2] = z;
    const hold = l.comb === 2 ? 0.45 : l.comb === 4 ? 1.1 : 0.7, thick = mix(0.03, 0.2, step(1, 9, cmLen)) * mix(1, 0.7, step(12, 26, cmLen)) * (l.wave === 2 ? 1.5 : 1);
    for (let q = 1; q < K; q++) {
      const s = q * seg, gap = dist(sdf, px, py, pz), near = 1 - step(0.25, 0.8, gap), hug = up || curly ? 0 : step(0.1, 0.45, gap) * (l.comb === 4 ? 0.28 : 0.55);
      const wc = (curly ? 0.4 : 1) * Math.exp(-s * hold) * mix(0.3, 1, near), wg = step(0.25, 2.4, s) * (up ? 0.35 : mix(1, tame, top)) + (up ? 0 : 0.08 * (curly ? 0.3 : 1));
      const fc = combAt(l.comb, long, part, top, px, pz, n), fl = Math.hypot(...fc) || 1;
      const tuck = step(1.9, 0.6, py) * 0.2;
      const t = [fc[0] / fl * wc - px * (tuck + hug), fc[1] / fl * wc - wg - hug * (py > 2.6 ? 0.6 : 0), fc[2] / fl * wc - (pz + 0.2) * (tuck + hug)], k = 1 - Math.exp(-seg * mix(3.4, 1.1, up));
      const tl = Math.hypot(...t) || 1;
      d = d.map((v, c3) => mix(v, t[c3] / tl, k)); m = Math.hypot(...d) || 1; d = d.map(v => v / m);
      let nx = px + d[0] * seg, ny = py + d[1] * seg, nz = pz + d[2] * seg;
      const keep = 0.015 + r * thick * step(0, 0.7, s), at = dist(sdf, nx, ny, nz);
      if (at < keep) {
        const e = 0.12, gx = dist(sdf, nx + e, ny, nz) - dist(sdf, nx - e, ny, nz), gy = dist(sdf, nx, ny + e, nz) - dist(sdf, nx, ny - e, nz), gz = dist(sdf, nx, ny, nz + e) - dist(sdf, nx, ny, nz - e), gl = Math.hypot(gx, gy, gz) || 1, f = (keep - at) / gl;
        nx += gx * f; ny += gy * f; nz += gz * f;
        const ex = nx - px, ey = ny - py, ez = nz - pz, el = Math.hypot(ex, ey, ez) || 1;
        d = [ex / el, ey / el, ez / el]; nx = px + d[0] * seg; ny = py + d[1] * seg; nz = pz + d[2] * seg;
      }
      px = nx; py = ny; pz = nz; pts.set([px, py, pz], o + q * 3);
      const out = curly ? Math.hypot(px / 1.86, (py - 2.55) / 2.1, (pz + 0.12) / 2.22) - 1 - r * 0.09 : Math.max(Math.abs(px) - wide, -pz - wide - 0.5) + 0.45 * step(3.1, 4.1, py);
      if (!cut && top > 0.02 && edge > 0 && cmLen > 1 && (py < clip && y > clip && (Math.abs(px) > 1.15 || pz < 0.9) || out > 0)) cut = Math.max(0.12, s);
    }
    if (!cut) break; L = cut;
    }
  }
  return { pts, len, trim };
}

export interface Groomed { points: Float32Array<ArrayBuffer>; tint: Float32Array<ArrayBuffer> }

/** Собирает все пряди под стрижку. xyz - точка, w - толщина (0 - волоса нет). */
export function groom(rig: Rig, l: Look): Groomed {
  const { hair, near, w, beard, brows, head } = rig, points = new Float32Array(rig.count * K * 4);
  const { pts, len, trim } = growGuides(rig, l), long = isLong(l), { sdf } = head;
  const clump = [0.38, 0.66, 0.88][l.wave], amp = [0, 0.085, 0.15][l.wave], turns = [0, 0.75, 1.45][l.wave];
  for (let i = 0; i < hair.n; i++) {
    const x = hair.p[i * 3], y = hair.p[i * 3 + 1], z = hair.p[i * 3 + 2], [r0, r1, r2, r3] = hair.rnd.subarray(i * 4, i * 4 + 4);
    const cmLen = lengthAt(l, x, y, z), o = i * K * 4;
    if (cmLen < 0.02 + r0 * 0.1) { for (let q = 0; q < K; q++) points.set([x, y, z, 0], o + q * 4); continue; }
    const part = partSide(l.comb, long, x, z);
    let total = 0; const ws = [0, 0, 0], id = [near[i * 3], near[i * 3 + 1], near[i * 3 + 2]];
    for (let s = 0; s < 3; s++) { const g = id[s] * 3; ws[s] = part && partSide(l.comb, long, rig.guides.p[g], rig.guides.p[g + 2]) !== part ? 0 : w[i * 3 + s]; total += ws[s]; }
    if (!total) { ws[0] = total = 1; }
    let kept = 0; for (let s = 0; s < 3; s++) kept += trim[id[s]] * ws[s] / total;
    const L = cmLen / UNIT * (l.wave === 2 ? 0.72 : l.wave ? 0.92 : 1) * mix(0.82, 1.02, r1) * kept;
    let main = 0; for (let s = 1; s < 3; s++) if (ws[s] > ws[main]) main = s;
    const mg = id[main], mo = mg * K * 3, phase = mg * 2.399, cycles = Math.min(turns * L, (K - 1) / 4.5), pull = clump * step(1, 5, cmLen), wild = 0.02 + 0.05 * r2 * r2;
    const width = mix(0.55, 1, step(0.3, 3, cmLen)) * mix(0.8, 1.2, r3);
    for (let q = 0; q < K; q++) {
      const t = q / (K - 1); let ax = 0, ay = 0, az = 0;
      for (let s = 0; s < 3; s++) if (ws[s]) {
        const go = id[s] * K * 3, f = L / len[id[s]], u = Math.min(t * Math.min(f, 1), 1) * (K - 1), a = Math.min(u | 0, K - 2), b = u - a, e = go + a * 3, k = ws[s] / total * Math.max(f, 1);
        ax += (pts[e] + (pts[e + 3] - pts[e]) * b - pts[go]) * k; ay += (pts[e + 1] + (pts[e + 4] - pts[e + 1]) * b - pts[go + 1]) * k; az += (pts[e + 2] + (pts[e + 5] - pts[e + 2]) * b - pts[go + 2]) * k;
      }
      const c = pull * t ** 1.3; let X = x + ax + (pts[mo] - x) * c, Y = y + ay + (pts[mo + 1] - y) * c, Z = z + az + (pts[mo + 2] - z) * c;
      if (amp) { const h = phase + cycles * t * 6.283 + (r0 - 0.5) * 0.7, m = amp * step(0, 0.35, t) * Math.min(1, L); X += Math.cos(h) * m; Z += Math.sin(h) * m; Y += Math.sin(h * (l.wave === 2 ? 1 : 0.5)) * m * 0.7; }
      const j = wild * t * Math.min(L, 1.6); X += (r0 - 0.5) * j * 2; Y += (r3 - 0.5) * j * 2; Z += (r2 - 0.5) * j * 2;
      if (q > 1) { const d = dist(sdf, X, Y, Z); if (d < 0.02) { const m = Math.hypot(X, (Y - 1.6) * 0.5, Z) || 1, f = (0.03 - d) / m; X += X * f; Y += (Y - 1.6) * 0.5 * f; Z += Z * f; } }
      const e = o + q * 4; points[e] = X; points[e + 1] = Y; points[e + 2] = Z; points[e + 3] = width;
    }
  }
  const down = (r: Roots, base: number, size: (i: number) => number, dir: (i: number) => number[], lift: number, width: number): void => {
    for (let i = 0; i < r.n; i++) {
      const L = size(i) / UNIT * mix(0.7, 1.1, r.rnd[i * 4 + 1]), t = dir(i), o = (base + i) * K * 4; let px = r.p[i * 3], py = r.p[i * 3 + 1], pz = r.p[i * 3 + 2];
      const v = [0, 1, 2].map(c => r.nor[i * 3 + c] * lift + t[c] + (r.rnd[i * 4 + 1 + c] - 0.5) * 0.45);
      for (let q = 0; q < K; q++) {
        points.set([px, py, pz, L > 0.004 ? width * mix(0.8, 1.15, r.rnd[i * 4 + 2]) : 0], o + q * 4);
        const s = q / (K - 1), d = [v[0] + (r.rnd[i * 4 + 3] - 0.5) * 0.5 * s, v[1] - s * 0.7, v[2]], m = Math.hypot(...d) || 1, g = L / (K - 1);
        px += d[0] / m * g; py += d[1] / m * g; pz += d[2] / m * g;
      }
    }
  };
  const bl = BEARD_CM[l.beard];
  down(beard, hair.n, i => { const y = beard.p[i * 3 + 1], z = beard.p[i * 3 + 2]; return bl * (bl < 0.5 ? 1 : mix(0.35, 1, step(0.7, 1.7, z) * step(1.0, -0.1, y)) * (y > 0.45 ? 0.6 : 1)); }, () => [0, -0.75, 0.12], 0.62, 0.72);
  down(brows, hair.n + beard.n, () => 0.75, i => { const x = brows.p[i * 3], a = Math.abs(x); return [Math.sign(x) * 1, mix(0.55, -0.1, step(0.35, 0.9, a)), -0.35]; }, 0.1, 0.5);

  // тень щетины и корней на коже
  const tint = new Float32Array(head.nv);
  for (let i = 0; i < head.nv; i++) {
    const x = head.pos[i * 3], y = head.pos[i * 3 + 1], z = head.pos[i * 3 + 2];
    let t = 0; const s = scalp(x, y, z);
    if (s > -0.05 && !(Math.abs(x) > 1.52 && y < 1.95)) { const c = lengthAt(l, x, y, z); t = step(-0.05, 0.16, s) * mix(0.07, 0.93, step(0, 1.1, c) ** 0.6); }
    const b = beardMask(x, y, z); if (b > -0.05 && l.beard) t = Math.max(t, step(-0.05, 0.14, b) * [0, 0.34, 0.66, 0.85][l.beard]);
    tint[i] = t;
  }
  return { points, tint };
}

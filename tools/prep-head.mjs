// Готовит голову для сайта: сжатая сетка и поле расстояний (SDF).
// node tools/prep-head.mjs путь/к/LeePerrySmith.glb src/hair/head.bin
import { readFileSync, writeFileSync } from 'node:fs';

const glb = readFileSync(process.argv[2]);
const jsonLen = glb.readUInt32LE(12), j = JSON.parse(glb.subarray(20, 20 + jsonLen).toString()), bin = glb.subarray(28 + jsonLen);
const get = (i, T, n) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], o = v.byteOffset ?? 0; return new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * n * T.BYTES_PER_ELEMENT)); };
const prim = j.meshes[0].primitives[0];
const P = get(prim.attributes.POSITION, Float32Array, 3), N = get(prim.attributes.NORMAL, Float32Array, 3), I = get(prim.indices, Uint16Array, 1);

// SDF: точное расстояние до треугольников, знак по псевдонормали ближайшей точки
const G = [52, 52, 52], lo = [-4.6, -4.4, -3.6], hi = [4.6, 4.8, 3.4], S = new Int8Array(G[0] * G[1] * G[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const at = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
function closest(p, a, b, c) { // Ericson, Real-Time Collision Detection
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return [0, 1 - w, w]; }
  const k = 1 / (va + vb + vc); return [1 - vb * k - vc * k, vb * k, vc * k];
}
const tris = []; for (let t = 0; t < I.length; t += 3) { const v = [I[t], I[t + 1], I[t + 2]], q = v.map(i => at(P, i)); const c = [0, 1, 2].map(k => (q[0][k] + q[1][k] + q[2][k]) / 3); tris.push({ v, q, c, r: Math.max(...q.map(x => Math.hypot(...sub(x, c)))) }); }
let n = 0;
for (let z = 0; z < G[2]; z++) for (let y = 0; y < G[1]; y++) for (let x = 0; x < G[0]; x++, n++) {
  const p = [x, y, z].map((v, k) => lo[k] + (hi[k] - lo[k]) * v / (G[k] - 1));
  let best = 1e9, sign = 1;
  for (const t of tris) {
    if (Math.hypot(p[0] - t.c[0], p[1] - t.c[1], p[2] - t.c[2]) - t.r > best) continue;
    const w = closest(p, ...t.q), c = [0, 1, 2].map(k => t.q[0][k] * w[0] + t.q[1][k] * w[1] + t.q[2][k] * w[2]), d = Math.hypot(...sub(p, c));
    if (d < best) { best = d; const m = [0, 1, 2].map(k => N[t.v[0] * 3 + k] * w[0] + N[t.v[1] * 3 + k] * w[1] + N[t.v[2] * 3 + k] * w[2]); sign = dot(sub(p, c), m) < 0 ? -1 : 1; }
  }
  S[n] = Math.max(-127, Math.min(127, Math.round(sign * best * 64)));
}
const nv = P.length / 3, pos = Int16Array.from(P, v => Math.round(v * 6000)), nor = Int8Array.from(N, v => Math.round(v * 127));
const head = new Uint32Array([nv, I.length]);
writeFileSync(process.argv[3], Buffer.concat([head, pos, I, nor, S].map(a => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
console.log(nv, I.length, S.length);

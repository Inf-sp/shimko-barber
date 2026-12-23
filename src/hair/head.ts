import url from './head.bin?inline';

/** Скан головы: Lee Perry-Smith / Infinite Realities, CC BY 3.0. Готовит tools/prep-head.mjs. */
export interface Head { nv: number; pos: Float32Array<ArrayBuffer>; nor: Float32Array<ArrayBuffer>; index: Uint16Array<ArrayBuffer>; sdf: Int8Array<ArrayBuffer> }

export function loadHead(): Head {
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0)), b = bytes.buffer;
  const [nv, ni] = new Uint32Array(b, 0, 2);
  let o = 8;
  const pos = Float32Array.from(new Int16Array(b, o, nv * 3), v => v / 6000); o += nv * 6;
  const index = new Uint16Array(b, o, ni).slice(); o += ni * 2;
  const nor = Float32Array.from(new Int8Array(b, o, nv * 3), v => v / 127); o += nv * 3;
  return { nv, pos, nor, index, sdf: new Int8Array(b, o).slice() };
}

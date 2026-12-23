import type { Look } from '../looks.ts';
import { groom, makeRig, type Rig } from './groom.ts';
import type { Head } from './head.ts';

let rig: Rig;
self.onmessage = ({ data }: MessageEvent<{ head: Head; amount: number } | { look: Look; id: number }>) => {
  if ('head' in data) { rig = makeRig(data.head, data.amount); self.postMessage({ count: rig.count, normals: rig.normals }); return; }
  const { points, tint } = groom(rig, data.look);
  self.postMessage({ id: data.id, points, tint }, { transfer: [points.buffer, tint.buffer] });
};

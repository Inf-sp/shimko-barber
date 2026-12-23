import './style.css';
import { Stage } from './hair/stage.ts';
import { lookFromHash } from './looks.ts';
import { host } from './platform.ts';
import { restore, state } from './state.ts';
import { $, startUi } from './ui.ts';

function start(saved?: unknown): void {
  restore(saved);
  const shared = lookFromHash(location.hash);
  if (shared) state.look = shared;
  host?.hot?.snapshot?.(() => state);

  let stage: Stage | undefined, dead = false;
  startUi({ look: () => { if (stage) stage.look = state.look; }, turn: deg => stage?.turn(deg), dryer: on => { if (stage) stage.dryer = on; } });
  if (shared && !saved) $('try').scrollIntoView({ behavior: 'instant' });

  // 3D запускаем, когда блок близко, чтобы не тормозить первый экран
  const canvas = $<HTMLCanvasElement>('stage');
  new IntersectionObserver((seen, io) => {
    if (dead || !seen.some(e => e.isIntersecting)) return;
    io.disconnect();
    try {
      stage = new Stage(canvas, state.look);
      stage.onTurn = () => { document.querySelectorAll<HTMLInputElement>('#view input').forEach(i => { i.checked = false; }); };
    } catch (e) { dead = true; console.error(e); $('no3d').hidden = false; }
  }, { rootMargin: '600px' }).observe(canvas);
}

if (host?.hot?.ready) host.hot.ready(start); else start(host?.hot?.data);

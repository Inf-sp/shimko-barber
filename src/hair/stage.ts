import { COLORS, type Look } from '../looks.ts';
import { groom, K, makeRig, type Groomed } from './groom.ts';
import GroomWorker from './groom.worker.ts?worker&inline';
import { loadHead, type Head } from './head.ts';

/** Общий свет: фиолетовый слева сзади, красный справа сзади, мягкий белый спереди. */
const LIGHT = `
const vec3 LV = normalize(vec3(-.86, .28, -.30)), LR = normalize(vec3(.88, .12, -.34)), LK = normalize(vec3(.22, .62, .82)), LB = normalize(vec3(-.35, -.1, .9));
const vec3 CV = vec3(1.05, .42, 3.0), CR = vec3(3.0, .22, .42), CK = vec3(.98, .90, .92), CB = vec3(.10, .09, .34);
vec3 film(vec3 c){ c *= 1.05; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
float foot(float y){ return smoothstep(-3.55, -2.2, y); }`;

const SKIN_VS = `#version 300 es
precision highp float;
in vec3 pos, nor; in float t0, t1; uniform mat4 vp; uniform mat3 rot; uniform float morph;
out vec3 P, N, O; out float T;
void main(){ O = pos; P = rot * pos; N = rot * nor; T = mix(t0, t1, morph); gl_Position = vp * vec4(P, 1.); }`;
const SKIN_FS = `#version 300 es
precision highp float;
in vec3 P, N, O; in float T; uniform vec3 eye, hair; out vec4 o;${LIGHT}
void main(){
  vec3 n = normalize(N), v = normalize(eye - P);
  float shirt = smoothstep(-1.42, -1.47, O.y + .10 * O.z + .05 * abs(O.x));
  vec3 skin = mix(vec3(.33, .185, .13), hair * .8 + .006, T);
  float lips = smoothstep(1., .55, length(vec2(O.x / .5, (O.y - .42) / .15))) * step(1.5, O.z);
  skin = mix(skin, vec3(.34, .13, .12), lips * .6);
  vec3 base = mix(skin, vec3(.014, .011, .022), shirt);
  float wrap = mix(.35, .1, shirt);
  vec3 c = vec3(0.);
  c += CK * max(0., (dot(n, LK) + wrap) / (1. + wrap)) * .92;
  c += CB * max(0., (dot(n, LB) + .4) / 1.4) * 1.3;
  c += CV * pow(max(0., (dot(n, LV) + .30) / 1.30), 1.5) * .95;
  c += CR * pow(max(0., (dot(n, LR) + .30) / 1.30), 1.5) * .85;
  c *= base;
  float gloss = mix(38., 14., shirt), ks = mix(.10, .05, shirt) * (1. - T * .7);
  c += ks * (CK * pow(max(0., dot(n, normalize(LK + v))), gloss) + CV * .8 * pow(max(0., dot(n, normalize(LV + v))), gloss) + CR * .8 * pow(max(0., dot(n, normalize(LR + v))), gloss));
  float rim = pow(1. - max(0., dot(n, v)), 3.);
  c += rim * (CV * max(0., -n.x) + CR * max(0., n.x)) * mix(.12, .10, shirt);
  // глазницы, под носом и под подбородком темнее
  float under = smoothstep(-.2, -1.25, O.y) * (1. - shirt) * .55;
  c *= 1. - under;
  float a = foot(O.y);
  o = vec4(film(c) * a, a);
}`;
const HAIR_VS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec4 root; uniform sampler2D A, B; uniform mat4 vp; uniform mat3 rot; uniform vec3 eye; uniform float morph, lag, wind, time, thick;
out vec3 P, Tn, Nr; out vec3 I; flat out float R;
const int K = ${K};
vec4 at(int i){ ivec2 q = ivec2((gl_InstanceID % 64) * K + i, gl_InstanceID / 64); return mix(texelFetch(A, q, 0), texelFetch(B, q, 0), morph); }
vec3 sway(vec3 p, vec3 r, float t){
  float d = min(length(p - r), 3.), k = d * d * .16;
  float a = lag * k, c = cos(a), s = sin(a); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  float g = sin(time * 7. + r.x * 3. + p.y * 1.7) + .6 * sin(time * 11.3 + r.z * 4.);
  return p + wind * min(d, 1.8) * vec3(.10 * g, .05 + .05 * sin(time * 9. + r.x * 5.), -.16 + .06 * g);
}
void main(){
  int i = gl_VertexID / 2; float side = float(gl_VertexID % 2) * 2. - 1., t = float(i) / float(K - 1);
  vec4 a = at(i); vec3 r = at(0).xyz, p = sway(a.xyz, r, t), q = sway(at(i < K - 1 ? i + 1 : i - 1).xyz, r, t);
  vec3 T = (i < K - 1 ? q - p : p - q); float len = length(at(K - 1).xyz - r);
  T = rot * (length(T) > 1e-6 ? normalize(T) : root.xyz);
  P = rot * p; vec3 v = normalize(eye - P), s = cross(T, v); s /= max(length(s), 1e-3);
  float w = thick * a.w * mix(1., .35, t * t);
  P += s * side * w * .5; Tn = T;
  // нормаль объёма причёски, а не отдельного волоса
  vec3 vol = normalize(vec3(p.x, (p.y - 1.9) * .55, p.z + .1));
  Nr = rot * normalize(mix(root.xyz, vol, clamp(len * .8, 0., .85)));
  I = vec3(t, clamp(len, 0., 2.), p.y); R = root.w;
  gl_Position = a.w > 0. ? vp * vec4(P, 1.) : vec4(2., 2., 2., 1.);
}`;
const HAIR_FS = `#version 300 es
precision highp float;
in vec3 P, Tn, Nr, I; flat in float R; uniform vec3 eye, c0, c1; out vec4 o;${LIGHT}
float kk(vec3 T, vec3 h, float e){ float d = dot(T, h); return pow(sqrt(max(0., 1. - d * d)), e); }
void main(){
  vec3 T = normalize(Tn), n = normalize(Nr), v = normalize(eye - P);
  float deep = mix(1., mix(.32, 1., smoothstep(0., .55, I.x)), smoothstep(.1, .9, I.y));
  vec3 base = mix(c0, c1, clamp(I.x * .75 + R * .5 - .15, 0., 1.)) * mix(.65, 1.35, R);
  base = mix(c0 * mix(.8, 1.5, R), base, smoothstep(.12, .5, I.y));
  vec3 c = vec3(0.);
  vec3 L[3] = vec3[3](LK, LV, LR), C[3] = vec3[3](CK * 1.15, CV * .85, CR * .7);
  for (int k = 0; k < 3; k++) {
    float nl = dot(n, L[k]), vis = smoothstep(-.35, .75, nl), dif = kk(T, L[k], 1.);
    vec3 h = normalize(L[k] + v); float shift = (R - .5) * .14;
    float s1 = kk(normalize(T + n * (shift - .06)), h, 90.), s2 = kk(normalize(T + n * (shift + .12)), h, 18.);
    c += C[k] * vis * (base * dif * 1.25 + s1 * .085 * mix(.5, 1.4, R) + (base * 1.1 + .006) * s2 * .75);
  }
  c += CB * base * .9;
  c *= deep; float a = foot(I.z);
  o = vec4(film(c) * a, a);
}`;

type Mat = Float32Array<ArrayBuffer>;
const ROW = 64;

export class Stage {
  #gl: WebGL2RenderingContext; #canvas: HTMLCanvasElement; #head: Head;
  #skin: WebGLProgram; #hair: WebGLProgram; #u = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  #vSkin!: WebGLVertexArrayObject; #vHair!: WebGLVertexArrayObject; #tex: WebGLTexture[] = []; #tints: WebGLBuffer[] = [];
  #count = 0; #rows = 0; #from: Float32Array<ArrayBuffer> | null = null; #to: Float32Array<ArrayBuffer> | null = null; #tFrom!: Float32Array<ArrayBuffer>; #tTo!: Float32Array<ArrayBuffer>;
  #ask: (l: Look) => void; #look: Look; #busy = false; #next: Look | null = null;
  #morph = 1; #yaw = 0.62; #goal = 0.62; #pitch = 0.05; #lag = 0; #lagV = 0; #wind = 0; #blow = false; #time = 0;
  #c0 = [0, 0, 0]; #c1 = [0, 0, 0]; #seen = false; #raf = 0; #last = 0; #slow = 0; #scale = Math.min(devicePixelRatio || 1, 2); #dead = false; #greet = true;
  onReady: () => void = () => {};
  onTurn: () => void = () => {};

  constructor(canvas: HTMLCanvasElement, look: Look) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error('Нет WebGL2');
    this.#gl = gl; this.#canvas = canvas; this.#look = look; this.#head = loadHead();
    this.#skin = this.#program(SKIN_VS, SKIN_FS); this.#hair = this.#program(HAIR_VS, HAIR_FS);
    this.#paint(look, 1); this.#meshes();
    this.#ask = this.#engine(innerWidth < 820 ? 30000 : 52000);

    let x = 0, y = 0, on = false;
    canvas.addEventListener('pointerdown', e => { on = true; this.#greet = false; x = e.clientX; y = e.clientY; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!on) return; this.#goal += (e.clientX - x) * 0.009; this.#pitch = Math.max(-0.35, Math.min(0.5, this.#pitch + (e.clientY - y) * 0.004)); x = e.clientX; y = e.clientY; this.onTurn(); this.#wake(); });
    for (const n of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(n, () => { on = false; });
    canvas.addEventListener('webglcontextlost', () => { this.#dead = true; });
    new ResizeObserver(() => this.#size()).observe(canvas);
    new IntersectionObserver(([e]) => { this.#seen = e.isIntersecting; this.#wake(); }).observe(canvas);
  }

  set look(l: Look) { const cut = (['top', 'side', 'fade', 'comb', 'wave', 'beard'] as const).some(k => l[k] !== this.#look[k]); this.#look = { ...l }; if (cut) this.#request(); this.#wake(); }
  /** Повернуть голову: 0 - лицо, 90 - профиль, 180 - затылок */
  turn(deg: number): void { this.#greet = false; const t = deg * Math.PI / 180, two = Math.PI * 2; this.#goal = this.#yaw + ((t - this.#yaw) % two + two * 1.5) % two - Math.PI; this.#pitch = 0.05; this.#wake(); }
  set dryer(on: boolean) { this.#blow = on; this.#wake(); }

  /* ----- расчёт прядей: в отдельном потоке, иначе в этом же ----- */
  #engine(amount: number): (l: Look) => void {
    const local = (): (l: Look) => void => {
      const rig = makeRig(this.#head, amount); this.#strands(rig.count, rig.normals);
      return l => setTimeout(() => this.#show(groom(rig, l)));
    };
    try {
      const w = new GroomWorker();
      w.onmessage = ({ data }: MessageEvent<{ count: number; normals: Float32Array<ArrayBuffer> } | Groomed>) => {
        if ('count' in data) { this.#strands(data.count, data.normals); this.#request(); } else this.#show(data);
      };
      w.onerror = e => { e.preventDefault(); w.terminate(); this.#ask = local(); this.#busy = false; this.#request(); };
      w.postMessage({ head: this.#head, amount });
      return look => w.postMessage({ look, id: 0 });
    } catch { const f = local(); queueMicrotask(() => this.#request()); return f; }
  }
  #request(): void { if (!this.#count) return; if (this.#busy) { this.#next = this.#look; return; } this.#busy = true; this.#ask(this.#look); }
  #show({ points, tint }: Groomed): void {
    this.#busy = false;
    const first = !this.#to, k = this.#ease();
    if (first) { this.#from = points.slice(); this.#tFrom = new Float32Array(tint.length); for (let i = 0; i < points.length; i += K * 4) for (let q = 1; q < K; q++) for (let c = 0; c < 3; c++) this.#from[i + q * 4 + c] = points[i + c]; }
    else if (k < 1) { const f = this.#from!, t = this.#to!; for (let i = 0; i < f.length; i++) f[i] += (t[i] - f[i]) * k; for (let i = 0; i < tint.length; i++) this.#tFrom[i] += (this.#tTo[i] - this.#tFrom[i]) * k; }
    else { this.#from = this.#to; this.#tFrom = this.#tTo; }
    this.#to = points; this.#tTo = tint; this.#morph = 0;
    this.#upload(0, this.#from!, this.#tFrom); this.#upload(1, points, tint);
    if (first) this.onReady();
    if (this.#next) { this.#next = null; this.#request(); }
    this.#wake();
  }
  #ease(): number { const t = this.#morph; return t * t * (3 - 2 * t); }

  /* ----- WebGL ----- */
  #program(vs: string, fs: string): WebGLProgram {
    const gl = this.#gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    this.#u.set(p, new Map()); return p;
  }
  #loc(p: WebGLProgram, n: string): WebGLUniformLocation | null { const m = this.#u.get(p)!; if (!m.has(n)) m.set(n, this.#gl.getUniformLocation(p, n)); return m.get(n)!; }
  #attr(p: WebGLProgram, n: string, size: number, data: Float32Array<ArrayBuffer>, div = 0): WebGLBuffer {
    const gl = this.#gl, b = gl.createBuffer(), l = gl.getAttribLocation(p, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(l, div); return b;
  }
  #meshes(): void {
    const gl = this.#gl, h = this.#head, zero = new Float32Array(h.nv);
    this.#vSkin = gl.createVertexArray(); gl.bindVertexArray(this.#vSkin);
    this.#attr(this.#skin, 'pos', 3, h.pos); this.#attr(this.#skin, 'nor', 3, h.nor);
    this.#tints = [this.#attr(this.#skin, 't0', 1, zero), this.#attr(this.#skin, 't1', 1, zero)];
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, h.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  #strands(count: number, normals: Float32Array<ArrayBuffer>): void {
    const gl = this.#gl; this.#count = count; this.#rows = Math.ceil(count / ROW);
    this.#vHair = gl.createVertexArray(); gl.bindVertexArray(this.#vHair); this.#attr(this.#hair, 'root', 4, normals, 1); gl.bindVertexArray(null);
    this.#tex = [0, 1].map(() => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW * K, this.#rows);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST); return t;
    });
  }
  #upload(i: number, points: Float32Array<ArrayBuffer>, tint: Float32Array<ArrayBuffer>): void {
    const gl = this.#gl, full = Math.floor(this.#count / ROW), rest = this.#count - full * ROW; gl.bindTexture(gl.TEXTURE_2D, this.#tex[i]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW * K, full, gl.RGBA, gl.FLOAT, points);
    if (rest) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, full, rest * K, 1, gl.RGBA, gl.FLOAT, points, full * ROW * K * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#tints[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, tint);
  }
  #size(): void { const w = this.#canvas.clientWidth, h = this.#canvas.clientHeight; if (!w || !h) return; this.#canvas.width = Math.round(w * this.#scale); this.#canvas.height = Math.round(h * this.#scale); this.#wake(true); }
  #paint(l: Look, k: number): boolean {
    let far = 0; const c = COLORS[l.color];
    for (let i = 0; i < 3; i++) { const a = c.root[i] - this.#c0[i], b = c.tip[i] - this.#c1[i]; this.#c0[i] += a * k; this.#c1[i] += b * k; far += Math.abs(a) + Math.abs(b); }
    return far > 0.002;
  }

  #force = false;
  #wake(force = false): void { this.#force ||= force; if (!this.#raf && (this.#seen || force) && !this.#dead) { this.#last = performance.now(); this.#raf = requestAnimationFrame(this.#frame); } }
  #frame = (now: number): void => {
    this.#raf = 0; if (this.#dead) return;
    const ms = Math.max(0, now - this.#last), dt = Math.min(0.05, ms / 1000); this.#last = now; this.#time += dt;
    if (this.#greet && !matchMedia('(prefers-reduced-motion:reduce)').matches) this.#goal = 0.62 + Math.sin(this.#time * 0.5) * 0.28;
    const was = this.#yaw; this.#yaw += (this.#goal - this.#yaw) * (1 - Math.exp(-dt * 7));
    // волосы отстают от поворота и догоняют с качанием
    const speed = dt ? (this.#yaw - was) / dt : 0;
    this.#lagV += (-this.#lag * 60 - this.#lagV * 7 - speed * 9) * dt; this.#lag = Math.max(-0.7, Math.min(0.7, this.#lag + this.#lagV * dt));
    this.#wind += ((this.#blow ? 1 : 0) - this.#wind) * (1 - Math.exp(-dt * 5));
    this.#morph = Math.min(1, this.#morph + ms / 1000 / 0.7);
    const tone = this.#paint(this.#look, 1 - Math.exp(-dt * 8));
    this.#slow = ms > 26 && ms < 250 ? this.#slow + 1 : Math.max(0, this.#slow - 1);
    if (this.#slow > 45 && this.#scale > 1) { this.#slow = 0; this.#scale = Math.max(1, this.#scale * 0.75); this.#size(); }
    this.#draw(); this.#force = false;
    const live = this.#greet || this.#morph < 1 || tone || this.#wind > 0.004 || Math.abs(this.#goal - this.#yaw) > 0.0005 || Math.abs(this.#lag) + Math.abs(this.#lagV) > 0.002;
    if (this.#seen && live) this.#raf = requestAnimationFrame(this.#frame);
  };

  #draw(): void {
    const gl = this.#gl, w = this.#canvas.width, h = this.#canvas.height, a = w / h;
    const cy = Math.cos(this.#yaw), sy = Math.sin(this.#yaw), cp = Math.cos(this.#pitch), sp = Math.sin(this.#pitch);
    // поворот головы: Rx(pitch) * Ry(yaw), столбцами
    const rot: Mat = new Float32Array([cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]);
    const dist = 20 * Math.max(1, 0.86 / a), look = 0.95, f = 1 / Math.tan(0.215), near = 5, far = 60, eye = [0, look, dist];
    const vp: Mat = new Float32Array([f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, -f * look, -(far + near) / (near - far) * -dist * -1 + 2 * far * near / (near - far), dist]);
    vp[14] = (far + near) / (near - far) * -dist + 2 * far * near / (near - far);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const p of [this.#skin, this.#hair]) {
      if (p === this.#hair && !this.#to) break;
      gl.useProgram(p); gl.uniformMatrix4fv(this.#loc(p, 'vp'), false, vp); gl.uniformMatrix3fv(this.#loc(p, 'rot'), false, rot);
      gl.uniform3fv(this.#loc(p, 'eye'), eye); gl.uniform1f(this.#loc(p, 'morph'), this.#ease());
      if (p === this.#skin) { gl.uniform3fv(this.#loc(p, 'hair'), this.#c0); gl.bindVertexArray(this.#vSkin); gl.drawElements(gl.TRIANGLES, this.#head.index.length, gl.UNSIGNED_SHORT, 0); continue; }
      this.#tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.#loc(p, 'AB'[i]), i); }); gl.activeTexture(gl.TEXTURE0);
      gl.uniform3fv(this.#loc(p, 'c0'), this.#c0); gl.uniform3fv(this.#loc(p, 'c1'), this.#c1);
      gl.uniform1f(this.#loc(p, 'lag'), this.#lag); gl.uniform1f(this.#loc(p, 'wind'), this.#wind); gl.uniform1f(this.#loc(p, 'time'), this.#time);
      // не тоньше пикселя, иначе волосы рябят
      gl.uniform1f(this.#loc(p, 'thick'), Math.max(0.0165, 0.95 * 2 * dist / (f * h)));
      gl.bindVertexArray(this.#vHair); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, K * 2, this.#count);
    }
    gl.bindVertexArray(null);
  }
}

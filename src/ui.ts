import { icsFile } from './calendar.ts';
import { esc, SERVICES, SHOP, type Service } from './data.ts';
import { BEARDS, brief, CM, cm, COLORS, COMBS, FADES, lookFromHash, lookToHash, PRESETS, WAVES, type Look } from './looks.ts';
import { framed, saver, type Saver } from './platform.ts';
import { lastVisit, remember, state } from './state.ts';

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
const list = new Intl.ListFormat('ru-RU');
const span = (m: number): string => [m >= 60 && `${Math.floor(m / 60)}\u00a0ч`, m % 60 && `${m % 60}\u00a0мин`].filter(Boolean).join(' ');
const picked = (): Service[] => state.services.toSorted((a, b) => a - b).map(i => SERVICES[i]);
const mins = (): number => picked().reduce((a, s) => a + s.mins, 0);

const days: Date[] = [];
for (let i = 0; days.length < 10 && i < 70; i++) {
  const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i);
  if (!SHOP.daysOff.includes(d.getDay()) && !(i === 0 && new Date().getHours() >= SHOP.close - 2)) days.push(d);
}
const dayName = (d: Date, long = false): string => d.toLocaleDateString('ru-RU', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric' });

const thumbs = import.meta.glob<string>('./img/look-*.webp', { eager: true, import: 'default' });

/** Ряд переключателей. Подписи с HTML - только свои, из looks.ts. */
function choices<T extends string | number>(id: string, items: readonly (readonly [T, string])[], current: T, pick: (v: T) => void): void {
  const box = $(id);
  box.innerHTML = items.map(([v, label], i) => `<label><input type="radio" name="${id}" id="${id}-${i}" value="${i}"${v === current ? ' checked' : ''}><span>${label}</span></label>`).join('');
  box.onchange = e => pick(items[+(e.target as HTMLInputElement).value][0]);
}

export interface Hooks { look(): void; turn(deg: number): void; dryer(on: boolean): void }

export function startUi(hooks: Hooks): void {
  let save: Saver | null = null;
  const stale = (): void => { $('done').hidden = true; $('err').textContent = ''; };

  const hash = (): string => lookToHash(state.look);
  const sliders = { top: $<HTMLInputElement>('top-cm'), side: $<HTMLInputElement>('side-cm') };
  const same = (p: Partial<Look>): boolean => (Object.keys(p) as (keyof Look)[]).every(k => p[k] === state.look[k]);

  /** Показать выбранное: ползунки, готовую стрижку и слова для мастера */
  const describe = (): void => {
    for (const k of ['top', 'side'] as const) {
      const el = sliders[k], text = cm(state.look[k]);
      el.value = String(state.look[k]); el.setAttribute('aria-valuetext', text); el.style.setProperty('--p', String(state.look[k] / (CM.length - 1)));
      $(`${k}-out`).textContent = text;
    }
    PRESETS.forEach((p, i) => { $<HTMLInputElement>(`preset-${i}`).checked = same(p.look); });
    const text = brief(state.look); $('brief').textContent = `${text[0].toUpperCase()}${text.slice(1)}.`;
  };
  const changed = (): void => {
    describe(); location.replace(`#${hash()}`); hooks.look();
    if (state.style) { state.style = brief(state.look); stale(); }
  };
  const row = (id: 'fade' | 'comb' | 'wave' | 'beard' | 'color', items: readonly string[]): void =>
    choices(id, items.map((label, i) => [i, label] as const), state.look[id], v => { state.look[id] = v; changed(); });
  const looks = (): void => {
    row('fade', FADES); row('comb', COMBS); row('wave', WAVES); row('beard', BEARDS);
    row('color', COLORS.map(c => `<i style="background:${c.css}"></i><b class="sr">${c.name}</b>`));
    describe();
  };
  choices('preset', PRESETS.map((p, i) => [i, `<img src="${thumbs[`./img/look-${i}.webp`]}" alt="" width="200" height="200">${p.name}`] as const), -1, v => { Object.assign(state.look, PRESETS[v].look); looks(); changed(); });
  for (const k of ['top', 'side'] as const) { sliders[k].max = String(CM.length - 1); sliders[k].oninput = () => { state.look[k] = +sliders[k].value; changed(); }; }
  choices('view', [[35, 'Три четверти'], [0, 'Лицо'], [90, 'Профиль'], [180, 'Затылок']] as const, 35, hooks.turn);
  const dryer = $('dryer');
  dryer.onclick = () => { const on = dryer.ariaPressed !== 'true'; dryer.ariaPressed = String(on); hooks.dryer(on); };

  const times = (): void => {
    const now = new Date(), today = days[state.day]?.toDateString() === now.toDateString(), out: string[] = [];
    for (let h = SHOP.open; h < SHOP.close; h++) if (h * 60 + Math.max(30, mins()) <= SHOP.close * 60 && !(today && h <= now.getHours())) out.push(`${h}:00`);
    if (!out.includes(state.time)) state.time = '';
    choices('time', out.map(t => [t, t] as const), state.time, v => { state.time = v; stale(); });
  };
  const total = (): void => {
    SERVICES.forEach((_, i) => { $<HTMLInputElement>(`srv-${i}`).checked = state.services.includes(i); });
    $('total').textContent = rub.format(picked().reduce((a, s) => a + s.price, 0));
    $('dur').textContent = mins() ? `Займёт ${span(mins())}` : 'Выбери услугу';
    times(); stale();
  };

  choices('day', days.map((d, i) => [i, dayName(d)] as const), state.day, v => { state.day = v; times(); stale(); });
  looks();

  $('srv').insertAdjacentHTML('beforeend', SERVICES.map((s, i) => `<label><input type="checkbox" id="srv-${i}" value="${i}"><b>${esc(s.name)}</b><i>${rub.format(s.price)}</i><small>${s.about ? `${esc(s.about)}, ` : ''}${span(s.mins)}</small></label>`).join(''));
  $('srv').onchange = e => {
    const box = e.target as HTMLInputElement, i = +box.value, { group } = SERVICES[i];
    state.services = state.services.filter(j => j !== i && !(box.checked && group && group !== 'extra' && SERVICES[j].group === group));
    if (box.checked) state.services.push(i);
    total();
  };
  const name = $<HTMLInputElement>('name');
  name.value = state.name; name.oninput = () => { state.name = name.value; stale(); };
  total();

  $('take').onclick = e => {
    e.preventDefault(); // адрес оставляем на выбранной стрижке
    state.style = brief(state.look);
    const cut = SERVICES.findIndex(s => s.group === 'hair');
    if (cut >= 0 && !picked().some(s => s.group === 'hair')) state.services.push(cut);
    total(); $('book').scrollIntoView();
  };

  const last = lastVisit(), again = $('again');
  if (last) {
    again.hidden = false; again.textContent = `Как в прошлый раз: ${list.format(last.services.map(i => SERVICES[i].name.toLowerCase()))}`;
    again.onclick = () => { Object.assign(state, last, { look: { ...last.look } }); name.value = last.name; looks(); hooks.look(); total(); };
  }

  $('form').onsubmit = e => {
    e.preventDefault();
    const miss = !state.services.length ? 'Выбери хотя бы одну услугу.' : !state.time ? 'Выбери время.' : !state.name.trim() ? 'Напиши имя.' : '';
    $('err').textContent = miss;
    if (miss) { $('done').hidden = true; if (miss === 'Напиши имя.') name.focus(); return; }
    const what = list.format(picked().map((s, i) => i ? s.name.toLowerCase() : s.name));
    const text = `Привет! Это ${state.name.trim()}. Хочу записаться: ${dayName(days[state.day], true)}, ${state.time}.\n${what}.${state.style ? `\nКак: ${state.style}.` : ''}`;
    $('msg').textContent = text;
    $('copy').textContent = 'Скопировать текст'; $('ics').textContent = 'Добавить в календарь';
    $('done').hidden = false; $('done').scrollIntoView({ block: 'nearest' });
    remember(state);
  };
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('msg').textContent!); $('copy').textContent = 'Скопировано'; }
    catch { getSelection()?.selectAllChildren($('msg')); $('copy').textContent = 'Текст выделен, скопируй его'; }
  };

  saver().then(s => { save = s; $('ics').hidden = !s; });
  $('ics').onclick = async () => {
    const what = [...picked().map(s => s.name), state.style].filter(Boolean).join(', ');
    try { await save?.('strizhka.ics', icsFile(days[state.day], parseInt(state.time), mins(), what)); $('ics').textContent = 'Файл события готов'; }
    catch { $('ics').textContent = 'Не сохранилось, нажми ещё раз'; }
  };

  // В превью адрес страницы внутренний, ссылку на стрижку можно дать только на своём домене.
  const share = $('share'); share.hidden = framed;
  share.onclick = async () => {
    const url = new URL(`#${hash()}`, location.href).href;
    try {
      if (navigator.share) await navigator.share({ title: `Стрижка: ${brief(state.look)}`, url });
      else { await navigator.clipboard.writeText(url); share.textContent = 'Ссылка скопирована'; }
    } catch { /* человек закрыл окно */ }
  };

  const clock = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });
  const tick = (): void => { $('clock').textContent = clock.format(new Date()); };
  tick(); setInterval(tick, 10_000);
  const foot = $('foot');
  if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches)
    foot.onpointermove = e => foot.style.setProperty('--x', (e.clientX / innerWidth * 2 - 1).toFixed(2));

  // Блик на стекле идёт за курсором
  addEventListener('pointermove', e => {
    const g = (e.target as Element).closest<HTMLElement>('.btn,.ghost,.seg'); if (!g) return;
    const b = g.getBoundingClientRect();
    g.style.setProperty('--gx', `${e.clientX - b.left}px`); g.style.setProperty('--gy', `${e.clientY - b.top}px`);
  }, { passive: true });

  addEventListener('hashchange', () => { const l = lookFromHash(location.hash); if (l && location.hash !== `#${hash()}`) { state.look = l; looks(); hooks.look(); } });
}

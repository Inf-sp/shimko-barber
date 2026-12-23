import { SERVICES } from './data.ts';
import { START, validLook, type Look } from './looks.ts';

export interface State { look: Look; services: number[]; day: number; time: string; name: string; style: string }
export type Visit = Pick<State, 'services' | 'look' | 'style' | 'name'>;

export const state: State = { look: { ...START }, services: [0], day: 0, time: '', name: '', style: '' };

const KEY = 'shimko.last';
const goodServices = (v: unknown): v is number[] => Array.isArray(v) && v.every(i => Number.isInteger(i) && i >= 0 && i < SERVICES.length);

/** Состояние страницы после обновления: берём только то, что ещё подходит. */
export function restore(saved: unknown): void {
  const v = (saved ?? {}) as Partial<State>;
  if (validLook(v.look)) state.look = { ...v.look };
  if (goodServices(v.services)) state.services = v.services;
  if (Number.isInteger(v.day) && v.day! >= 0 && v.day! < 10) state.day = v.day!;
  for (const k of ['time', 'name', 'style'] as const) if (typeof v[k] === 'string') state[k] = v[k];
}

/** Прошлая заявка живёт только в браузере клиента. */
export function lastVisit(): Visit | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Record<keyof Visit, unknown>> | null;
    if (!v || !Array.isArray(v.services) || !validLook(v.look)) return null;
    // по названиям: порядок услуг в CMS может поменяться
    const services = (v.services as unknown[]).map(n => SERVICES.findIndex(s => s.name === n));
    if (!services.length || services.includes(-1)) return null;
    return { services, look: v.look, style: String(v.style ?? ''), name: String(v.name ?? '') };
  } catch { return null; }
}

export function remember({ services, look, style, name }: State): void {
  try { localStorage.setItem(KEY, JSON.stringify({ services: services.map(i => SERVICES[i].name), look, style, name })); } catch { /* приватный режим */ }
}

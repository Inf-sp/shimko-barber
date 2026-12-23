/** Стрижка целиком. Все поля - номера вариантов, поэтому она помещается в ссылку. */
export interface Look { top: number; side: number; fade: number; comb: number; wave: number; beard: number; color: number }

/** Длины в сантиметрах: шаг мелкий у машинки, крупный у ножниц. */
export const CM = [0, 0.15, 0.3, 0.6, 0.9, 1.2, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 26, 30, 35] as const;
export const FADES = ['Нет', 'Низкий', 'Средний', 'Высокий'] as const;
export const COMBS = ['Вперёд', 'Набок', 'Назад', 'Вверх', 'Свободно'] as const;
export const WAVES = ['Прямые', 'Волна', 'Кудри'] as const;
export const BEARDS = ['Нет', 'Щетина', 'Короткая', 'Полная'] as const;
export const BEARD_CM = [0, 0.3, 1.1, 3.6] as const;
/** Цвет корня и кончика, линейный RGB */
export const COLORS = [
  { name: 'Чёрный', css: '#17131a', root: [0.008, 0.007, 0.01], tip: [0.022, 0.018, 0.024] },
  { name: 'Тёмный шатен', css: '#3a241b', root: [0.022, 0.012, 0.008], tip: [0.062, 0.033, 0.021] },
  { name: 'Русый', css: '#7d5c3f', root: [0.09, 0.055, 0.032], tip: [0.24, 0.15, 0.088] },
  { name: 'Рыжий', css: '#a8471d', root: [0.13, 0.03, 0.009], tip: [0.34, 0.085, 0.022] },
  { name: 'Блонд', css: '#d9b67c', root: [0.27, 0.17, 0.08], tip: [0.5, 0.35, 0.17] },
  { name: 'Седой', css: '#b9b9bf', root: [0.2, 0.2, 0.21], tip: [0.56, 0.56, 0.6] },
] as const;

export const PRESETS: readonly { name: string; look: Omit<Look, 'color' | 'beard'> }[] = [
  { name: 'Кроп', look: { top: 8, side: 3, fade: 2, comb: 0, wave: 0 } },
  { name: 'Классика', look: { top: 11, side: 5, fade: 1, comb: 1, wave: 0 } },
  { name: 'Зачёс назад', look: { top: 13, side: 4, fade: 2, comb: 2, wave: 0 } },
  { name: 'Ёжик', look: { top: 5, side: 3, fade: 1, comb: 3, wave: 0 } },
  { name: 'Кудри', look: { top: 12, side: 4, fade: 3, comb: 4, wave: 2 } },
  { name: 'Средняя длина', look: { top: 15, side: 13, fade: 0, comb: 2, wave: 1 } },
  { name: 'До плеч', look: { top: 17, side: 17, fade: 0, comb: 4, wave: 1 } },
];
export const START: Look = { ...PRESETS[2].look, beard: 2, color: 1 };

const SIZES: Record<keyof Look, number> = { top: CM.length, side: CM.length, fade: FADES.length, comb: COMBS.length, wave: WAVES.length, beard: BEARDS.length, color: COLORS.length };
const KEYS = Object.keys(SIZES) as (keyof Look)[];

export function validLook(v: unknown): v is Look {
  return !!v && typeof v === 'object' && KEYS.every(k => { const n = (v as Look)[k]; return Number.isInteger(n) && n >= 0 && n < SIZES[k]; });
}
export const lookToHash = (l: Look): string => `look-${KEYS.map(k => l[k]).join('-')}`;
export function lookFromHash(hash: string): Look | null {
  const p = hash.replace(/^#look-/, '').split('-').map(Number);
  const l = Object.fromEntries(KEYS.map((k, i) => [k, p[i]]));
  return hash.startsWith('#look-') && p.length === KEYS.length && validLook(l) ? l : null;
}

export const cm = (i: number): string => CM[i] === 0 ? 'под ноль' : CM[i] < 2 ? `${String(CM[i] * 10).replace('.', ',')}\u00a0мм` : `${CM[i]}\u00a0см`;

/** Техзадание мастеру словами */
export function brief(l: Look): string {
  const parts = [`верх ${cm(l.top)}`, `виски и затылок ${cm(l.side)}`, l.fade ? `${FADES[l.fade].toLowerCase()} переход` : 'без перехода'];
  if (CM[l.top] >= 2) parts.push(['укладка вперёд', 'укладка набок', 'зачёс назад', 'укладка вверх', 'без укладки'][l.comb]);
  if (l.wave && CM[l.top] >= 2) parts.push(l.wave === 1 ? 'волосы волнистые' : 'волосы кудрявые');
  parts.push(['без бороды', 'щетина', 'короткая борода', 'полная борода'][l.beard]);
  return parts.join(', ');
}

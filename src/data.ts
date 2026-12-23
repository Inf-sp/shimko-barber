import hours from '../content/hours.json';
import price from '../content/services.json';
import site from '../content/site.json';

/** Всё содержимое лежит в content/ и правится через Pages CMS. */
export interface Service { name: string; mins: number; price: number; about?: string; group?: string }

export const SERVICES: readonly Service[] = price.services;
export const SHOP = { name: site.name, address: hours.address, open: hours.open, close: hours.close, daysOff: (hours.daysOff as string[] | undefined ?? []).map(Number) };

export const esc = (s: string): string => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

import { mkdir, readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import sharp from 'sharp';
import type { Plugin } from 'vite';

interface Photo { src: string; alt?: string; caption?: string }
interface Site { name: string; logo: string; city: string; tagline: string; portrait: Photo; vk: string; teach: { title: string; text: string }; description: string }

const esc = (s = ''): string => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const read = async <T>(name: string): Promise<T> => JSON.parse(await readFile(`content/${name}.json`, 'utf8')) as T;

/** Фото с телефона весят мегабайты: поворачиваем по EXIF, ужимаем, метаданные выбрасываем. */
async function photo({ src, alt }: Photo, width: number, lazy = true): Promise<string> {
  const from = resolve(`.${src}`), meta = await sharp(from).metadata();
  let file = src.slice(1), w = meta.width, h = meta.height;
  if (meta.format !== 'webp' || w > width || meta.exif) {
    file = `node_modules/.photos/${basename(src).replace(/\W/g, '-')}-${width}.webp`;
    await mkdir('node_modules/.photos', { recursive: true });
    ({ width: w, height: h } = await sharp(from).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 86 }).toFile(file));
  }
  return `<img src="/${file}" width="${w}" height="${h}"${lazy ? ' loading="lazy"' : ''} alt="${esc(alt)}">`;
}

/** Подставляет содержимое из content/ на места {{имя}} в index.html. */
export const content = (): Plugin => ({
  name: 'content',
  transformIndexHtml: {
    order: 'pre',
    async handler(html) {
      if (!html.includes('{{')) return html;
      const site = await read<Site>('site'), { works } = await read<{ works: Photo[] }>('works'), { sample } = await read<{ sample?: boolean }>('services');
      if (!/^https:\/\//.test(site.vk)) throw new Error('content/site.json: ссылка vk должна начинаться с https://');
      const shots = await Promise.all((works ?? []).map(async w => `<figure>${await photo(w, 900)}<figcaption>${esc(w.caption)}</figcaption></figure>`));
      const slots: Record<string, string> = {
        name: esc(site.name), logo: esc(site.logo), city: esc(site.city), tagline: esc(site.tagline), description: esc(site.description),
        vk: esc(site.vk), vkShort: esc(site.vk.replace(/^https:\/\/(www\.)?|\/$/g, '')), teachTitle: esc(site.teach.title), teachText: esc(site.teach.text),
        portrait: await photo(site.portrait, 1400, false), works: shots.join('\n  '),
        note: sample ? '<p class="note">Макет: услуги, цены, длительность и часы - примеры.</p>' : '',
      };
      return html.replace(/\{\{(\w+)\}\}/g, (_, key: string) => { if (!(key in slots)) throw new Error(`Нет значения для {{${key}}}`); return slots[key]; });
    },
  },
});

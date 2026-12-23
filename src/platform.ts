/** Сайт работает и на своём домене, и внутри превью Claude: там часть API браузера закрыта. */
interface Downloads { save(file: { filename: string; data: string }): Promise<unknown> }
interface Host {
  use?(name: 'downloads'): Promise<Downloads | null>;
  hot?: { data?: unknown; ready?(start: (data?: unknown) => void): void; snapshot?(take: () => unknown): void };
}
declare global { interface Window { claude?: Host } }

export const host = window.claude;
export const framed = host !== undefined || window.self !== window.top;
export type Saver = (filename: string, data: string) => Promise<void>;

export async function saver(): Promise<Saver | null> {
  if (framed) {
    const d = await host?.use?.('downloads').catch(() => null);
    return d ? async (filename, data) => { await d.save({ filename, data }); } : null;
  }
  return async (filename, data) => {
    const url = URL.createObjectURL(new Blob([data], { type: 'text/calendar;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
}

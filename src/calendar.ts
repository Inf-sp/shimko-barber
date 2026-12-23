import { SHOP } from './data.ts';

const two = (n: number): string => String(n).padStart(2, '0');
const esc = (s: string): string => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
const utc = (d: Date): string => d.toISOString().replace(/[-:]|\.\d{3}/g, '');

/** Строка .ics не длиннее 75 байт (RFC 5545). */
function fold(line: string): string {
  const enc = new TextEncoder(); let out = '', size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 74) { out += '\r\n '; size = 1; }
    out += ch; size += n;
  }
  return out;
}

/** Время визита московское, где бы ни был клиент. */
export function icsFile(day: Date, hour: number, mins: number, what: string): string {
  const start = new Date(`${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}T${two(hour)}:00:00+03:00`);
  const end = new Date(start.getTime() + mins * 60_000);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Shimko//Barber//RU', 'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(start)}`, `DTEND:${utc(end)}`,
    `SUMMARY:${esc(`Барбер ${SHOP.name}`)}`, `DESCRIPTION:${esc(what)}`, `LOCATION:${esc(SHOP.address)}`, 'STATUS:TENTATIVE',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Скоро стрижка', 'TRIGGER:-PT2H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

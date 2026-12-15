const display = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
});
export function amsterdamTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  const parts = Object.fromEntries(display.formatToParts(date).map(p => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.year} · ${parts.hour}:${parts.minute} ${parts.timeZoneName}`;
}

const localParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function amsterdamDayStart(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [year, month, date] = day.split('-').map(Number);
  let target = Date.UTC(year, month - 1, date);
  if (new Date(target).toISOString().slice(0, 10) !== day) return null;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(localParts.formatToParts(new Date(target)).map(p => [p.type, p.value]));
    const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month)-1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    target += Date.UTC(year,month-1,date) - localAsUtc;
  }
  return new Date(target).toISOString();
}
export function amsterdamNextDayStart(day: string): string | null {
  const start = amsterdamDayStart(day);
  if (!start) return null;
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0,10);
  return amsterdamDayStart(next);
}

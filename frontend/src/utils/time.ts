const IST_OFFSET = 5.5 * 3600_000;
export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export const istHour = (t: number) => (((t + IST_OFFSET) / HOUR) % 24 + 24) % 24;

/** yyyy-mm-dd in IST */
export function istDayKey(t: number): string {
  return new Date(t + IST_OFFSET).toISOString().slice(0, 10);
}
/** epoch ms of IST midnight for the day containing t */
export function istMidnight(t: number): number {
  return Math.floor((t + IST_OFFSET) / DAY) * DAY - IST_OFFSET;
}
export const istHourKey = (t: number) => Math.floor((t + IST_OFFSET) / HOUR);

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...opts });
const fTime = fmt({ hour: '2-digit', minute: '2-digit', hour12: false });
const fTimeS = fmt({ hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const fDate = fmt({ day: '2-digit', month: 'short' });
const fDateTime = fmt({ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const fDayLong = fmt({ weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });

export const formatTime = (t: number) => fTime.format(t);
export const formatTimeS = (t: number) => fTimeS.format(t);
export const formatDate = (t: number) => fDate.format(t);
export const formatDateTime = (t: number) => fDateTime.format(t);
export const formatDayLong = (t: number) => fDayLong.format(t);
export const formatDayKey = (k: string) => fDate.format(new Date(k + 'T12:00:00+05:30'));

export function formatDuration(ms: number): string {
  if (!isFinite(ms) || ms < 0) return '—';
  const m = Math.round(ms / MIN);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} m` : `${h} h`;
}

export function timeAgo(t: number, now: number): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} m ago`;
  return `${Math.floor(h / 24)} d ago`;
}

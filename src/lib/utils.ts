import { config } from '../config';
import type { Job } from '../types';
import { locale, tr, trd } from '../i18n';

export const iso = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4);
  return z.toISOString().slice(0, 10);
};
export const dayOffset = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const shiftDate = (s: string, n: number) => {
  if (!s) return s;
  const [y, m, d] = s.split('-').map(Number);
  return iso(new Date(y, m - 1, d + n, 12));
};
export const daysBetween = (a: string, b: string) => {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 864e5);
};
/** Mandagen i uka datoen ligger i (YYYY-MM-DD) */
export const weekStart = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return shiftDate(s, -((new Date(y, m - 1, d, 12).getDay() + 6) % 7));
};
/** Ukenummer (ISO 8601, som i norske kalendere) */
export function isoWeek(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y0 = Date.UTC(t.getUTCFullYear(), 0, 1);
  return Math.ceil(((t.getTime() - y0) / 864e5 + 1) / 7);
}
/** «HH:MM» → minutter etter midnatt, og tilbake */
export const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};
export const fromMin = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
export const nice = (s: string) => {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${d}.${m}.${y}`;
};
const WD = ['søn.', 'man.', 'tir.', 'ons.', 'tor.', 'fre.', 'lør.'];
export const relDay = (s: string) => {
  const n = daysBetween(dayOffset(0), s);
  if (n === 0) return tr('I dag');
  if (n === 1) return tr('I morgen');
  if (n === -1) return tr('I går');
  const [y, m, d] = s.split('-').map(Number);
  const wd = tr(WD[new Date(y, m - 1, d).getDay()]);
  return `${wd} ${d}.${m}.`;
};
export const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString(locale());
export const nowHHMM = () => {
  const n = new Date();
  return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
};

export const vehicle = (id: string) => config.vehicles.find(v => v.id === id);
export const vehicleName = (id: string) => vehicle(id)?.name ?? tr('Ikke tildelt');
export const vehicleLong = (id: string) => {
  const v = vehicle(id);
  return v ? `${v.name} – ${v.type}` : tr('Ikke tildelt');
};
export const driver = (id: string | undefined) => (id ? config.drivers.find(d => d.id === id) : undefined);
/** Sjåførnavn for en jobb: den som lukket den (ferdig), ellers den som er tildelt. */
export const jobDriverName = (j: Pick<Job, 'status' | 'driver' | 'driverName'>) =>
  (j.status === 'ferdig' && j.driverName) || driver(j.driver)?.name || '';

export function hours(j: Pick<Job, 'start' | 'end'>) {
  if (!j.start || !j.end) return 0;
  const [a, b] = j.start.split(':').map(Number), [c, d] = j.end.split(':').map(Number);
  let m = c * 60 + d - a * 60 - b;
  if (m < 0) m += 1440;
  return m / 60;
}

const mass = (name: string) => config.massTypes.find(m => m.name === name);
export const isHaz = (j: Job) => !!mass(j.massType)?.hazardous;
export const isNoMass = (j: Job) => !!mass(j.massType)?.noMass;
export const fmtAmount = (j: Job) => (isNoMass(j) || !j.amount ? '–' : `${num(+j.amount)} ${trd(j.unit)}`);

export type MapApp = 'google' | 'apple';
const ll = (j: Pick<Job, 'lat' | 'lon'>) => `${j.lat.toFixed(6)},${j.lon.toFixed(6)}`;
/** Veibeskrivelse (åpner kartappen på mobil). Bruker koordinatene, så også manuelt plasserte nåler blir riktige. */
export const navUrl = (j: Pick<Job, 'lat' | 'lon'>, app: MapApp = 'google') =>
  app === 'apple'
    ? `https://maps.apple.com/?daddr=${ll(j)}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${ll(j)}&travelmode=driving`;
/** Vis punktet i kartappen */
export const mapsUrl = (j: Pick<Job, 'lat' | 'lon'>, app: MapApp = 'google') =>
  app === 'apple' ? `https://maps.apple.com/?ll=${ll(j)}&q=Jobbsted` : `https://www.google.com/maps/search/?api=1&query=${ll(j)}`;
/** iPhone/iPad (også iPad som later som den er Mac) */
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const APPKEY = 'sugekraft-kartapp';
export function preferredMapApp(): MapApp {
  try {
    const v = localStorage.getItem(APPKEY);
    if (v === 'google' || v === 'apple') return v;
  } catch {
    /* ignorer */
  }
  return isApple() ? 'apple' : 'google';
}
export function setPreferredMapApp(a: MapApp) {
  try {
    localStorage.setItem(APPKEY, a);
  } catch {
    /* ignorer */
  }
}
export const fmtCoord = (j: Pick<Job, 'lat' | 'lon'>) => `${j.lat.toFixed(5)}, ${j.lon.toFixed(5)}`;

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

export const download = (name: string) => name.replace(/[^\wæøåÆØÅ-]+/g, '_');

export function totals(list: Job[]) {
  const amounts: Record<string, number> = {};
  list.forEach(j => {
    if (!j.amount || fmtAmount(j) === '–') return;
    const k = `${trd(j.massType)} (${trd(j.unit)})`;
    amounts[k] = (amounts[k] || 0) + +j.amount;
  });
  return {
    hours: list.reduce((a, j) => a + hours(j), 0),
    photos: list.reduce((a, j) => a + j.ticketPhotos.length + j.jobPhotos.length, 0),
    amounts,
  };
}

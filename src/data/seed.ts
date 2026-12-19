import { config } from '../config';
import type { Client, Job, RequestState, Step, StepKey } from '../types';
import { dayOffset } from '../lib/utils';

/*
 * Eksempeldata rundt Oslo: 2 kunder, 2 sjåfører og 2 biler (se config.ts).
 * Datoer er relative til i dag, og dagens klokkeslett er relative til når demoen åpnes,
 * slik at det alltid ser ut som en vanlig arbeidsdag som pågår akkurat nå.
 *
 *  - Ola har én jobb i tanken (ferdig på stedet, ikke levert), står på neste jobb nå og har én igjen.
 *  - Kari er på vei til en hastejobb kunden bestilte i portalen i morges, og har én til i ettermiddag.
 *  - I går leverte Kari to jobber samlet på mottaket (blandet last). Den ene mangler bilder,
 *    så den dukker opp under «Trenger deg» på oversikten.
 *  - Én ny bestilling venter på godkjenning, og én jobb mangler sjåfør.
 */

const pick = <T,>(arr: T[], want: T | undefined, i: number): T => (want !== undefined && arr.includes(want) ? want : arr[i % arr.length]);
const S = (name: string, i: number) => pick(config.services, name, i);
const M = (name: string, i: number) => pick(config.massTypes.map(m => m.name), name, i);
const D = (i: number) => config.depots[i % config.depots.length];
const C = (i: number) => (i < 0 || !config.vehicles.length ? '' : config.vehicles[i % config.vehicles.length].id);
const DRV = (i: number) => (i < 0 || !config.drivers.length ? undefined : config.drivers[i % config.drivers.length]);

/** «Nå» for eksempeldataene: klokka når demoen lages, holdt innenfor en vanlig arbeidsdag */
const BASE = (() => {
  const d = new Date();
  return Math.min(Math.max(d.getHours() * 60 + d.getMinutes(), 8 * 60 + 30), 20 * 60);
})();
/** Klokkeslett n minutter fra «nå», rundet til nærmeste `round` minutter */
const hm = (n: number, round = 1) => {
  const x = Math.round((BASE + n) / round) * round;
  const m = ((x % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** Tid: tall = minutter fra nå (i dag), tekst = fast klokkeslett */
type T = number | string;
const tm = (t: T) => (typeof t === 'number' ? hm(t) : t);

// [adresse, sted, lat, lon, plassering]
type Addr = [string, string, number, number, ('kart' | undefined)?];
const A = {
  stromsv: ['Strømsveien 266', 'Oslo', 59.92915, 10.84818],
  oledeviks: ['Ole Deviks vei 10', 'Oslo', 59.91467, 10.82584],
  lysaker: ['Lysaker torg 5', 'Lysaker', 59.91253, 10.63714],
  snaroy: ['Snarøyveien 30', 'Fornebu', 59.89928, 10.62738],
  alfaset: ['Alfasetveien 11', 'Oslo', 59.93134, 10.84802],
  sandaker: ['Sandakerveien 56A', 'Oslo', 59.9374, 10.76603],
  nydal: ['Nydalsveien 28', 'Oslo', 59.94965, 10.7641],
  kjelsaas: ['Kjelsåsveien 161', 'Oslo', 59.96852, 10.77233],
  tveten: ['Tvetenveien 32', 'Oslo', 59.91249, 10.81932],
} satisfies Record<string, Addr>;
type AddrKey = keyof typeof A;

const CUST = {
  nordbygg: { customer: 'Nordbygg Anlegg AS', contact: 'Geir Moen', phone: '900 00 215' },
  eiendom: { customer: 'Akerselva Eiendom AS', contact: 'Morten Bakke', phone: '900 00 731' },
};
type CustKey = keyof typeof CUST;

interface Row {
  done?: boolean; // levert og lukket
  c: CustKey;
  a: AddrKey;
  d: number; // dag relativt til i dag
  service: string;
  drv: number; // indeks i config.drivers (og bilen med samme indeks), -1 = ikke fordelt
  time?: T;
  /** Utførelsen: [På vei, På stedet, Ferdig på stedet, Levert] */
  at?: (T | undefined)[];
  /** Bestilt: [dager fra i dag, klokkeslett]. web = bestilt i kundeportalen. */
  ordered?: [number, T];
  web?: boolean;
  /** Godkjent av kontoret (bestillinger fra portalen) */
  ok?: [number, T];
  /** Sjåfør satt på jobben */
  plan?: [number, T];
  req?: RequestState;
  ref?: string;
  note?: string;
  urgent?: boolean;
  mass?: string;
  amount?: string;
  depot?: number;
  ticket?: string;
  photos?: number[];
  ticketPhoto?: boolean;
  decl?: string;
  comment?: string;
  sc?: Partial<Record<StepKey, string>>;
}

const ROWS: Row[] = [
  // ---- Ny bestilling fra kundeportalen, venter på godkjenning ----
  { c: 'nordbygg', a: 'snaroy', d: 3, service: 'Vakuumgraving', drv: -1, ref: 'P-5530', time: '07:00', note: 'Grøft for fiberkabel, ca. 40 m. Ønsker oppmøte tidlig.', req: 'venter', web: true, ordered: [0, -45] },
  // ---- Ikke fordelt ----
  { c: 'eiendom', a: 'kjelsaas', d: 1, service: 'Tømming septik', drv: -1, time: '09:00', note: 'Tanken står bak garasjen. Nøkkel i postkassen.', ordered: [-1, '14:05'] },

  // ---- Olas runde i dag ----
  {
    c: 'eiendom', a: 'sandaker', d: 0, service: 'Tømming sandfang', drv: 0, time: hm(-165, 15), at: [-185, -160, -118],
    mass: 'Innhold sandfang', amount: '4', photos: [1], ordered: [-2, '13:30'], plan: [-1, '15:20'],
  },
  {
    c: 'eiendom', a: 'nydal', d: 0, service: 'Tømming fettutskiller', drv: 0, time: hm(-30, 15), at: [-40, -26],
    mass: 'Innhold fettutskiller', note: 'Ring Morten når du er fremme, han låser opp kjelleren.', ordered: [-2, '13:32'], plan: [-1, '15:20'],
  },
  {
    c: 'nordbygg', a: 'stromsv', d: 0, service: 'Vakuumgraving', drv: 0, time: hm(120, 15), ref: 'P-5498', note: 'Kabelpåvisning er gjort. Grav forsiktig ved det merkede området.',
    web: true, ordered: [-2, '09:40'], ok: [-2, '10:05'], plan: [-2, '10:06'],
  },

  // ---- Karis runde i dag ----
  {
    c: 'nordbygg', a: 'lysaker', d: 0, service: 'Tømming oljeutskiller', drv: 1, time: hm(15, 15), at: [-14], ref: 'P-5502', urgent: true,
    note: 'Alarm på utskilleren – må tømmes i dag.', web: true, ordered: [0, -80], ok: [0, -72], plan: [0, -71],
  },
  { c: 'eiendom', a: 'tveten', d: 0, service: 'Høytrykkspyling', drv: 1, time: hm(180, 15), ordered: [-3, '11:00'], plan: [-1, '15:25'] },
  // ---- Kari i morgen ----
  { c: 'nordbygg', a: 'alfaset', d: 1, service: 'Tømming sandfang', drv: 1, time: '08:00', ref: 'P-5511', web: true, ordered: [-1, '16:10'], ok: [0, -31], plan: [0, -30] },

  // ---- Ferdig ----
  {
    done: true, c: 'nordbygg', a: 'stromsv', d: -1, service: 'Vakuumgraving', drv: 0, ref: 'P-5498', time: '07:00', at: ['06:50', '07:20', '14:30', '15:05'],
    mass: 'Gravemasser', amount: '18', depot: 2, ticket: '48213', photos: [3, 4], ticketPhoto: true, comment: 'Trang adkomst, brukte 30 m ekstra slange.',
    sc: { ankommet: 'Port stengt, ventet på anleggsleder.' }, ordered: [-4, '08:15'], plan: [-3, '09:00'],
  },
  // blandet last: to jobber levert sammen på samme kjøreseddel – den ene mangler bilder
  {
    done: true, c: 'eiendom', a: 'sandaker', d: -1, service: 'Tømming fettutskiller', drv: 1, time: '07:30', at: ['07:10', '07:35', '08:30', '10:40'],
    mass: 'Innhold fettutskiller', amount: '3', depot: 0, ticket: '48230', photos: [6], ticketPhoto: true, ordered: [-3, '10:00'], plan: [-2, '14:00'],
  },
  {
    done: true, c: 'eiendom', a: 'nydal', d: -1, service: 'Tømming sandfang', drv: 1, time: '09:00', at: ['08:40', '09:00', '09:55', '10:40'],
    mass: 'Innhold sandfang', amount: '5', depot: 0, ticket: '48230', ticketPhoto: true, ordered: [-3, '10:02'], plan: [-2, '14:00'],
  },
  {
    done: true, c: 'nordbygg', a: 'lysaker', d: -4, service: 'Tømming oljeutskiller', drv: 1, ref: 'P-5470', time: '08:00', at: ['07:30', '08:00', '10:45', '11:30'],
    mass: 'Oljeholdig slam (oljeutskiller)', amount: '3.5', depot: 3, decl: '3127740', ticket: '48199', photos: [6], ticketPhoto: true,
    web: true, ordered: [-6, '11:20'], ok: [-6, '11:58'], plan: [-6, '12:00'],
  },
];

function buildSteps(r: Row, driverName: string): Partial<Record<StepKey, Step>> {
  const steps: Partial<Record<StepKey, Step>> = {};
  const date = dayOffset(r.d);
  const put = (k: StepKey, t: T | undefined, extra: Partial<Step> = {}) => {
    if (t === undefined) return;
    steps[k] = { time: tm(t), comment: r.sc?.[k] ?? '', date, by: driverName, ...extra };
  };
  if (r.ok) put('godkjent', r.ok[1], { date: dayOffset(r.ok[0]), by: 'kontor' });
  if (r.plan && driverName) put('planlagt', r.plan[1], { date: dayOffset(r.plan[0]), by: 'kontor', who: driverName });
  const [kj, an, fu, de] = r.at ?? [];
  put('kjoring', kj);
  put('ankommet', an);
  put('fullfort', fu);
  if (r.done) {
    put('deponi', de);
    put('ferdig', de ?? fu);
  }
  return steps;
}

// Kunderegister: [kunde-nøkkel, org.nr, e-post, adresse-nøkkel]. Første kunde (k1) er demo-innloggingen «client».
const CLIENTS: [CustKey, string, string, AddrKey][] = [
  ['nordbygg', '914 222 301', 'geir.moen@nordbygg.example', 'oledeviks'],
  ['eiendom', '913 731 001', 'morten.bakke@akerselva-eiendom.example', 'sandaker'],
];

function createClients(): Client[] {
  return CLIENTS.map(([k, orgNr, email, a], i) => {
    const c = CUST[k];
    const [address, place, lat, lon] = A[a] as Addr;
    return { id: `k${i + 1}`, name: c.customer, orgNr, contact: c.contact, phone: c.phone, email, address, place, lat, lon, note: k === 'eiendom' ? 'Faktura merkes med eiendommens adresse.' : '' };
  });
}

export function createSeed(): { jobs: Job[]; nextNo: number; clients: Client[] } {
  const clients = createClients();
  const clientId = (name: string) => clients.find(c => c.name === name)?.id ?? '';
  let no = 2031;
  const jobs = ROWS.map((r, i): Job => {
    const [address, place, lat, lon, how] = A[r.a] as Addr;
    const d = DRV(r.drv);
    const steps = buildSteps(r, d?.name ?? '');
    return {
      id: `${config.jobPrefix}-${no}`,
      no: `${config.jobPrefix}-${no++}`,
      status: r.done ? 'ferdig' : d ? 'aktiv' : 'kommende',
      ...CUST[r.c],
      address,
      place,
      lat,
      lon,
      pin: how === 'kart' ? 'kart' : 'adresse',
      service: S(r.service, i),
      ref: r.ref ?? '',
      date: dayOffset(r.d),
      time: r.time !== undefined ? tm(r.time) : '',
      car: C(r.drv),
      driver: d?.id ?? '',
      driverName: r.done ? d?.name ?? '' : '',
      note: r.note ?? '',
      urgent: !!r.urgent,
      clientId: clientId(CUST[r.c].customer),
      request: r.req ?? '',
      requestNote: '',
      orderedBy: r.web ? 'kunde' : 'kontor',
      orderedAt: r.ordered ? `${dayOffset(r.ordered[0])} ${tm(r.ordered[1])}` : `${dayOffset(r.d - 2)} 14:05`,
      massType: r.mass ? M(r.mass, i) : '',
      amount: r.amount ?? '',
      unit: config.units[0],
      disposal: r.depot !== undefined ? D(r.depot) : '',
      steps,
      start: steps.ankommet?.time ?? '',
      end: steps.fullfort?.time ?? '',
      ticketNo: r.ticket ?? '',
      ticketPhotos: r.ticketPhoto ? ['demo:ticket'] : [],
      jobPhotos: (r.photos ?? []).map(p => `demo:job:${p}`),
      decl: r.decl ?? '',
      comment: r.comment ?? '',
      invoiced: false,
      invoicedAt: '',
      closedAt: r.done ? dayOffset(r.d) : '',
    };
  });
  return { jobs, nextNo: no, clients };
}

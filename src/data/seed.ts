import { config } from '../config';
import type { Client, Job, RequestState, Step, StepKey } from '../types';
import { dayOffset } from '../lib/utils';

/*
 * Eksempeldata rundt Oslo: 2 kunder, 2 sjåfører og 2 biler (se config.ts).
 * Datoer er relative til i dag, slik at demoen alltid ser fersk ut.
 * Koordinatene er hentet fra Kartverkets adresseregister.
 *
 * I dag kjører begge sjåførene en runde med flere jobber:
 *  - Ola har én jobb «i tanken» (ferdig på stedet, ikke levert), står på neste jobb nå, og har én igjen.
 *  - Kari er på vei til første jobb og har én til i ettermiddag.
 * I går leverte Kari to jobber samlet på mottaket (blandet last, samme kjøreseddel).
 */

const pick = <T,>(arr: T[], want: T | undefined, i: number): T => (want !== undefined && arr.includes(want) ? want : arr[i % arr.length]);
const S = (name: string, i: number) => pick(config.services, name, i);
const M = (name: string, i: number) => pick(config.massTypes.map(m => m.name), name, i);
const D = (i: number) => config.depots[i % config.depots.length];
const C = (i: number) => (i < 0 || !config.vehicles.length ? '' : config.vehicles[i % config.vehicles.length].id);
const DRV = (i: number) => (i < 0 || !config.drivers.length ? undefined : config.drivers[i % config.drivers.length]);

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
  /** Siste punkt sjåføren har registrert på en åpen jobb */
  stage?: StepKey;
  /** Punktene: [På vei, På stedet, Ferdig på stedet, Levert] – tider HH:MM */
  at?: [string, string?, string?, string?];
  req?: RequestState;
  ref?: string;
  time?: string;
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
  // ---- Ny bestilling fra kundeportalen ----
  { c: 'nordbygg', a: 'snaroy', d: 3, service: 'Vakuumgraving', drv: -1, ref: 'P-5530', time: '07:00', note: 'Grøft for fiberkabel, ca. 40 m. Ønsker oppmøte tidlig.', req: 'venter' },
  // ---- Ikke fordelt ----
  { c: 'eiendom', a: 'kjelsaas', d: 1, service: 'Tømming septik', drv: -1, time: '09:00', note: 'Tanken står bak garasjen. Nøkkel i postkassen.' },

  // ---- Olas runde i dag ----
  { c: 'eiendom', a: 'sandaker', d: 0, service: 'Tømming sandfang', drv: 0, time: '07:00', stage: 'fullfort', at: ['06:42', '07:05', '07:48'], mass: 'Innhold sandfang', amount: '4', photos: [1] },
  { c: 'eiendom', a: 'nydal', d: 0, service: 'Tømming fettutskiller', drv: 0, time: '08:30', stage: 'ankommet', at: ['07:55', '08:20'], mass: 'Innhold fettutskiller', note: 'Ring Morten når du er fremme, han låser opp kjelleren.' },
  { c: 'nordbygg', a: 'stromsv', d: 0, service: 'Vakuumgraving', drv: 0, time: '12:30', ref: 'P-5498', note: 'Kabelpåvisning er gjort. Grav forsiktig ved det merkede området.' },

  // ---- Karis runde i dag ----
  { c: 'nordbygg', a: 'lysaker', d: 0, service: 'Tømming oljeutskiller', drv: 1, time: '09:00', stage: 'kjoring', at: ['08:35'], ref: 'P-5502', urgent: true, note: 'Alarm på utskilleren – må tømmes i dag.' },
  { c: 'eiendom', a: 'tveten', d: 0, service: 'Høytrykkspyling', drv: 1, time: '13:00' },
  // ---- Kari i morgen ----
  { c: 'nordbygg', a: 'alfaset', d: 1, service: 'Tømming sandfang', drv: 1, time: '08:00', ref: 'P-5511' },

  // ---- Ferdig ----
  { done: true, c: 'nordbygg', a: 'stromsv', d: -1, service: 'Vakuumgraving', drv: 0, ref: 'P-5498', at: ['06:50', '07:20', '14:30', '15:05'], mass: 'Gravemasser', amount: '18', depot: 2, ticket: '48213', photos: [3, 4], ticketPhoto: true, comment: 'Trang adkomst, brukte 30 m ekstra slange.', sc: { ankommet: 'Port stengt, ventet på anleggsleder.' } },
  // blandet last: to jobber levert sammen på samme kjøreseddel
  { done: true, c: 'eiendom', a: 'sandaker', d: -1, service: 'Tømming fettutskiller', drv: 1, at: ['07:10', '07:35', '08:30', '10:40'], mass: 'Innhold fettutskiller', amount: '3', depot: 0, ticket: '48230', photos: [6], ticketPhoto: true },
  { done: true, c: 'eiendom', a: 'nydal', d: -1, service: 'Tømming sandfang', drv: 1, at: ['08:40', '09:00', '09:55', '10:40'], mass: 'Innhold sandfang', amount: '5', depot: 0, ticket: '48230', ticketPhoto: true },
  { done: true, c: 'nordbygg', a: 'lysaker', d: -4, service: 'Tømming oljeutskiller', drv: 1, ref: 'P-5470', at: ['07:30', '08:00', '10:45', '11:30'], mass: 'Oljeholdig slam (oljeutskiller)', amount: '3.5', depot: 3, decl: '3127740', ticket: '48199', photos: [6], ticketPhoto: true },
];

function buildSteps(r: Row): Partial<Record<StepKey, Step>> {
  if (!r.at) return {};
  const [kj, an, fu, de] = r.at;
  const steps: Partial<Record<StepKey, Step>> = {};
  const put = (k: StepKey, t?: string) => t && (steps[k] = { time: t, comment: r.sc?.[k] ?? '' });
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
    const steps = buildSteps(r);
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
      time: r.time ?? '',
      car: C(r.drv),
      driver: d?.id ?? '',
      driverName: r.done ? d?.name ?? '' : '',
      note: r.note ?? '',
      urgent: !!r.urgent,
      clientId: clientId(CUST[r.c].customer),
      request: r.req ?? '',
      requestNote: '',
      orderedBy: r.req ? 'kunde' : 'kontor',
      orderedAt: `${dayOffset(Math.min(r.d, 0) - (r.req ? 0 : 2))} ${r.req ? '08:12' : '14:05'}`,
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

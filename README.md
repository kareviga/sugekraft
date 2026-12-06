# Sugekraft – demo

Webapp for sugebilfirmaer: kontor, sjåfør, kundeportal og PDF-rapporter av utførte jobber.
Ren frontend (Vite + React + TypeScript). Data lagres i nettleserens localStorage.

## Offentlig demo-lenke (til firmaer som vil teste)

Samme lenke kan deles med alle. Hver besøkende får sin egen sandkasse i nettleseren: ingen passord,
ingen felles data og ingen server.

- Innloggingssiden viser **«Prøv som kontor / sjåfør / kunde»**, med ett klikk og uten passord.
- **«Vis som»** i toppmenyen bytter rolle uten å miste dataene, så man kan bestille som kunde, godta
  som kontor og fullføre som sjåfør.
- **Demolinjen** forklarer at alt lagres lokalt, og har «Start på nytt» og «Avslutt».
- **Tilpasset firmanavn:** `https://<din-demo>.netlify.app/?firma=Hansen%20Sug%20AS` viser mottakerens
  navn i appen og på PDF-rapporten. Navnet huskes til `?firma=` brukes tomt.

### Publisere på Netlify (gratis)

1. Logg inn på [app.netlify.com](https://app.netlify.com) med GitHub.
2. *Add new site → Import an existing project → GitHub* og velg repoet `sugekraft`.
3. Innstillingene leses fra `netlify.toml`. Trykk **Deploy**.
   **Ikke** legg inn `VITE_SUPABASE_*`-variabler. Demo-lenken skal aldri ha tilgang til ekte data.
4. Endre navnet under *Site configuration → Change site name* (f.eks. `sugekraft-demo`).

Netlify bygger automatisk på nytt hver gang det pushes til `main`.

## Backend (Supabase) og moduser

Appen har to moduser, og du velger på innloggingssiden:

- **Ekte data (server):** Supabase med innlogging, tilgangsregler i databasen, bilder i Storage og
  sanntid, slik at endringer vises hos alle med en gang. Krever `.env.local` (se `.env.example`).
- **Demo-modus (uten nett):** eksempeldata i nettleseren, fin til presentasjoner.

Uten `.env.local` kjører appen alltid i demo-modus. Oppsett av databasen står i
[`supabase/README.md`](supabase/README.md). Brukernavnene (`kontorbruker` osv.) virker i begge
modusene. I ekte modus kan man også logge inn med e-post.

Ved publisering (Netlify/Vercel) legges `VITE_SUPABASE_URL` og `VITE_SUPABASE_ANON_KEY` inn som
miljøvariabler i tjenesten.

## Kjøre

```bash
npm install
npm run dev        # utvikling, http://localhost:5173
npm run build      # lager dist/ (statiske filer)
npm run preview    # serverer dist/ lokalt
```

`dist/` kan legges på hvilken som helst statisk vert (Netlify, GitHub Pages, en webserver eller en
mappe på et webhotell). Den må serveres over http(s). Å åpne `index.html` direkte fra disk fungerer ikke.

## Tilpasse til et nytt firma (ca. 5 minutter)

1. **`src/config.ts`**: alt firmaspesifikt ligger her:
   - `company`: navn, org.nr, adresse og kontaktinfo (vises i appen og på PDF-en)
   - `logo`: filnavn i `public/` eller full URL. Sett til `''` for å bruke initialer.
   - `colors`: hovedfarge, topplinje, uthevingsfarge og statusfarger
   - `map`: kartsenter, zoom og kartstil. Adressesøket viser treff nærmest kartsenteret først.
   - `vehicles`: biler med type og registreringsnummer
   - `drivers`: sjåfører med telefon. Bil og sjåfør velges hver for seg i hvert oppdrag.
   - `services`: oppdragstyper
   - `massTypes`: massetyper. `hazardous: true` krever deklarasjonsnummer, `noMass: true` krever ikke mengde eller deponi.
   - `depots`: deponier og mottak
2. **`public/logo.svg`**: bytt ut med firmaets logo (SVG eller PNG).
3. Trykk **«Nullstill demo»** i appen, så bygges eksempeldataene på nytt med de nye innstillingene.
   Vil du nullstille hos alle som har åpnet demoen før, endrer du `storageKey` i konfigfilen.

Eksempeldataene (`src/data/seed.ts`) ligger rundt Oslo med ekte koordinater. Vil du flytte demoen til et
annet område, bytter du ut adressene i `A`-tabellen der, i tillegg til `map.center`. Biler, oppdragstyper,
masser og deponier hentes fra konfigfilen. Finnes et navn ikke der lenger, velges et gyldig alternativ, slik at demoen ikke går i stykker.
Datoene er relative til dagens dato og flyttes automatisk fram når demoen åpnes en senere dag.

## Brukere og roller

Demo-innlogginger (settes i `config.ts` under `users`):

| Brukernavn | Rolle | Ser |
|---|---|---|
| `kontorbruker` | Kontor | Alt: I dag, Jobber, Kunder, Biler, Rapporter |
| `sjåførbruker` | Sjåfør | Egne oppdrag (koblet til sjåfør via `driverId`) |
| `kundebruker` | Kunde | Kundeportalen for sin kunde (koblet via `clientId`) |

Passordene står ikke i repoet. `config.ts` har bare en SHA-256-hash (`passwordHash`). Slik bytter du passord:

```bash
node scripts/hash-password.mjs "NyttPassord"   # lim inn hashen i config.ts
```

Innloggingen er bare for demo (alt kjører i nettleseren) og huskes til man logger ut.
`sjåførbruker` kan også skrives `sjaforbruker`.

## Språk (norsk / engelsk)

Språkvelgeren **NO | EN** står i toppmenyen og på innloggingssiden, og valget huskes i nettleseren.

- All tekst i grensesnittet slås opp med `tr('Norsk tekst')`. Engelsk oversettelse ligger i
  `src/i18n/en.ts`, med norsk tekst som nøkkel. Mangler en oversettelse, vises norsk.
- Tjenester, massetyper, deponier, enheter og biltyper fra konfigfilen oversettes via
  `translations.en` i `src/config.ts`. Husk å legge inn engelske navn når du endrer dem.
- Fritekst skrevet av brukere (beskjeder, kommentarer, kundenavn og adresser) oversettes ikke.

## Kunder og bestillinger

- **Kunder** (admin): kunderegister med kontaktinfo og adresse. Herfra kan kontoret legge inn oppdrag for kunden.
- **Kundeportalen**: kunden ser egne bestillinger og oppdrag med status (Venter på godkjenning, Avvist,
  Bekreftet, Planlagt, Pågår og Utført), fremdrift og dokumentasjon. Kunden kan bestille nytt og trekke tilbake
  bestillinger som ikke er godkjent.
- **Godkjenning**: bestillinger fra kunder vises som «Ny bestilling» i liste og kart under Jobber (med tall på
  fanen). Kontoret kan godta (og sette på bil og sjåfør med en gang) eller avvise med begrunnelse, som kunden
  ser i portalen.
- Kontoret kan fortsatt legge inn oppdrag selv, også for kunder som ikke er i registeret (f.eks. telefonbestilling).

## Rapporter

Kundene har sine egne fakturasystemer. **Rapporter** lager en PDF-oppsummering av utførte jobber
(samleside og én side per jobb med statuspunkter, kjøreseddel og bilder) som legges ved fakturaen.
Velg én jobb, eller flere jobber for samme kunde.

## Bilder

Bilder komprimeres på telefonen før lagring: jobbilder til maks 1280 px og ca. 220 kB, kjøresedler til
maks 1600 px og ca. 350 kB (lesbar tekst). PDF-er komprimeres også.

## Statuser og plassering

- **Ny bestilling**: ikke sendt ut ennå, enten en bestilling fra kundeportalen (merket «Fra kunde – må
  godkjennes») eller en jobb uten sjåfør. **Aktiv**: tildelt en sjåfør. **Ferdig**: lukket av sjåføren.
  Underveis vises fremdriften: Planlagt, På vei, På stedet, I tanken og Ferdig.
  Statusen følger tildelingen automatisk, og bestillinger fra kunder vises i både liste og kart.
- Adressefeltet søker i Kartverkets adresseregister (Geonorge, gratis og uten nøkkel). Velger du et treff,
  settes nålen på adressen. Uten adresse klikker du i kartet i skjemaet eller drar nålen, og appen foreslår
  nærmeste registrerte adresse.
- Sjåføren får «Naviger» med veibeskrivelse til nålens koordinater, i Google Maps eller Apple Kart.
  iPhone/iPad bruker Apple Kart som standard, og valget huskes på enheten.
- Plasseringen endres under «Rediger» på jobben (klikk eller dra nålen i skjemaets kart).

## Kontoret: I dag

Kontoret åpner på **I dag**:

- **Trenger deg**: nye bestillinger fra kundeportalen (Godta / Avvis) og jobber uten sjåfør, som fordeles
  med ett trykk på sjåførens navn. Bilen hentes fra sjåførens andre jobber i dag.
- **Én kolonne per sjåfør** med dagens runde: hvor sjåføren er akkurat nå (på vei / på stedet), hva som
  ligger i tanken, og hvor mange jobber som er ferdige.
- **Jobber** har liste, kart og alle detaljer. **Biler** er oversikten over bilparken.

## Biler og sjåfører

- Biler (`vehicles`) og sjåfører (`drivers`) er adskilte lister i konfigfilen. Demoen har 2 av hver, og 2 kunder.
- I hvert oppdrag velges **bil** og **sjåfør** hver for seg. Uten sjåfør er oppdraget en **Ny bestilling**,
  med sjåfør er det **Aktivt**. Samme bil kan kjøres av forskjellige sjåfører på forskjellige oppdrag.
- **Biler**: navn, type, reg.nr., status (på oppdrag, har jobber i dag, ledig) og hvem som er i bilen nå.
  Fjernede biler beholdes i historikken, slik at gamle jobber og rapporter viser riktig bil.
- I demoen velger sjåføren **«Hvem kjører i dag?»** og får opp jobbene sine. Med ekte innlogging er sjåføren gitt.

## Sjåføren: dagens runde

Sjåføren kjører ofte en runde med flere jobber, og kan samle masser fra flere jobber før levering.
Ingenting er påkrevd – sjåføren fyller ut det som er relevant.

- **Forsiden**: hvor mange jobber som er ferdige i dag (med m³ hentet og timer på stedet), **I tanken**,
  jobben nå med «Naviger», resten av dagen og det som er ferdig.
- **På jobben**: tre store trykk – **Kjør hit**, **Jeg er fremme**, **Ferdig her** – som lagrer klokkeslettet.
  Punktene kan tas i hvilken som helst rekkefølge, og trykk på et punkt for å endre tiden eller angre.
  Kunden ser i portalen når sjåføren er på vei og på stedet.
- **Hva ble gjort?** masse (foreslås ut fra oppdragstypen), mengde, bilder og kommentar. Lagres automatisk.
- **I tanken**: «Ferdig her» på en jobb med masser legger den i tanken. **Lever på mottak** leverer én eller
  flere jobber samlet (blandet last): velg mottak, eventuelt kjøreseddelnummer og bilde av seddelen.
  Alle jobbene i lasset blir ferdige på en gang, og rapportene er klare.
- Jobber uten masser (spyling, inspeksjon) blir ferdige med en gang på «Ferdig her».
- Arbeidstiden i rapporten regnes fra «På stedet» til «Ferdig på stedet».

## Struktur

```
src/config.ts          konfigurasjon per firma
src/data/seed.ts       eksempeldata
src/store.ts           lagring (localStorage) og nullstilling
src/lib/pdf.ts         PDF-jobbrapport (jsPDF, lastes først ved bruk)
src/lib/photos.ts      bildekomprimering og genererte eksempelbilder
src/lib/geo.ts         adressesøk og nærmeste adresse (Geonorge)
src/lib/steps.ts       fremdrift (på vei, på stedet, i tanken, levert), tider
src/lib/fleet.ts       bilstatus utledet av oppdragene
src/lib/auth.ts        demo-innlogging og roller
src/i18n/              språk: tr()/trd() og engelsk ordbok (en.ts)
src/views/Clients.tsx  kunderegister (admin)
src/views/ClientPortal.tsx  kundeportal
src/views/             I dag (Today), Jobber (Office), Kunder, Biler (Fleet), Sjåfør, Rapporter (Archive), Kundeportal
src/components/        kart (Leaflet + Kartverket), jobbskjema, dialoger
```

## Begrensninger i demoen

- Data lagres bare i nettleseren på den maskinen demoen kjøres på.
- localStorage har plass til omtrent 5 MB. Bilder skaleres ned til maks 1280 px, men mange egne
  bilder kan fylle plassen. Appen gir da beskjed, og «Nullstill demo» rydder opp.
- Kart og adressesøk krever nett (Kartverket og Geonorge).

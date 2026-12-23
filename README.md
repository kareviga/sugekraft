# Sugekraft – demo

Webapp for sugebilfirmaer, med én side for bedriften (kontor og sjåfør) og én for kunden.
Fra bestilling til PDF-rapport, med kunden oppdatert automatisk hele veien.
Ren frontend (Vite + React + TypeScript). Data lagres i nettleserens localStorage.

## Offentlig demo-lenke (til firmaer som vil teste)

Samme lenke kan deles med alle. Hver besøkende får sin egen sandkasse i nettleseren: ingen passord,
ingen felles data og ingen server.

- Startsiden viser **«Prøv som bedrift»** og **«Prøv som kunde»**, med ett klikk og uten passord, og
  forklarer flyten i fire steg (bestilling, planlegging, utførelse, rapport).
- **Bedrift | Kunde** nederst i menyen bytter side uten å miste dataene, så man kan bestille som kunde,
  godta og fordele som bedrift, kjøre jobben på sjåførsiden og se varslene hos kunden.
- **Kom i gang** på oversikten er en liten guide med fem oppgaver som hukes av automatisk.
- Nederst i menyen står det at alt lagres lokalt, med «Start på nytt» og «Avslutt».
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
| `kontorbruker` | Bedrift | Alt: Oversikt, Jobber, Kalender, Sjåfør, Kunder, Rapporter, Oppsett |
| `sjåførbruker` | Sjåfør | Bare sin egen dag (koblet til sjåfør via `driverId`) |
| `kundebruker` | Kunde | Kundeportalen for sin kunde (koblet via `clientId`) |

Passordene står ikke i repoet. `config.ts` har bare en SHA-256-hash (`passwordHash`). Slik bytter du passord:

```bash
node scripts/hash-password.mjs "NyttPassord"   # lim inn hashen i config.ts
```

Innloggingen er bare for demo (alt kjører i nettleseren) og huskes til man logger ut.
`sjåførbruker` kan også skrives `sjaforbruker`.

## Språk (norsk / engelsk)

Språkvelgeren **NO | EN** står i menyen og på startsiden, og valget huskes i nettleseren.

- All tekst i grensesnittet slås opp med `tr('Norsk tekst')`. Engelsk oversettelse ligger i
  `src/i18n/en.ts`, med norsk tekst som nøkkel. Mangler en oversettelse, vises norsk.
- Tjenester, massetyper, deponier, enheter og biltyper fra konfigfilen oversettes via
  `translations.en` i `src/config.ts`. Husk å legge inn engelske navn når du endrer dem.
- Fritekst skrevet av brukere (beskjeder, kommentarer, kundenavn og adresser) oversettes ikke.

## Kunder og bestillinger

- **Kunder** (admin): kunderegister med kontaktinfo og adresse. Herfra kan kontoret legge inn oppdrag for kunden.
- **Kundeportalen** («Mine jobber»): kunden følger dagens jobber som en pakkesporing (Bekreftet → Planlagt →
  På vei → Utført → Rapport klar), ser bestillingene og **varslene** i faner, bestiller nytt, trekker tilbake
  bestillinger som ikke er godkjent og laster ned rapporten (PDF) for utførte jobber.
- **Godkjenning**: nye bestillinger vises under «Trenger deg» på oversikten og som «Ny bestilling» under
  Jobber. Kontoret kan godta (og sette på bil og sjåfør med en gang) eller avvise med begrunnelse. Kunden får
  beskjed med en gang.
- Kontoret kan fortsatt legge inn oppdrag selv, også for kunder som ikke er i registeret (f.eks. telefonbestilling).

## Rapporter

Kundene har sine egne fakturasystemer. **Rapporter** lager en PDF-oppsummering av utførte jobber
(samleside og én side per jobb med tider, masser, mottak, kjøreseddel og bilder) som legges ved fakturaen.
Velg én jobb, eller flere jobber for samme kunde. Kolonnen «Dokumentasjon» viser om noe mangler.
Kunden kan også laste ned rapporten selv i portalen.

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

## Meny

Menyen ligger til venstre (som i mTBM Tracker): Oversikt, Jobber, Kalender, Sjåfør, Kunder og Rapporter, og under
en strek Oppsett og språk. Nederst står brukeren, Bedrift | Kunde og «Start på nytt» / «Avslutt demo».
På mobil blir menyen en nedtrekksmeny bak menyknappen øverst til høyre.

Alle sider bruker samme ramme (`Page` i `src/components/ui.tsx`): samme bredde og marger, tittel og en
kort forklaring øverst til venstre, og hovedknappen øverst til høyre.

## Bedrift: Jobber

Standard er en oversiktlig liste med kunde, oppdrag, når, sjåfør og status, gruppert i Nye, Aktive og
Ferdige (faner for hver, og søk når det er mange jobber). **Vis i kart** viser listen og kartet side om
side (på mobil bare kartet), og **Vis liste** går tilbake.
Trykk på en jobb for å åpne den i et panel fra høyre (nederst på mobil): plan (sjåfør og bil),
fremdrift, dokumentasjon og loggen med kundevarsler. Esc eller × lukker panelet.

## Bedrift: Oversikt

- **Kom i gang** (demo): én linje med neste oppgave i guiden og «Vis meg».
- **Trenger deg**: nye bestillinger (Godta / Avvis), jobber uten sjåfør (fordel med ett trykk på navnet –
  bilen hentes fra sjåførens andre jobber i dag) og ferdige jobber som mangler dokumentasjon (Fyll ut).
- **Kart – i dag**: dagens jobber i kart. Trykk på en nål for å åpne jobben.
- **Dagsplan**: én tidslinje per sjåfør med dagens jobber som blokker (planlagt, på vei / på stedet,
  i tanken, ferdig) og en strek for «nå». Trykk på en jobb for å åpne den, eller på sjåføren for å se
  sjåførens jobber. På mobil vises bare sjåførene med hvor de er nå.
- **Siste hendelser**: de siste hendelsene og om kunden fikk beskjed. «Vis alle» viser hele dagen.
- **Uke**: antall jobber per dag denne uka (ferdige, planlagte/pågående og nye). Trykk for å åpne kalenderen.

## Bedrift: Kalender

Ukeplan med én rad per sjåfør (og «Ikke fordelt» øverst når det finnes slike jobber) og én kolonne per dag.
Bla mellom ukene med ‹ og ›, eller gå tilbake til «Denne uken». Trykk på en jobb for å åpne den i samme
panel som under Jobber. På mobil vises uka som en liste per dag.

## Sjåfør

Sjåførsiden er en liste over jobbene. Trykk på en jobb for å åpne den. På bedriftssiden velger man øverst
hvilken sjåfør man ser som. Logger en sjåfør inn med egen bruker, ser hen bare sine egne jobber.

- **Listen**: dagens jobber (det som gjenstår først, så det som ligger i tanken, så det som er ferdig) og
  kommende dager. Jobben som pågår, er markert.
- **På jobben**: Naviger / Ring, og **På vei · På stedet · Ferdig her · Levert** – trykk når det skjer, i
  hvilken som helst rekkefølge. Tiden lagres, og trykk på et punkt for å endre tiden eller angre. Den store
  knappen nederst viser det naturlige neste trykket. Under ligger dokumentasjonen.
- Når jobben er ferdig på stedet eller levert, går appen tilbake til listen.
- **I tanken**: «Ferdig her» på en jobb med masser legger den i tanken. **Lever på mottak** (fra en av
  jobbene i tanken) leverer én eller flere jobber samlet (blandet last): velg mottak, eventuelt
  kjøreseddelnummer og bilde av seddelen. Alle jobbene i lasset blir ferdige på en gang.
  Jobber uten masser blir ferdige med en gang.
- Arbeidstiden i rapporten regnes fra «På stedet» til «Ferdig på stedet».

## Dokumentasjon – fleksibel, men komplett

Dokumentasjonen er en sjekkliste på jobben: tid på stedet, masse og mengde, bilder, mottak, kjøreseddel
og deklarasjonsnummer (farlig avfall), pluss kommentar.

- **Sjåføren og kontoret** kan fylle ut hva som helst, når som helst – også i etterkant. Under Jobber kan
  kontoret registrere fremdrift og fylle ut på vegne av sjåføren. Loggen viser hvem som registrerte hva.
- **Ingenting hindrer at jobben avsluttes.** Det som mangler på ferdige jobber, vises under «Trenger deg»,
  på jobben og under Rapporter, så det kan følges opp.
- **Firmaet velger selv** under Oppsett hva som må være med.

## Kundevarsler

Kunden får beskjed automatisk når bestillingen er godkjent, jobben er planlagt (dato og sjåfør), sjåføren er
på vei, er fremme, jobben er utført og rapporten er klar. Firmaet slår av og på hvert varsel under Oppsett og
velger SMS, e-post eller begge. Varslene vises alltid i kundeportalen. I demoen sendes ingen SMS eller e-post.

Loggen bygges av hendelsene på jobben (`steps` med dato og hvem), så den virker likt i demo og med database,
uten ekstra tabeller. Valgene under Oppsett lagres i firmaoppsettet (`companies.settings`) i live-modus.

## Oppsett

Varsler til kunden, krav til dokumentasjon, bilparken (legg til, rediger og fjern biler) og sjåførene.

## Struktur

```
src/config.ts          konfigurasjon per firma
src/data/seed.ts       eksempeldata
src/store.ts           lagring (localStorage) og nullstilling
src/lib/pdf.ts         PDF-jobbrapport (jsPDF, lastes først ved bruk)
src/lib/photos.ts      bildekomprimering og genererte eksempelbilder
src/lib/geo.ts         adressesøk og nærmeste adresse (Geonorge)
src/lib/steps.ts       fremdrift (på vei, på stedet, i tanken, levert), tider
src/lib/work.ts        handlinger: registrere fremdrift, ferdig her, levere, avslutte
src/lib/docs.ts        dokumentasjon som sjekkliste og hva som mangler
src/lib/events.ts      logg og kundevarsler
src/lib/tour.ts        «Kom i gang»-guiden i demoen
src/lib/fleet.ts       bilstatus utledet av oppdragene
src/lib/auth.ts        demo-innlogging og roller
src/i18n/              språk: tr()/trd() og engelsk ordbok (en.ts)
src/views/Clients.tsx  kunderegister (admin)
src/views/ClientPortal.tsx  kundeportal
src/views/             Oversikt (Overview), Jobber (Office), Kalender (Calendar), Sjåfør (Driver), Kunder, Rapporter (Archive), Oppsett (Settings), Kundeportal
src/components/Work.tsx     fremdrift, dokumentasjon og levering (brukes av sjåfør og kontor)
src/components/Tracker.tsx  kundens sporing og loggen
src/components/DayPlan.tsx  dagsplanen på oversikten
src/components/        kart (Leaflet + Kartverket), jobbskjema, dialoger
```

## Begrensninger i demoen

- Data lagres bare i nettleseren på den maskinen demoen kjøres på.
- localStorage har plass til omtrent 5 MB. Bilder skaleres ned til maks 1280 px, men mange egne
  bilder kan fylle plassen. Appen gir da beskjed, og «Nullstill demo» rydder opp.
- Kart og adressesøk krever nett (Kartverket og Geonorge).

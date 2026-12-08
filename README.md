# Najdi ajťáka

Jednoduchý web, kde lidé (hlavně senioři) najdou ajťáka ve svém okolí: seznam seřazený podle vzdálenosti, mapa a hledání podle polohy nebo města / PSČ.

Web: https://najdiajtaka.cz/

## Jak to funguje

- Statická stránka na GitHub Pages. Seznam ajťáků je v [`data.json`](data.json).
- Mapa: Leaflet + OpenStreetMap. Hledání města: Nominatim.
- Přihláška: formulář [`pridat-se.html`](pridat-se.html) → Cloudflare Worker ([`worker/index.js`](worker/index.js), adresa `https://muj-ajtak.romanzdk.workers.dev/prihlaska`).
  - Worker zkontroluje údaje (`prihlaska.js`), ochranu proti robotům (Turnstile), najde město na mapě a ověří IČO v ARES.
  - Pak založí **soukromé** issue v `romanzdk/najdi-ajtaka-prihlasky`; o novém issue přijde e-mail z GitHub Actions.
- Schválení je automatické: hned po založení issue ho workflow v soukromém repu zkontroluje (pravidla jsou tam, ne tady) a buď ajťáka zapíše do `data.json` (`scripts/schvalit.mjs`; oprava od téhož člověka přepíše jeho kartu), nebo dá štítek `podezrele`. Ruční schválení: štítek `schvaleno`.

## Ruční přidání nebo odebrání

Uprav `data.json` (souřadnice města najdeš třeba na mapy.com, zaokrouhli na 4 desetinná místa):

```json
{ "id": "rucne-1", "name": "Jan Novák", "city": "Mnichovice", "lat": 49.936, "lon": 14.709,
  "phone": "777123456", "services": ["pocitac", "telefon"], "visits": true }
```

Vyplň aspoň jeden kontakt (`phone` nebo `email`) a aspoň jeden typ pomoci v `services`: `pocitac`, `telefon`, `internet`, `tiskarna` nebo `ostatni`. Nepovinná pole jsou `web`, `note` a dvojice `ico` + `icoName`. Pole `visits` určuje, jestli ajťák přijíždí domů.

## Worker

```sh
npx wrangler deploy                       # nasazení
npx wrangler secret put GITHUB_TOKEN      # token: jen najdi-ajtaka-prihlasky, Issues: write
npx wrangler secret put TURNSTILE_SECRET  # z Cloudflare → Turnstile
```

## Vývoj

Projekt nemá žádné závislosti ani build krok, `npm install` není potřeba.

```sh
npm test                 # node --test
python3 -m http.server   # pak http://localhost:8000
```

## Nasazení

- Web: stačí commit do `main` — GitHub Pages staví z `main` (kořen repa, CNAME `najdiajtaka.cz`).
- Worker: `npx wrangler deploy` (viz výše).

## Licence

Kód je proprietární, všechna práva vyhrazena. Třetí strany: písmo Plus Jakarta Sans
(SIL OFL 1.1, `fonts/OFL.txt`), Leaflet (BSD 2-Clause, `vendor/leaflet/LICENSE`),
mapová data © OpenStreetMap přispěvatelé.

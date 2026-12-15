# Water Watch

Morocco's dam levels, every day, as open data, and a site in Arabic, French and English that shows each dam
and river basin on a map, with its history and how it compares with a year earlier:
https://yahia-raki-fullstack.github.io/water-watch/

## Where the figures come from

The Ministry of Equipment and Water publishes the levels on its **Maa Dialna** platform:
[maadialna.ma](https://maadialna.ma/ar). Water Watch reads two pages there and changes nothing:

| Page | What it gives |
| --- | --- |
| `https://maadialna.ma/ar` | the national fill rate, stock and capacity, and the date they describe |
| `https://maadialna.ma/ar/get-bassin` | the 9 river basins and their 69 major dams: fill rate, stock, and the same day a year earlier |

Water Watch is not an official source. For decisions, check maadialna.ma.

## The data

[`data/`](data) holds one file per day and three history tables, all in million m³ and percent:

| File | One row per |
| --- | --- |
| `daily/<date>.json` | the full reading of that day, with when and where it was read |
| `national.csv` | day |
| `basins.csv` | day and basin (`MH1` to `MH9`, the ministry's codes) |
| `dams.csv` | day and dam |

`rate_last_year` is the ministry's own figure for the same day a year earlier, kept in its own column. It is
empty where the ministry shows none. History starts on 14 December 2026, the first day collected.

`places/dams.json` gives each dam a slug, a Latin-script name and, where one could be sourced, its location
with a link to where it came from: [Wikidata](https://www.wikidata.org) (CC0) or
[OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL, © OpenStreetMap contributors). 46 of the 69
dams have one; the others are left without a location rather than guessed. `places/basins.json` names the
nine basins in the three languages.

`places/sites.json` describes the real site of the 35 dams whose outline is mapped in OpenStreetMap: the
outline, the type of dam (from Wikidata or OpenStreetMap where recorded, otherwise estimated from how wide the
outline is, and marked as such), the crest and full levels, and how the water level rises with the volume
stored. `places/terrain/<slug>.png` holds the ground around each one: a 192 by 192 grid of heights in tenths of
a metre (red and green) with flags in blue, from the [Terrain Tiles on AWS Open Data](https://registry.opendata.aws/terrain-tiles/)
(mostly NASA's SRTM, public domain; [sources](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)).
`places/imagery/<slug>.jpg` colours the same square from space, from
[Sentinel-2 cloudless 2016](https://s2maps.eu) by EOX IT Services GmbH (contains modified Copernicus Sentinel
data 2016), CC BY 4.0. The elevation survey saw some lakes full of water, so their beds are not in the data; where that is the case
the bed is drawn, `bedDrawn` says so, and the page says so too. `places/photos.json` credits the photo shown
for 23 dams: each one is from [Wikimedia Commons](https://commons.wikimedia.org) under a free licence, and keeps
its author, licence and file page.

Free to reuse; please credit the Ministry of Equipment and Water (Maa Dialna) as the source of the figures.

## How collecting works

`npm run collect` reads both pages, then refuses to save anything that does not add up:

- 9 basins, each listing as many dams as it says it has;
- each basin's dams add up to the basin, and the basins add up to the country;
- the national rate matches stock divided by capacity.

A GitHub Action runs it at 12:00 and 18:00 Morocco time and commits any new day. A run that finds nothing new
commits nothing. A failed run (source down, figures that do not add up, or a source stuck on an old day for
more than 4 days) emails the repository owner, and the saved history stays as it was.

```
npm install
npm test           # parser tests on a saved real reading (collector/fixtures)
npm run collect    # read today's levels and save them; add -- --dry to only check
```

Needs Node 24 or later, which runs the TypeScript files directly.

`npm run places` rebuilds the site files above from OpenStreetMap, Wikidata, the terrain tiles, the satellite
imagery and Commons; add `-- --no-photos` to keep the photos as they are. It is
run by hand, not on a schedule, and its output is committed, so the site builds without the network.

## The site

An [Astro](https://astro.build) site in `src/`, built from `data/` into static pages: `/ar/`, `/fr/` and `/en/`,
with a page per basin and per dam. The maps are drawn at build time with d3-geo. In the browser run the dams
table (React) and the 3D views (three.js, loaded only when one is on screen): a dam's real site where it is
known, an imagined valley otherwise. The built site also serves the data files under `/data/`.

```
npm run dev        # local site at http://localhost:4321/water-watch/
npm run build      # static site in dist/
```

The "Publish the site" workflow rebuilds it on every push and after each successful collect, and publishes it
on GitHub Pages. The country outline is Natural Earth (public domain).

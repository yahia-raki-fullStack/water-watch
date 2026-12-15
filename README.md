# Water Watch

Morocco's dam levels, every day, as open data. The site (coming next) will show each dam and river basin on a
map, with its history and how it compares with a year earlier.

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

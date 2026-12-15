// Reads today's dam levels from the Ministry of Equipment and Water's "Maa Dialna" site, checks them,
// and saves them to data/. Run: npm run collect   (add --dry to check without saving)
//
// Two light visits a day (two pages each) until the new day appears. The site is credited on every page of Water Watch.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseBasins, parseNational } from './parse.ts'
import { check, Reading } from './schema.ts'
import { latestDate, save } from './store.ts'

const HOME = 'https://maadialna.ma/ar'
const FEED = 'https://maadialna.ma/ar/get-bassin'
const AGENT = 'WaterWatch/0.1 (open data project; reads twice a day)'
const DATA = fileURLToPath(new URL('../data', import.meta.url))
// If the source has not moved on in this many days, something is wrong there or here: fail so GitHub emails.
const STALE_AFTER_DAYS = 4

async function get(url: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(30_000) })
      if (!res.ok) throw new Error(`${url} answered ${res.status}`)
      return await res.text()
    } catch (err) {
      if (attempt === 3) throw err
      await new Promise((r) => setTimeout(r, attempt * 20_000))
    }
  }
}

const dry = process.argv.includes('--dry')
const [home, feed] = await Promise.all([get(HOME), get(FEED)])
const { date, national } = parseNational(home)

const reading = Reading.parse({
  date,
  fetchedAt: new Date().toISOString(),
  source: { name: 'Ministère de l’Équipement et de l’Eau, plateforme Maa Dialna', pages: [HOME, FEED] },
  national,
  basins: parseBasins(JSON.parse(feed)),
})

const problems = check(reading)
if (problems.length) {
  console.error(`Not saved: the figures for ${date} do not add up.\n- ${problems.join('\n- ')}`)
  process.exit(1)
}

const damCount = reading.basins.reduce((n, b) => n + b.dams.length, 0)
console.log(`${date}: ${national.rate}% full, ${national.stockMm3} million m³, ${reading.basins.length} basins, ${damCount} dams`)

const ageDays = (Date.now() - Date.parse(`${date}T12:00:00Z`)) / 86_400_000
if (ageDays > STALE_AFTER_DAYS) {
  console.error(`The source still shows ${date}, ${Math.floor(ageDays)} days ago. Check maadialna.ma.`)
  process.exit(1)
}

if (dry) process.exit(0)
const previous = await latestDate(DATA)
if (previous === date && (await unchanged(reading))) {
  console.log(`Already saved ${date}, nothing new yet.`)
  process.exit(0)
}
await save(DATA, reading)
console.log(previous === date ? `Updated ${date}: the source corrected its figures.` : `Saved ${date}.`)

/** True when the saved reading for this date has the same figures (only the fetch time differs). */
async function unchanged(r: Reading): Promise<boolean> {
  const saved = await readFile(join(DATA, 'daily', `${r.date}.json`), 'utf8').catch(() => null)
  if (!saved) return false
  const figures = (x: Reading) => JSON.stringify({ ...x, fetchedAt: undefined })
  return figures(JSON.parse(saved)) === figures(r)
}

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Reading } from './schema.ts'

/**
 * Saves a reading as data/daily/<date>.json plus three history tables (national, basins, dams), one row
 * per day and place. Saving the same date again replaces that day's rows, so a re-run or a corrected
 * figure from the source never makes duplicates.
 *
 * "rate_last_year" is the source's own figure for the same day a year earlier. It stays in its own
 * column and is never written as a reading for last year's date: it was reported, not measured by us.
 */
export async function save(dataDir: string, reading: Reading): Promise<void> {
  await mkdir(join(dataDir, 'daily'), { recursive: true })
  await writeFile(join(dataDir, 'daily', `${reading.date}.json`), JSON.stringify(reading, null, 2) + '\n')

  const { date, national, basins } = reading
  await upsert(
    join(dataDir, 'national.csv'),
    ['date', 'rate', 'stock_mm3', 'capacity_mm3', 'rate_last_year'],
    date,
    [[date, national.rate, national.stockMm3, national.capacityMm3, national.rateLastYear]],
  )
  await upsert(
    join(dataDir, 'basins.csv'),
    ['date', 'basin_id', 'basin_name_ar', 'rate', 'stock_mm3', 'rate_last_year', 'dam_count'],
    date,
    basins.map((b) => [date, b.id, b.nameAr, b.rate, b.stockMm3, b.rateLastYear, b.damCount]),
  )
  await upsert(
    join(dataDir, 'dams.csv'),
    ['date', 'basin_id', 'dam_name_ar', 'rate', 'stock_mm3', 'rate_last_year'],
    date,
    basins.flatMap((b) => b.dams.map((d) => [date, b.id, d.nameAr, d.rate, d.stockMm3, d.rateLastYear])),
  )
}

type Cell = string | number | null

const cell = (v: Cell) => {
  if (v === null) return ''
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

async function upsert(file: string, header: string[], date: string, rows: Cell[][]): Promise<void> {
  const existing = await readFile(file, 'utf8').catch(() => '')
  const kept = existing
    .split('\n')
    .slice(1)
    .filter((line) => line && !line.startsWith(`${date},`))
  const lines = [...kept, ...rows.map((r) => r.map(cell).join(','))].sort()
  await writeFile(file, [header.join(','), ...lines].join('\n') + '\n')
}

/** The newest date already saved, or null when nothing is. */
export async function latestDate(dataDir: string): Promise<string | null> {
  const national = await readFile(join(dataDir, 'national.csv'), 'utf8').catch(() => '')
  const dates = national.split('\n').slice(1).filter(Boolean).map((l) => l.slice(0, 10))
  return dates.sort().at(-1) ?? null
}

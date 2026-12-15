import { z } from 'zod'

const rate = z.number().min(0).max(100)
const volume = z.number().nonnegative()

export const Dam = z.object({
  nameAr: z.string().min(1),
  rate,
  stockMm3: volume,
  /** The source's figure for the same day a year earlier; null where it shows "—". */
  rateLastYear: rate.nullable(),
})

export const Basin = z.object({
  /** The ministry's hydraulic region code, MH1 to MH9. */
  id: z.string().regex(/^MH\d+$/),
  nameAr: z.string().min(1),
  rate,
  stockMm3: volume,
  rateLastYear: rate.nullable(),
  /** How many dams the source says the basin has; checked against the dams listed. */
  damCount: z.number().int().positive(),
  dams: z.array(Dam),
})

export const Reading = z.object({
  /** The day the figures describe, as the source states it (not the day they were fetched). */
  date: z.iso.date(),
  fetchedAt: z.iso.datetime(),
  source: z.object({ name: z.string(), pages: z.array(z.url()) }),
  national: z.object({
    rate,
    stockMm3: volume,
    capacityMm3: volume.positive(),
    rateLastYear: rate.nullable(),
  }),
  basins: z.array(Basin),
})

export type Dam = z.infer<typeof Dam>
export type Basin = z.infer<typeof Basin>
export type Reading = z.infer<typeof Reading>

/**
 * Cross-checks the figures against each other. The source's own totals must agree: dams add up to their
 * basin, basins add up to the country, and the national rate matches stock over capacity. Returns the
 * problems found; an empty list means the reading is safe to save.
 */
export function check(reading: Reading): string[] {
  const problems: string[] = []
  const { national, basins } = reading
  const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance

  if (basins.length !== 9) problems.push(`expected 9 basins, found ${basins.length}`)
  const ids = new Set(basins.map((b) => b.id))
  if (ids.size !== basins.length) problems.push('two basins share an id')

  // Each figure is rounded to 0.01, so sums may drift by a few hundredths.
  for (const b of basins) {
    if (b.dams.length !== b.damCount) problems.push(`${b.id}: source says ${b.damCount} dams, listed ${b.dams.length}`)
    const sum = b.dams.reduce((s, d) => s + d.stockMm3, 0)
    if (!near(sum, b.stockMm3, 0.01 * b.dams.length + 0.05))
      problems.push(`${b.id}: dams hold ${sum.toFixed(2)} but the basin says ${b.stockMm3}`)
  }

  const basinSum = basins.reduce((s, b) => s + b.stockMm3, 0)
  if (!near(basinSum, national.stockMm3, 0.1))
    problems.push(`basins hold ${basinSum.toFixed(2)} but the national stock is ${national.stockMm3}`)

  const computed = (national.stockMm3 / national.capacityMm3) * 100
  if (!near(computed, national.rate, 0.02))
    problems.push(`national rate ${national.rate}% does not match stock over capacity (${computed.toFixed(2)}%)`)

  const names = basins.flatMap((b) => b.dams.map((d) => d.nameAr))
  if (new Set(names).size !== names.length) problems.push('two dams share a name')
  if (names.length < 50 || names.length > 150) problems.push(`${names.length} dams is outside the expected 50 to 150`)

  return problems
}

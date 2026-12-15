import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { number, parseBasins, parseNational } from './parse.ts'
import { check, Reading } from './schema.ts'

// Real pages from 14 December 2026. If the source changes its layout, these tests show what moved.
const dir = new URL('./fixtures/2026-12-14/', import.meta.url)
const home = readFileSync(new URL('home-national.html', dir), 'utf8')
const feed = JSON.parse(readFileSync(new URL('get-bassin.json', dir), 'utf8'))

const reading = (): Reading => {
  const { date, national } = parseNational(home)
  return Reading.parse({
    date,
    fetchedAt: '2026-12-14T10:00:00.000Z',
    source: { name: 'test', pages: ['https://maadialna.ma/ar'] },
    national,
    basins: parseBasins(feed),
  })
}

describe('number', () => {
  it('reads thousands written with a narrow no-break space', () => {
    expect(number('2 450.11')).toBe(2450.11)
    expect(number('11 065.83')).toBe(11065.83)
  })
  it('refuses anything that is not a number', () => {
    expect(() => number('—')).toThrow()
    expect(() => number('12,5')).toThrow()
  })
})

describe('national figures', () => {
  it('reads the date the figures describe, in Moroccan month names', () => {
    expect(parseNational(home).date).toBe('2026-12-14')
  })
  it('reads rate, stock, capacity and the same day last year', () => {
    expect(parseNational(home).national).toEqual({
      rate: 64.99,
      stockMm3: 11065.83,
      capacityMm3: 17027.59,
      rateLastYear: 31.41,
    })
  })
})

describe('basins and dams', () => {
  const basins = parseBasins(feed)

  it('finds all 9 basins and 69 dams', () => {
    expect(basins.map((b) => b.id).sort()).toEqual(['MH1', 'MH2', 'MH3', 'MH4', 'MH5', 'MH6', 'MH7', 'MH8', 'MH9'])
    expect(basins.reduce((n, b) => n + b.dams.length, 0)).toBe(69)
  })

  it('reads a basin with its last-year figure', () => {
    const bouRegreg = basins.find((b) => b.id === 'MH5')!
    expect(bouRegreg).toMatchObject({ nameAr: 'أبي رقراق', rate: 74.89, stockMm3: 1103.38, rateLastYear: 48.78, damCount: 5 })
  })

  it('reads dams, with null where the source shows no figure for last year', () => {
    const dams = basins.find((b) => b.id === 'MH5')!.dams
    expect(dams[0]).toEqual({ nameAr: 'تيداس', rate: 79.27, stockMm3: 400.93, rateLastYear: null })
    expect(dams[1]).toEqual({ nameAr: 'تامسنا', rate: 76.86, stockMm3: 39.66, rateLastYear: 34.84 })
  })

  it('reads stocks of a thousand million m³ and more', () => {
    const big = basins.flatMap((b) => b.dams).filter((d) => d.stockMm3 >= 1000)
    expect(big.map((d) => d.stockMm3).sort()).toEqual([1094.89, 2450.11])
  })
})

describe('cross-checks', () => {
  it('pass on the real reading', () => {
    expect(check(reading())).toEqual([])
  })

  it('catch a dam that went missing', () => {
    const r = reading()
    r.basins[0]!.dams.pop()
    expect(check(r).join(' ')).toMatch(/source says 5 dams, listed 4/)
  })

  it('catch a figure that does not add up', () => {
    const r = reading()
    r.national.stockMm3 += 500
    expect(check(r).length).toBeGreaterThan(0)
  })
})

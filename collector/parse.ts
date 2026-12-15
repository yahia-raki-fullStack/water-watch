import { parse as parseHtml, type HTMLElement } from 'node-html-parser'
import { z } from 'zod'
import type { Basin, Dam } from './schema.ts'

// The source writes thousands with a narrow no-break space ("2 450.11") and decimals with a point.
export function number(text: string): number {
  const cleaned = text.replace(/[\s   ]/g, '')
  if (!/^\d+(\.\d+)?$/.test(cleaned)) throw new Error(`not a number: "${text}"`)
  return Number(cleaned)
}

const NUM = String.raw`(\d[\d\s   ]*(?:\.\d+)?)`

/** The months as written in Morocco (يوليوز, غشت, شتنبر…), not the Levantine or Gulf names. */
const MONTHS: Record<string, number> = {
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ماي: 5, يونيو: 6,
  يوليوز: 7, غشت: 8, شتنبر: 9, أكتوبر: 10, نونبر: 11, دجنبر: 12,
}

const text = (html: string) => parseHtml(html).textContent.replace(/[ \t\r\n]+/g, ' ')

function match(source: string, pattern: RegExp, what: string): RegExpMatchArray {
  const found = source.match(pattern)
  if (!found) throw new Error(`could not find ${what}`)
  return found
}

/** The national figures and the date they describe, from the homepage's "حالة السدود في المغرب" block. */
export function parseNational(homeHtml: string) {
  const page = text(homeHtml)
  const start = page.indexOf('حالة السدود في المغرب')
  const end = page.indexOf('ترتيب الأحواض المائية', start)
  if (start < 0 || end < 0) throw new Error('could not find the national block')
  const block = page.slice(start, end)

  const [, day, monthName, year] = match(block, /إلى غاية يوم\s+\S+\s+(\d{1,2})\s+(\S+)\s+(\d{4})/, 'the date')
  const month = MONTHS[monthName!]
  if (!month) throw new Error(`unknown month "${monthName}"`)
  const date = `${year}-${String(month).padStart(2, '0')}-${day!.padStart(2, '0')}`

  const lastYear = block.match(new RegExp(String.raw`نفس اليوم من السنة الماضية:\s*%\s*${NUM}`))
  return {
    date,
    national: {
      rate: number(match(block, new RegExp(String.raw`النسبة الإجمالية لملء السدود\s*%\s*${NUM}`), 'the national rate')[1]!),
      stockMm3: number(match(block, new RegExp(String.raw`المخزون الحالي\s*${NUM}\s*مليون`), 'the national stock')[1]!),
      capacityMm3: number(match(block, new RegExp(String.raw`السعة الإجمالية\s*${NUM}\s*مليون`), 'the national capacity')[1]!),
      rateLastYear: lastYear ? number(lastYear[1]!) : null,
    },
  }
}

const FeedBasin = z.object({
  title: z.string(),
  field_id_region_hydraulique: z.string(),
  field_taux_de_remplissage: z.string(),
  field_volume: z.string(),
  field_modal_content_barrage: z.string(),
})

const LAST_YEAR = new RegExp(String.raw`نفس اليوم من السنة الماضية:?\s*(—|%\s*${NUM})`)

function lastYearFrom(source: string): number | null {
  const found = source.match(LAST_YEAR)
  if (!found || found[1] === '—') return null
  return number(found[2]!)
}

/** One dam's card: its name in <strong>, then today's rate, last year's rate and the stock. */
function parseDam(name: HTMLElement): Dam | null {
  const card = name.parentNode?.parentNode
  if (!card) return null
  const body = card.textContent.replace(/[ \t\r\n]+/g, ' ')
  if (!body.includes('المخزون')) return null
  const nameAr = name.textContent.trim()
  const afterName = body.slice(body.indexOf(nameAr) + nameAr.length)
  return {
    nameAr,
    rate: number(match(afterName, new RegExp(String.raw`%\s*${NUM}`), `the rate of ${nameAr}`)[1]!),
    stockMm3: number(match(afterName, new RegExp(String.raw`المخزون:\s*${NUM}\s*مليون`), `the stock of ${nameAr}`)[1]!),
    rateLastYear: lastYearFrom(afterName),
  }
}

/** Basins and their dams, from the JSON the homepage loads (/ar/get-bassin). */
export function parseBasins(feed: unknown): Basin[] {
  return z.array(FeedBasin).parse(feed).map((b) => {
    const modal = parseHtml(b.field_modal_content_barrage)
    const all = modal.textContent.replace(/[ \t\r\n]+/g, ' ')
    const listStart = all.indexOf('عدد السدود')
    const dams = modal
      .querySelectorAll('strong')
      .map(parseDam)
      .filter((d): d is Dam => d !== null)
    return {
      id: b.field_id_region_hydraulique.trim(),
      nameAr: b.title.trim().replace(/\s+/g, ' '),
      rate: number(b.field_taux_de_remplissage),
      stockMm3: number(b.field_volume),
      rateLastYear: lastYearFrom(listStart > 0 ? all.slice(0, listStart) : all),
      damCount: Number(match(all, /عدد السدود:\s*(\d+)/, `the dam count of ${b.title.trim()}`)[1]),
      dams,
    }
  })
}

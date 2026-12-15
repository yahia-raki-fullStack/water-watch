// Reads the collected readings and the place lists at build time. Nothing here runs in the browser.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Reading } from '../../collector/schema.ts'
import type { Site } from './dam-scene.ts'
import type { Lang } from './i18n.ts'

const DATA = join(process.cwd(), 'data')

type Location = { lat: number; lng: number; source: 'Wikidata' | 'OpenStreetMap'; url: string }
type Place = { slug: string; nameAr: string; nameLatin: string; basin: string; location: Location | null }
type BasinName = { id: string; nameAr: string; nameFr: string; nameEn: string }

const readJson = (file: string): unknown => JSON.parse(readFileSync(join(DATA, file), 'utf8'))

export const readings: Reading[] = readdirSync(join(DATA, 'daily'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => Reading.parse(readJson(join('daily', f))))

const newest = readings.at(-1)
if (!newest) throw new Error('No readings in data/daily')
export const latest: Reading = newest

const places = readJson('places/dams.json') as Place[]
const basinNames = readJson('places/basins.json') as BasinName[]

/** A dam's real site, written by collector/places.ts: footprint, type, terrain and its volume curve. */
export type SiteRecord = Site & {
  osm: { id: number; url: string; name: string | null }
  kindFrom: 'wikidata' | 'osm' | 'photo' | 'footprint'
  heightM: number | null
  heightFrom: 'wikidata' | 'osm' | null
  bedDrawn: boolean
}
export type Photo = { file: string; page: string; author: string; license: string; licenseUrl: string | null; width: number; height: number }
const sites = readJson('places/sites.json') as Record<string, SiteRecord>
const photos = readJson('places/photos.json') as Record<string, Photo>

export const basinName = (id: string, lang: Lang): string => {
  const b = basinNames.find((n) => n.id === id)
  if (!b) return id
  return lang === 'ar' ? b.nameAr : lang === 'fr' ? b.nameFr : b.nameEn
}

// A dam the ministry adds later has no entry in places/dams.json yet. It still gets a page, under a
// stable slug made from its Arabic name, and shows its Arabic name in every language until it is added.
const fallbackSlug = (basin: string, nameAr: string) => {
  let h = 2166136261
  for (const ch of nameAr) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0
  return `${basin.toLowerCase()}-${h.toString(36)}`
}

export type DamView = {
  slug: string
  nameAr: string
  nameLatin: string | null
  basinId: string
  rate: number
  stockMm3: number
  rateLastYear: number | null
  /** Worked out from stock and rate; null when the rate is 0 and capacity cannot be derived. */
  capacityMm3: number | null
  location: Location | null
  site: SiteRecord | null
  photo: Photo | null
}

const placeFor = (basin: string, nameAr: string) => places.find((p) => p.basin === basin && p.nameAr === nameAr)

export const dams: DamView[] = latest.basins.flatMap((b) =>
  b.dams.map((d) => {
    const place = placeFor(b.id, d.nameAr)
    return {
      slug: place?.slug ?? fallbackSlug(b.id, d.nameAr),
      nameAr: d.nameAr,
      nameLatin: place?.nameLatin ?? null,
      basinId: b.id,
      rate: d.rate,
      stockMm3: d.stockMm3,
      rateLastYear: d.rateLastYear,
      capacityMm3: d.rate > 0 ? (d.stockMm3 * 100) / d.rate : null,
      location: place?.location ?? null,
      site: (place && sites[place.slug]) || null,
      photo: (place && photos[place.slug]) || null,
    }
  }),
)

export const damName = (d: Pick<DamView, 'nameAr' | 'nameLatin'>, lang: Lang) =>
  lang === 'ar' ? d.nameAr : (d.nameLatin ?? d.nameAr)

export const basins = [...latest.basins].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))

export type Point = { date: string; rate: number; stockMm3: number }

export const nationalHistory = (): Point[] =>
  readings.map((r) => ({ date: r.date, rate: r.national.rate, stockMm3: r.national.stockMm3 }))

export const basinHistory = (id: string): Point[] =>
  readings.flatMap((r) => {
    const b = r.basins.find((x) => x.id === id)
    return b ? [{ date: r.date, rate: b.rate, stockMm3: b.stockMm3 }] : []
  })

export const damHistory = (dam: DamView): Point[] =>
  readings.flatMap((r) => {
    const d = r.basins.find((x) => x.id === dam.basinId)?.dams.find((x) => x.nameAr === dam.nameAr)
    return d ? [{ date: r.date, rate: d.rate, stockMm3: d.stockMm3 }] : []
  })

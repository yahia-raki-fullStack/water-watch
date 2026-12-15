// Builds the real-site data behind each dam's page from free, open sources:
//
//   - the dam's footprint, from OpenStreetMap (ODbL),
//   - the type of dam and its height where recorded, from Wikidata (CC0) or OpenStreetMap,
//   - the ground around it, from the Terrain Tiles on AWS Open Data (mostly SRTM, public domain),
//   - the colours of the ground seen from space, from Sentinel-2 cloudless 2016 by EOX (CC BY 4.0),
//   - a photo where a freely licensed one exists on Wikimedia Commons, with its author and licence.
//
// Run by hand (`npm run places`), not on every build: the output is committed, so the site builds offline.
// Writes data/places/sites.json, data/places/terrain/<slug>.png, data/places/imagery/<slug>.jpg and
// public/photos/<slug>.jpg + data/places/photos.json.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import jpeg from 'jpeg-js'
import pngjs from 'pngjs'

const { PNG } = pngjs
const ROOT = join(import.meta.dirname, '..')
const PLACES = join(ROOT, 'data', 'places')
const CACHE = join(ROOT, '.cache', 'terrain')
const UA = { 'User-Agent': 'WaterWatch/0.1 (open data project; https://github.com/yahia-raki-fullStack/water-watch)' }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Place = {
  slug: string
  nameAr: string
  nameLatin: string
  basin: string
  location: { lat: number; lng: number; source: string; url: string } | null
}
type OsmWay = { type: 'way'; id: number; tags: Record<string, string>; geometry: { lat: number; lon: number }[] }

const places: Place[] = JSON.parse(readFileSync(join(PLACES, 'dams.json'), 'utf8'))
const located = places.filter((p) => p.location)

// ---------- small helpers ----------

const R = 6371008.8
const RAD = Math.PI / 180
const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((b.lon - a.lon) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD), (b.lat - a.lat) * RAD) * R
const norm = (s = '') =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z؀-ۿ0-9]/g, '')
const getJson = async (url: string, init: RequestInit = {}) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { ...init, headers: { ...UA, ...(init.headers ?? {}) } })
    const text = await res.text()
    if (res.ok) {
      try {
        return JSON.parse(text)
      } catch {
        // A rate-limit page instead of JSON: wait and try again.
      }
    }
    await sleep(10000 * (attempt + 1))
  }
  throw new Error(`gave up on ${url}`)
}

// ---------- 1. footprints from OpenStreetMap ----------

/**
 * Footprints that were checked by hand where the automatic match would be wrong or would miss.
 * Michlifen: OpenStreetMap names the wall after the village beside it, Ben Smim; Commons photos taken at the
 * spot are titled "Michlifen Dam, Ben Smim Village". El Mansour Eddahbi: the OSM name is spelled differently.
 */
const FOOTPRINT_OVERRIDES: Record<string, number> = { michlifen: 1172877855, 'al-mansour-eddahbi': 315079634 }
/**
 * Dams whose 3D view was matched by hand to their photo (the one in photos.json, from Commons):
 *  - view, polar: where the photo was taken from, in degrees round from straight downstream and down from
 *    straight overhead; the scene opens there.
 *  - water: a patch of open water in the photo, as fractions of its width and height [x0, y0, x1, y1]; the
 *    lake is coloured with that patch's average colour.
 *  - land: a patch of hillside in the photo; the satellite colours are graded so their average matches it
 *    (the mosaic shows the dry season, photos are often taken in spring). Left out where the hillside
 *    is a mix (dark trees on bright grass) whose average colour reads as neither.
 *  - wall: a sunlit patch of the wall's concrete, where it is painted or stained a colour of its own.
 *  - concrete: the photo shows a concrete wall where no type is recorded (Wikidata, OpenStreetMap); it is
 *    drawn as a gravity wall and labelled only as concrete.
 *  - stepped: the photo shows the downstream face built as steps (roller-compacted concrete), drawn so.
 *  - distance: how far back the photo was taken, as a multiple of the usual camera distance.
 *  - emblem: the national emblem and the motto "الله الوطن الملك" are laid in white stones on the downstream
 *    face, as the photo shows. Many Moroccan dams carry them; only those seen in a photo are marked.
 */
type Patch = [number, number, number, number]
const PHOTO_MATCH: Record<string, { view: number; polar: number; distance?: number; water?: Patch; land?: Patch; wall?: Patch; concrete?: true; emblem?: true; stepped?: true }> = {
  'youssef-ben-tachfine': { view: 45, polar: 66, water: [0.5, 0.45, 0.75, 0.55], land: [0.03, 0.3, 0.28, 0.42], emblem: true },
  'bin-el-ouidane': { view: 180, polar: 74, distance: 1.5, water: [0.35, 0.65, 0.8, 0.9], land: [0.2, 0.08, 0.75, 0.3] },
  // Taken from the crest, looking up the lake; the closest view that keeps the wall in sight is just behind it.
  'hassan-ii': { view: 0, polar: 70, distance: 0.7, water: [0.2, 0.6, 0.8, 0.9], land: [0.0, 0.24, 0.3, 0.36] },
  // Taken from the shore, across the lake; the wall is out of frame, so the view looks at it across the water.
  'mohammed-v': { view: 180, polar: 80, distance: 1.2, water: [0.1, 0.165, 0.9, 0.2], land: [0.15, 0.1, 0.6, 0.13] },
  // Taken from the end of the wall, looking out over the lake.
  'dar-khrofa': { view: 30, polar: 70, distance: 0.45, water: [0.45, 0.3, 0.7, 0.6], land: [0.82, 0.26, 1, 0.34] },
  // Taken from the shore, across the lake to bare marl hills; the wall is out of frame.
  'el-kansera': { view: 180, polar: 80, distance: 1.2, water: [0.1, 0.63, 0.9, 0.78], land: [0.45, 0.53, 0.8, 0.59] },
  // A satellite picture of the whole lake, so the view looks down from high above.
  'al-wahda': { view: 0, polar: 32, distance: 1.4, water: [0.3, 0.5, 0.45, 0.62], land: [0.4, 0.05, 0.9, 0.3] },
  // Taken from a plane, looking down on silty water between red hills and forest.
  'bouhouda': { view: 0, polar: 45, distance: 2.6, water: [0.3, 0.82, 0.5, 0.86], land: [0.55, 0.78, 0.8, 0.95] },
  // Taken on the crest road, looking past the parapet over the lake to olive-planted hills.
  'allal-al-fassi': { view: -20, polar: 77, distance: 0.55, water: [0.0, 0.62, 0.4, 0.69] },
  // Taken at the foot of the wall: a stepped face, oak forest behind, no water in sight.
  'michlifen': { view: 40, polar: 80, distance: 0.6, land: [0.72, 0.02, 1, 0.2], stepped: true },
  // Taken from a hillside above the lake: deep blue water, islands, pale rings of exposed shore.
  'ahmed-el-hansali': { view: 0, polar: 62, distance: 1.3, water: [0.45, 0.5, 0.85, 0.6], land: [0.6, 0.35, 1, 0.45] },
  // A black-and-white photo from the building of the dam, taken from high above it downstream: its view only.
  'imfout': { view: 20, polar: 62, distance: 0.55 },
  // Taken from a sandstone ledge high above the gorge, looking up the lake.
  'hassan-ier': { view: 0, polar: 60, distance: 1.1, water: [0.45, 0.6, 0.65, 0.9], land: [0.75, 0.35, 1, 0.7] },
  // Taken just below the wall: gated concrete painted the power station's pink, muddy water, a rocky slope.
  'daourat': { view: 10, polar: 80, distance: 0.35, water: [0.6, 0.75, 0.85, 0.9], land: [0.75, 0.2, 1, 0.45], wall: [0.85, 0.53, 0.95, 0.68] },
  // Taken from a plane above the river below the dam, looking up the lake.
  'al-massira': { view: 0, polar: 45, distance: 2.2, water: [0.5, 0.4, 0.9, 0.5], land: [0.1, 0.65, 0.5, 0.8] },
  // Taken from the bank below the weir, looking up the river at its gates, with red hills behind.
  'sidi-said-maachou': { view: 15, polar: 82, distance: 0.5, water: [0.5, 0.52, 0.6, 0.62], land: [0.03, 0.42, 0.18, 0.5], wall: [0.34, 0.4, 0.5, 0.43] },
  // Taken across the drawn-down lake at the upstream face, with its crest gates, between red rocky slopes.
  'yacoub-el-mansour': { view: 180, polar: 80, distance: 0.8, water: [0.0, 0.82, 0.12, 0.9], land: [0.3, 0.05, 0.6, 0.25], wall: [0.66, 0.45, 0.75, 0.6] },
  // Taken across the drawn-down lake at the upstream face: a concrete wall of buttress bays, with scrubby red hills behind.
  'abdelmoumen': { view: 180, polar: 82, distance: 1.3, water: [0.05, 0.57, 0.35, 0.63], land: [0.1, 0.1, 0.5, 0.3], wall: [0.33, 0.45, 0.38, 0.5], concrete: true },
  // Taken on the lake shore, not of the wall: still water and red mesas (the snowy High Atlas behind lies beyond the drawn ground).
  'al-mansour-eddahbi': { view: 180, polar: 78, distance: 1.2, water: [0.0, 0.83, 0.3, 0.86], land: [0.55, 0.33, 0.72, 0.37] },
}
/** The average colour of a patch of a photo, as #rrggbb. */
const patchColour = (img: { width: number; height: number; data: Uint8Array }, [x0, y0, x1, y1]: Patch) => {
  const sum = [0, 0, 0]
  let count = 0
  for (let y = Math.round(y0 * img.height); y < Math.round(y1 * img.height); y++) {
    for (let x = Math.round(x0 * img.width); x < Math.round(x1 * img.width); x++) {
      const o = (y * img.width + x) * 4
      for (let c = 0; c < 3; c++) sum[c]! += img.data[o + c]!
      count++
    }
  }
  return '#' + sum.map((v) => Math.round(v / count).toString(16).padStart(2, '0')).join('')
}

const fetchFootprints = async () => {
  const around = located.map((p) => `way(around:7000,${p.location!.lat},${p.location!.lng})[waterway=dam];`).join('\n')
  const query = `[out:json][timeout:240];(\n${around}\n);out tags geom;`
  // The Overpass server is shared and often busy: keep its answer for a day, so reruns do not ask again.
  const cached = join(ROOT, '.cache', 'overpass.json')
  let res
  if (existsSync(cached) && Date.now() - statSync(cached).mtimeMs < 86_400_000) res = JSON.parse(readFileSync(cached, 'utf8'))
  else {
    res = await getJson('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }) })
    mkdirSync(join(ROOT, '.cache'), { recursive: true })
    writeFileSync(cached, JSON.stringify(res))
  }
  const ways: OsmWay[] = res.elements
  const length = (g: OsmWay['geometry']) => g.slice(1).reduce((s, p, i) => s + metres(g[i]!, p), 0)
  const found: Record<string, OsmWay> = {}
  for (const p of located) {
    const here = { lat: p.location!.lat, lon: p.location!.lng }
    const override = FOOTPRINT_OVERRIDES[p.slug]
    if (override) {
      const way = ways.find((w) => w.id === override)
      if (way) found[p.slug] = way
      continue
    }
    const candidates = ways
      .map((w) => {
        const names = Object.entries(w.tags)
          .filter(([k]) => k.startsWith('name') || k === 'alt_name')
          .map(([, v]) => norm(v))
          .join('|')
        return {
          way: w,
          distance: Math.min(...w.geometry.map((g) => metres(here, g))),
          named: names.includes(norm(p.nameLatin)) || (!!p.nameAr && names.includes(norm(p.nameAr))),
          size: length(w.geometry),
        }
      })
      // A wall a few metres long is a weir or a mistake, not the dam.
      .filter((c) => c.size > 150)
      // Taken: a footprint carrying the dam's name within 7 km, or any footprint within 200 m of the location.
      .filter((c) => (c.named && c.distance < 7000) || c.distance < 200)
      .sort((a, b) => Number(b.named) - Number(a.named) || a.distance - b.distance)
    if (candidates[0]) found[p.slug] = candidates[0].way
  }
  return found
}

// ---------- 2. type and height from Wikidata ----------

const WIKIDATA_KIND: Record<string, Kind> = { Q1244922: 'embankment', Q3497167: 'gravity', Q890545: 'arch' }
type Kind = 'embankment' | 'gravity' | 'arch'

const fetchWikidata = async (ids: string[]) => {
  const query = `SELECT ?item ?img ?type ?height WHERE { VALUES ?item { ${ids.map((i) => 'wd:' + i).join(' ')} }
    OPTIONAL { ?item wdt:P18 ?img } OPTIONAL { ?item wdt:P31 ?type } OPTIONAL { ?item wdt:P2048 ?height } }`
  const res = await getJson('https://query.wikidata.org/sparql', {
    method: 'POST',
    body: new URLSearchParams({ query, format: 'json' }),
    headers: { Accept: 'application/sparql-results+json' },
  })
  const out: Record<string, { images: string[]; kind: Kind | null; height: number | null }> = {}
  for (const b of res.results.bindings) {
    const id = b.item.value.split('/').pop()
    const o = (out[id] ??= { images: [], kind: null, height: null })
    if (b.img) {
      const file = decodeURIComponent(b.img.value.split('/').pop())
      if (!o.images.includes(file)) o.images.push(file)
    }
    const kind = b.type && WIKIDATA_KIND[b.type.value.split('/').pop()]
    if (kind) o.kind = kind
    if (b.height) o.height = Number(b.height.value)
  }
  return out
}

// ---------- 3. terrain ----------

const ZOOM = 13
const tiles = new Map<string, Float32Array>()
const tile = async (x: number, y: number) => {
  const key = `${x}/${y}`
  const have = tiles.get(key)
  if (have) return have
  mkdirSync(CACHE, { recursive: true })
  const file = join(CACHE, `${ZOOM}-${x}-${y}.png`)
  if (!existsSync(file)) {
    const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${x}/${y}.png`, { headers: UA })
    if (!res.ok) throw new Error(`terrain tile ${key}: ${res.status}`)
    writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  }
  const png = PNG.sync.read(readFileSync(file))
  const h = new Float32Array(256 * 256)
  for (let i = 0; i < h.length; i++) {
    // Terrarium encoding: metres = R * 256 + G + B / 256 - 32768.
    h[i] = png.data[i * 4]! * 256 + png.data[i * 4 + 1]! + png.data[i * 4 + 2]! / 256 - 32768
  }
  tiles.set(key, h)
  return h
}
const elevation = async (lat: number, lng: number) => {
  const n = 2 ** ZOOM * 256
  const px = ((lng + 180) / 360) * n - 0.5
  const py = ((1 - Math.log(Math.tan(lat * RAD) + 1 / Math.cos(lat * RAD)) / Math.PI) / 2) * n - 0.5
  const at = async (x: number, y: number) => (await tile(Math.floor(x / 256), Math.floor(y / 256)))[(y % 256) * 256 + (x % 256)]!
  const x0 = Math.floor(px)
  const y0 = Math.floor(py)
  const fx = px - x0
  const fy = py - y0
  const a = await at(x0, y0)
  const b = await at(x0 + 1, y0)
  const c = await at(x0, y0 + 1)
  const d = await at(x0 + 1, y0 + 1)
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy
}

// ---------- 3b. colours from Sentinel-2 cloudless 2016 (EOX, CC BY 4.0) ----------

const IMAGERY_ZOOM = 14 // about 8 m a pixel in Morocco; the satellite sees 10 m
const IMAGERY_SIZE = 1024
const imageryTiles = new Map<string, { data: Uint8Array; width: number }>()
const imageryTile = async (x: number, y: number) => {
  const key = `${x}/${y}`
  const have = imageryTiles.get(key)
  if (have) return have
  const dir = join(ROOT, '.cache', 'imagery')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${IMAGERY_ZOOM}-${x}-${y}.jpg`)
  if (!existsSync(file)) {
    const res = await fetch(`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${IMAGERY_ZOOM}/${y}/${x}.jpg`, { headers: UA })
    if (!res.ok) throw new Error(`imagery tile ${key}: ${res.status}`)
    writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    await sleep(150)
  }
  const img = jpeg.decode(readFileSync(file), { useTArray: true })
  const tile = { data: img.data, width: img.width }
  imageryTiles.set(key, tile)
  return tile
}
/** The square of ground around a dam, as seen from space: a JPEG, north up, matching the terrain grid. */
const imagery = async (toLatLng: (x: number, z: number) => { lat: number; lng: number }, size: number) => {
  const n = 2 ** IMAGERY_ZOOM * 256
  const out = new Uint8Array(IMAGERY_SIZE * IMAGERY_SIZE * 4)
  const rgb = [0, 0, 0]
  for (let py = 0; py < IMAGERY_SIZE; py++) {
    for (let px = 0; px < IMAGERY_SIZE; px++) {
      const { lat, lng } = toLatLng(-size / 2 + (px / (IMAGERY_SIZE - 1)) * size, -size / 2 + (py / (IMAGERY_SIZE - 1)) * size)
      const gx = ((lng + 180) / 360) * n - 0.5
      const gy = ((1 - Math.log(Math.tan(lat * RAD) + 1 / Math.cos(lat * RAD)) / Math.PI) / 2) * n - 0.5
      const x0 = Math.floor(gx)
      const y0 = Math.floor(gy)
      const fx = gx - x0
      const fy = gy - y0
      const o = (py * IMAGERY_SIZE + px) * 4
      rgb.fill(0)
      for (const [dx, dy, w] of [
        [0, 0, (1 - fx) * (1 - fy)],
        [1, 0, fx * (1 - fy)],
        [0, 1, (1 - fx) * fy],
        [1, 1, fx * fy],
      ] as const) {
        const X = x0 + dx
        const Y = y0 + dy
        const t = await imageryTile(Math.floor(X / 256), Math.floor(Y / 256))
        const i = ((Y % 256) * t.width + (X % 256)) * 4
        rgb[0]! += t.data[i]! * w
        rgb[1]! += t.data[i + 1]! * w
        rgb[2]! += t.data[i + 2]! * w
      }
      out[o] = Math.round(rgb[0]!)
      out[o + 1] = Math.round(rgb[1]!)
      out[o + 2] = Math.round(rgb[2]!)
      out[o + 3] = 255
    }
  }
  return Buffer.from(jpeg.encode({ data: out, width: IMAGERY_SIZE, height: IMAGERY_SIZE }, 82).data)
}

const N = 192 // grid points per side

type Site = {
  osm: { id: number; url: string; name: string | null }
  kind: Kind
  kindFrom: 'wikidata' | 'osm' | 'photo' | 'footprint'
  widthM: number | null
  heightM: number | null
  heightFrom: 'wikidata' | 'osm' | null
  closed: boolean
  /** Footprint in metres around the grid centre: x east, z south. */
  footprint: [number, number][]
  /** Unit vector pointing upstream, x east, z south. */
  upstream: [number, number]
  size: number
  n: number
  min: number
  crest: number
  full: number
  /** Water level for a fill fraction: pairs of [level in metres, fraction of the full volume]. */
  curve: [number, number][]
  /** True when the elevation data shows the lake's surface (it was full of water when measured), so the bed under it is drawn, not measured. */
  bedDrawn: boolean
  /** Markings laid on the wall that photos show, with the photo that shows them. */
  marking?: { source: string }
  /** Where the dam's photo was taken from, in degrees round from straight downstream and down from overhead. */
  view?: number
  polar?: number
  /** The lake's and the hills' colours, sampled from the photo (#rrggbb). */
  water?: string
  land?: string
  /** How far back the photo was taken, as a multiple of the usual camera distance. */
  distance?: number
  stepped?: boolean
  wall?: string
}

const buildSite = async (way: OsmWay, info: { kind: Kind | null; height: number | null } | undefined, seenConcrete = false) => {
  const g = way.geometry
  const closed = g.length > 3 && metres(g[0]!, g.at(-1)!) < 1
  const lat0 = g.reduce((s, p) => s + p.lat, 0) / g.length
  const lng0 = g.reduce((s, p) => s + p.lon, 0) / g.length
  const toLocal = (p: { lat: number; lon: number }): [number, number] => [
    (p.lon - lng0) * RAD * Math.cos(lat0 * RAD) * R,
    -(p.lat - lat0) * RAD * R,
  ]
  const foot = g.map(toLocal)

  // Axis of the wall: the main direction of its outline.
  const pts: [number, number][] = []
  for (let i = 1; i < foot.length; i++) {
    const [ax, az] = foot[i - 1]!
    const [bx, bz] = foot[i]!
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5))
    for (let k = 0; k < steps; k++) pts.push([ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps])
  }
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const mz = pts.reduce((s, p) => s + p[1], 0) / pts.length
  let sxx = 0
  let sxz = 0
  let szz = 0
  for (const [x, z] of pts) {
    sxx += (x - mx) ** 2
    sxz += (x - mx) * (z - mz)
    szz += (z - mz) ** 2
  }
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz)
  const axis: [number, number] = [Math.cos(angle), Math.sin(angle)]
  let normal: [number, number] = [-axis[1], axis[0]]
  const along = pts.map(([x, z]) => (x - mx) * axis[0] + (z - mz) * axis[1])
  const lengthM = Math.max(...along) - Math.min(...along)

  // Width: for a closed outline, twice the area over the perimeter is close to the width of a long shape.
  let widthM: number | null = null
  if (closed) {
    let area = 0
    let perimeter = 0
    for (let i = 1; i < foot.length; i++) {
      area += foot[i - 1]![0] * foot[i]![1] - foot[i]![0] * foot[i - 1]![1]
      perimeter += Math.hypot(foot[i]![0] - foot[i - 1]![0], foot[i]![1] - foot[i - 1]![1])
    }
    // The shoelace sum is twice the area; a long L x W shape has area / (perimeter / 2) close to W.
    widthM = Math.round(Math.abs(area) / 2 / (perimeter / 2))
  }

  const size = Math.min(7000, Math.max(2600, lengthM * 6))
  const cell = size / (N - 1)
  const toLatLng = (x: number, z: number) => ({
    lat: lat0 - z / (RAD * R),
    lng: lng0 + x / (RAD * R * Math.cos(lat0 * RAD)),
  })
  const h = new Float32Array(N * N)
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const { lat, lng } = toLatLng(-size / 2 + i * cell, -size / 2 + j * cell)
      h[j * N + i] = await elevation(lat, lng)
    }
  }
  const xOf = (i: number) => -size / 2 + i * cell
  const idx = (x: number, z: number) => {
    const i = Math.round((x + size / 2) / cell)
    const j = Math.round((z + size / 2) / cell)
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i
  }

  // The footprint as grid cells, wide enough that even a thin concrete wall closes the valley.
  const footCells = new Uint8Array(N * N)
  const segDist = (px: number, pz: number) => {
    let best = Infinity
    for (let k = 1; k < foot.length; k++) {
      const [ax, az] = foot[k - 1]!
      const [bx, bz] = foot[k]!
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)))
      best = Math.min(best, Math.hypot(px - ax - t * (bx - ax), pz - az - t * (bz - az)))
    }
    return best
  }
  const inside = (px: number, pz: number) => {
    let c = false
    for (let k = 0, l = foot.length - 1; k < foot.length; l = k++) {
      const [xi, zi] = foot[k]!
      const [xj, zj] = foot[l]!
      if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) c = !c
    }
    return c
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = xOf(i)
      const z = xOf(j)
      if ((closed && inside(x, z)) || segDist(x, z) < cell * 0.8) footCells[j * N + i] = 1
    }
  }

  // Which side is upstream: the lake (or the valley above the wall) stands higher than the river below it.
  const lowest = (side: 1 | -1) => {
    let best = Infinity
    let at = -1
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const dx = xOf(i) - mx
        const dz = xOf(j) - mz
        const d = Math.hypot(dx, dz)
        const s = (dx * normal[0] + dz * normal[1]) * side
        if (d < 600 && s > 120 && !footCells[j * N + i] && h[j * N + i]! < best) {
          best = h[j * N + i]!
          at = j * N + i
        }
      }
    }
    return { at, value: best }
  }
  let up = lowest(1)
  let down = lowest(-1)
  if (up.value < down.value) {
    normal = [-normal[0], -normal[1]]
    ;[up, down] = [down, up]
  }
  const toe = down.value

  const surface = up.value

  // Crest: an outline runs from one side of the valley to the other, and where it meets the hillsides the
  // ground stands at about the height of the crest. A recorded height counts from the foundation, below the
  // river bed, so it can only lower that estimate, never raise it.
  const osmHeight = Number(way.tags['height'])
  const heightM = info?.height ?? (Number.isFinite(osmHeight) && osmHeight > 0 ? osmHeight : null)
  const heightFrom: Site['heightFrom'] = info?.height ? 'wikidata' : heightM ? 'osm' : null
  const ends = [pts[along.indexOf(Math.min(...along))]!, pts[along.indexOf(Math.max(...along))]!]
  const abutments: number[] = []
  for (const [x, z] of ends) {
    const ll = toLatLng(x, z)
    abutments.push(await elevation(ll.lat, ll.lng))
  }
  let crest = (abutments[0]! + abutments[1]!) / 2
  if (heightM) crest = Math.min(crest, toe + heightM)
  crest = Math.max(crest, surface + 3, toe + 10)

  // Full level: just under the crest, but never so high that water would run round the ends of the wall.
  const barrier = new Uint8Array(footCells)
  const flood = (level: number) => {
    const wet = new Uint8Array(N * N)
    if (h[up.at]! >= level) return wet
    const queue = [up.at]
    wet[up.at] = 1
    while (queue.length) {
      const k = queue.pop()!
      const i = k % N
      const j = (k - i) / N
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const ni = i + di
        const nj = j + dj
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue
        const nk = nj * N + ni
        if (wet[nk] || barrier[nk] || h[nk]! >= level) continue
        wet[nk] = 1
        queue.push(nk)
      }
    }
    return wet
  }
  const leaks = (wet: Uint8Array) => {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (!wet[j * N + i]) continue
        const dx = xOf(i) - mx
        const dz = xOf(j) - mz
        if (dx * normal[0] + dz * normal[1] < -60 && Math.hypot(dx, dz) < 450) return true
      }
    }
    return false
  }
  // Never below a lake surface the elevation survey saw (February 2000): a reservoir that was nearly full
  // then would otherwise start above its own full level, and fill nothing.
  const estimated = crest - Math.max(2, 0.05 * (crest - toe))
  // The survey saw the lake's surface above that: it stood nearly full when flown, and its surface is the
  // radar's noisy view of water, not ground.
  const surveyedFull = surface >= estimated
  let full = surveyedFull ? Math.min(surface + 1, crest - 0.5) : estimated
  if (leaks(flood(full))) {
    let lo = h[up.at]!
    let hi = full
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2
      if (leaks(flood(mid))) hi = mid
      else lo = mid
    }
    full = lo
  }

  // Did the elevation survey see a lake? Radar sees open water as a wide, nearly flat floor at the bottom
  // of the basin. The bed under it is not in the data: draw a plausible one, deepening away from the shore.
  const flat = new Uint8Array(N * N)
  let bedDrawn = false
  {
    const wet = flood(full)
    let low = Infinity
    for (let k = 0; k < N * N; k++) if (wet[k]) low = Math.min(low, h[k]!)
    let count = 0
    for (let k = 0; k < N * N; k++) {
      if (wet[k] && h[k]! <= low + 2.5) {
        flat[k] = 1
        count++
      }
    }
    // A reservoir that stood nearly full when the survey was flown: radar over water varies by several metres,
    // so its surface spreads up to 6 m above the lowest point, past the full level. Take all of it, on the lake
    // side of the wall only.
    if (surveyedFull) {
      const queue: number[] = []
      for (let k = 0; k < N * N; k++) if (flat[k]) queue.push(k)
      while (queue.length) {
        const k = queue.pop()!
        const i = k % N
        const j = (k - i) / N
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const ni = i + di
          const nj = j + dj
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue
          const nk = nj * N + ni
          if (flat[nk] || barrier[nk] || h[nk]! > low + 6) continue
          if ((xOf(ni) - mx) * normal[0] + (xOf(nj) - mz) * normal[1] <= 0) continue
          flat[nk] = 1
          count++
          queue.push(nk)
        }
      }
    }
    // A wide flat, or any of a size for a lake that stood nearly full when surveyed.
    const area = count * cell * cell
    bedDrawn = area > 150_000 || (surveyedFull && area > 20_000)
    if (bedDrawn) {
      const dist = new Float32Array(N * N).fill(Infinity)
      const queue: number[] = []
      for (let k = 0; k < N * N; k++) {
        if (!flat[k]) {
          dist[k] = 0
          queue.push(k)
        }
      }
      for (let q = 0; q < queue.length; q++) {
        const k = queue[q]!
        const i = k % N
        const j = (k - i) / N
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const ni = i + di
          const nj = j + dj
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue
          const nk = nj * N + ni
          if (dist[nk]! > dist[k]! + cell) {
            dist[nk] = dist[k]! + cell
            queue.push(nk)
          }
        }
      }
      const depth = Math.max(6, (low - toe) * 0.9)
      for (let k = 0; k < N * N; k++) if (flat[k]) h[k] = low - depth * (1 - Math.exp(-dist[k]! / 220))
      // The lake now fills from the deepest point of that bed, not from where the old flat began.
      let deepest = up.at
      for (let k = 0; k < N * N; k++) if (flat[k] && h[k]! < h[deepest]!) deepest = k
      up = { at: deepest, value: h[deepest]! }
    } else flat.fill(0)
  }

  // Volume for each level, so the site can turn a fill rate into a water level.
  const fullWet = flood(full)
  const volume = (level: number) => {
    const wet = flood(level)
    let v = 0
    for (let k = 0; k < N * N; k++) if (wet[k]) v += level - h[k]!
    return v
  }
  let bottom = Infinity
  for (let k = 0; k < N * N; k++) if (fullWet[k]) bottom = Math.min(bottom, h[k]!)
  const vFull = volume(full) || 1
  const curve: [number, number][] = []
  for (let s = 0; s <= 40; s++) {
    const level = bottom + ((full - bottom) * s) / 40
    curve.push([Math.round(level * 10) / 10, Math.round((volume(level) / vFull) * 10000) / 10000])
  }

  // Kind of dam: as recorded, or, failing that, judged from how wide the footprint is.
  const tagged = (way.tags['dam:type'] ?? way.tags['dam'] ?? '').toLowerCase()
  const osmKind: Kind | null = /arch/.test(tagged) ? 'arch' : /gravity/.test(tagged) ? 'gravity' : /embank|earth|rock/.test(tagged) ? 'embankment' : null
  const kind: Kind = info?.kind ?? osmKind ?? (seenConcrete ? 'gravity' : (widthM ?? 0) >= 45 ? 'embankment' : 'gravity')
  const kindFrom: Site['kindFrom'] = info?.kind ? 'wikidata' : osmKind ? 'osm' : seenConcrete ? 'photo' : 'footprint'

  let min = Infinity
  for (const v of h) min = Math.min(min, v)
  // Ground height in tenths of a metre above the lowest point, in red (high byte) and green (low byte);
  // blue carries flags: 1 under water when full, 2 the dam's footprint, 4 lake bed that is drawn, not measured.
  const png = new PNG({ width: N, height: N })
  for (let k = 0; k < N * N; k++) {
    const v = Math.max(0, Math.min(65535, Math.round((h[k]! - min) * 10)))
    png.data[k * 4] = v >> 8
    png.data[k * 4 + 1] = v & 255
    png.data[k * 4 + 2] = (fullWet[k] ? 1 : 0) | (footCells[k] ? 2 : 0) | (bedDrawn && flat[k] ? 4 : 0)
    png.data[k * 4 + 3] = 255
  }
  const terrain = PNG.sync.write(png, { colorType: 2 })

  const r1 = (v: number) => Math.round(v * 10) / 10
  const site: Site = {
    osm: { id: way.id, url: `https://www.openstreetmap.org/way/${way.id}`, name: way.tags['name'] ?? null },
    kind,
    kindFrom,
    widthM,
    heightM,
    heightFrom,
    closed,
    footprint: foot.map(([x, z]) => [r1(x), r1(z)]),
    upstream: [Math.round(normal[0] * 1000) / 1000, Math.round(normal[1] * 1000) / 1000],
    size: Math.round(size),
    n: N,
    min: r1(min),
    crest: r1(crest),
    full: r1(full),
    curve,
    bedDrawn,
  }
  return { site, terrain, picture: await imagery(toLatLng, size) }
}

// ---------- 4. photos from Wikimedia Commons ----------

type Photo = { file: string; page: string; author: string; license: string; licenseUrl: string | null; width: number; height: number }
const FREE = /^(cc0|cc[ -]by(-sa)?|public domain|pd)/i
const stripHtml = (s = '') =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

/** Commons author fields are free text; keep the name and drop the boilerplate around it. */
const cleanAuthor = (s: string) => {
  const taken = /^This Photo was taken by (.+?)\.\s+(Feel|Please)/i.exec(s)
  if (taken) return taken[1]!.trim()
  const assumed = /^No machine-readable author provided\.\s*(\S+) assumed/i.exec(s)
  if (assumed) return `${assumed[1]} (assumed)`
  if (/^(unknown author)+$/i.test(s) || !s) return ''
  return s
}

const photoNear = async (p: Place, lat: number, lng: number) => {
  const res = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gsnamespace=6&gsradius=3000&gslimit=50&format=json&gscoord=${lat}|${lng}`,
  )
  await sleep(2500)
  const titles: string[] = (res.query?.geosearch ?? []).map((g: { title: string }) => g.title)
  // Only a photo whose own title names this dam: a picture nearby could show anything.
  return titles.find((t) => norm(t).includes(norm(p.nameLatin)) && /\.(jpe?g)$/i.test(t))?.replace(/^File:/, '') ?? null
}

const savePhoto = async (slug: string, file: string): Promise<Photo | null> => {
  const res = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=1280&format=json&titles=${encodeURIComponent('File:' + file)}`,
  )
  await sleep(1500)
  const page = Object.values(res.query.pages)[0] as { imageinfo?: { thumburl: string; descriptionurl: string; extmetadata: Record<string, { value: string }> }[] }
  const info = page.imageinfo?.[0]
  if (!info) return null
  const meta = info.extmetadata
  const license = stripHtml(meta['LicenseShortName']?.value)
  if (!FREE.test(license)) return null
  const img = await fetch(info.thumburl, { headers: UA })
  if (!img.ok) return null
  const bytes = Buffer.from(await img.arrayBuffer())
  mkdirSync(join(ROOT, 'public', 'photos'), { recursive: true })
  writeFileSync(join(ROOT, 'public', 'photos', `${slug}.jpg`), bytes)
  // Size of the saved thumbnail, read from the JPEG header, so the page can reserve its space.
  let width = 0
  let height = 0
  for (let i = 2; i < bytes.length; ) {
    const marker = bytes[i + 1]!
    const len = bytes.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xc3) {
      height = bytes.readUInt16BE(i + 5)
      width = bytes.readUInt16BE(i + 7)
      break
    }
    i += 2 + len
  }
  await sleep(1500)
  return {
    file,
    page: info.descriptionurl,
    author: cleanAuthor(stripHtml(meta['Artist']?.value)),
    license,
    licenseUrl: meta['LicenseUrl']?.value ?? null,
    width,
    height,
  }
}

// ---------- run ----------

const footprints = await fetchFootprints()
console.log(`footprints: ${Object.keys(footprints).length} of ${located.length} located dams`)

const wikidataOf: Record<string, string> = {}
for (const p of located) {
  if (p.location!.source === 'Wikidata') wikidataOf[p.slug] = p.location!.url.split('/').pop()!
  else if (footprints[p.slug]?.tags['wikidata']) wikidataOf[p.slug] = footprints[p.slug]!.tags['wikidata']!
}
const wikidata = await fetchWikidata([...new Set(Object.values(wikidataOf))])

// The photos the matches were made against: those already saved (photos are fetched after the sites).
const matchedPhotos: Record<string, Photo> = existsSync(join(PLACES, 'photos.json')) ? JSON.parse(readFileSync(join(PLACES, 'photos.json'), 'utf8')) : {}
const sites: Record<string, Site> = {}
mkdirSync(join(PLACES, 'terrain'), { recursive: true })
for (const p of located) {
  const way = footprints[p.slug]
  if (!way) continue
  const id = wikidataOf[p.slug]
  const match = PHOTO_MATCH[p.slug]
  const photo = matchedPhotos[p.slug]
  const { site, terrain, picture } = await buildSite(way, id ? wikidata[id] : undefined, !!(match?.concrete && photo))
  if (match && photo) {
    site.view = match.view
    site.polar = match.polar
    const img = jpeg.decode(readFileSync(join(ROOT, 'public', 'photos', `${p.slug}.jpg`)), { useTArray: true })
    if (match.water) site.water = patchColour(img, match.water)
    if (match.land) site.land = patchColour(img, match.land)
    if (match.wall) site.wall = patchColour(img, match.wall)
    if (match.distance) site.distance = match.distance
    if (match.emblem) site.marking = { source: photo.page }
    if (match.stepped) site.stepped = true
  }
  sites[p.slug] = site
  writeFileSync(join(PLACES, 'terrain', `${p.slug}.png`), terrain)
  mkdirSync(join(PLACES, 'imagery'), { recursive: true })
  writeFileSync(join(PLACES, 'imagery', `${p.slug}.jpg`), picture)
  const s = sites[p.slug]!
  console.log(p.slug.padEnd(24), s.kind.padEnd(10), s.kindFrom.padEnd(9), `w${s.widthM ?? '-'}`, `h${s.heightM ?? '-'}`, `crest ${s.crest} full ${s.full} min ${s.min}`, s.bedDrawn ? 'bed drawn' : '')
}
writeFileSync(join(PLACES, 'sites.json'), JSON.stringify(sites) + '\n')

const photos: Record<string, Photo> = process.argv.includes('--no-photos') ? JSON.parse(readFileSync(join(PLACES, 'photos.json'), 'utf8')) : {}
for (const p of process.argv.includes('--no-photos') ? [] : located) {
  const id = wikidataOf[p.slug]
  let file = (id && wikidata[id]?.images.find((f) => /\.jpe?g$/i.test(f))) || null
  if (!file) file = await photoNear(p, p.location!.lat, p.location!.lng)
  if (!file) continue
  const photo = await savePhoto(p.slug, file)
  if (photo) {
    photos[p.slug] = photo
    console.log('photo', p.slug, photo.license, photo.author.slice(0, 40))
  }
}
writeFileSync(join(PLACES, 'photos.json'), JSON.stringify(photos, null, 1) + '\n')
console.log(`sites: ${Object.keys(sites).length}, photos: ${Object.keys(photos).length}`)

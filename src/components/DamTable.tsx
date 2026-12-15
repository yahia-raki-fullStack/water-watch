import { useMemo, useState } from 'react'

export type Row = {
  slug: string
  name: string
  /** The other script's name, so a search in Arabic or Latin letters finds the dam in any language. */
  alt: string
  basinId: string
  basin: string
  rate: number
  stock: number
  capacity: number | null
  lastYear: number | null
}

type SortKey = 'name' | 'basin' | 'rate' | 'stock' | 'capacity' | 'change'

type Props = {
  rows: Row[]
  basins: { id: string; name: string }[]
  locale: string
  base: string
  text: {
    search: string
    allBasins: string
    noMatch: string
    shownOf: string
    dam: string
    basin: string
    rate: string
    stock: string
    capacity: string
    change: string
    unit: string
    caption: string
  }
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ًͯ-ْ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()

const change = (r: Row) => (r.lastYear === null ? null : r.rate - r.lastYear)

export function DamTable({ rows, basins, locale, base, text }: Props) {
  const [query, setQuery] = useState('')
  const [basin, setBasin] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'rate', desc: true })

  const nf = useMemo(() => {
    const pct = new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 2 })
    const one = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    const signed = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: 'exceptZero' })
    return { pct: (v: number) => pct.format(v / 100), num: (v: number) => one.format(v), signed: (v: number) => signed.format(v) }
  }, [locale])

  const shown = useMemo(() => {
    const q = fold(query.trim())
    const value = (r: Row): string | number | null =>
      sort.key === 'name' ? r.name : sort.key === 'basin' ? r.basin : sort.key === 'change' ? change(r) : r[sort.key]
    return rows
      .filter((r) => (!basin || r.basinId === basin) && (!q || fold(r.name).includes(q) || fold(r.alt).includes(q)))
      .sort((a, b) => {
        const va = value(a)
        const vb = value(b)
        // Missing figures always sink to the bottom, whichever way the column is sorted.
        if (va === null) return 1
        if (vb === null) return -1
        const c = typeof va === 'string' ? va.localeCompare(String(vb), locale) : va - Number(vb)
        return sort.desc ? -c : c
      })
  }, [rows, query, basin, sort, locale])

  const header = (key: SortKey, label: string, num = false) => {
    const active = sort.key === key
    return (
      <th className={num ? 'num' : undefined} aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'} scope="col">
        <button
          type="button"
          onClick={() => setSort({ key, desc: active ? !sort.desc : num })}
          className={active ? 'sort on' : 'sort'}
        >
          {label}
          <span aria-hidden="true">{active ? (sort.desc ? ' ▾' : ' ▴') : ''}</span>
        </button>
      </th>
    )
  }

  return (
    <div className="dam-table">
      <div className="controls">
        <label>
          <span>{text.search}</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </label>
        <label>
          <span>{text.basin}</span>
          <select value={basin} onChange={(e) => setBasin(e.target.value)}>
            <option value="">{text.allBasins}</option>
            {basins.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <p className="count" aria-live="polite">
          {text.shownOf.replace('{shown}', String(shown.length)).replace('{total}', String(rows.length))}
        </p>
      </div>
      <div className="scroll">
        <table>
          <caption className="visually-hidden">{text.caption}</caption>
          <thead>
            <tr>
              {header('name', text.dam)}
              {header('basin', text.basin)}
              {header('rate', text.rate, true)}
              {header('stock', `${text.stock} (${text.unit})`, true)}
              {header('capacity', `${text.capacity} (${text.unit})`, true)}
              {header('change', text.change, true)}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const c = change(r)
              return (
                <tr key={r.slug}>
                  <th scope="row">
                    <a href={`${base}dams/${r.slug}/`}>{r.name}</a>
                  </th>
                  <td>{r.basin}</td>
                  <td className="num">
                    <span className="gauge" aria-hidden="true">
                      <span style={{ inlineSize: `${Math.min(r.rate, 100)}%` }} />
                    </span>
                    <span className="val">{nf.pct(r.rate)}</span>
                  </td>
                  <td className="num">{nf.num(r.stock)}</td>
                  <td className="num">{r.capacity === null ? '' : nf.num(r.capacity)}</td>
                  <td className={`num ${c === null ? '' : c >= 0 ? 'up' : 'down'}`}>{c === null ? '' : nf.signed(c)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="empty">{text.noMatch}</p>}
      </div>
    </div>
  )
}

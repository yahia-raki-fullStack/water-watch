import type { Lang } from './i18n.ts'

const base = import.meta.env.BASE_URL.replace(/\/$/, '')

/** A page of the site in one language; path has no leading slash and ends with one, or is empty. */
export const href = (lang: Lang, path = '') => `${base}/${lang}/${path}`
export const asset = (path: string) => `${base}/${path}`

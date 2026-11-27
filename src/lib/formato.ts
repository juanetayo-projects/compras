import { aFecha, hoyBogota } from './fechas'

/** Columnas `date` ('2026-01-15') → '15/01/2026' sin corrimiento de zona horaria */
export function fechaCorta(v: string | null | undefined) {
  if (!v) return '—'
  const [a, m, d] = v.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export const moneda = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(v)

export const monedaCorta = (v: number) => {
  const abs = Math.abs(v)
  if (abs >= 1e9) return `$${(v / 1e9).toFixed(1)} mil M`
  if (abs >= 1e6) return `$${(v / 1e6).toFixed(1)} M`
  if (abs >= 1e3) return `$${(v / 1e3).toFixed(0)} mil`
  return `$${v.toFixed(0)}`
}

export const numero = (v: number | null | undefined, dec = 0) =>
  v === null || v === undefined ? '—' : new Intl.NumberFormat('es-CO', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v)

export const puntajeTxt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : Number(v).toFixed(2).replace('.', ','))

/** Diferencia en días entre dos fechas yyyy-mm-dd (b − a) */
export function diasEntre(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b) return null
  return Math.round((aFecha(b.slice(0, 10)).getTime() - aFecha(a.slice(0, 10)).getTime()) / 86400000)
}

/** Días transcurridos desde una fecha hasta hoy (Bogotá) */
export const diasDesde = (a: string | null | undefined) => diasEntre(a, hoyBogota())

export const textoDias = (d: number | null | undefined) => (d === null || d === undefined ? '—' : `${d} ${Math.abs(d) === 1 ? 'día' : 'días'}`)

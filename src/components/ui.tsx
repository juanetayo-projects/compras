import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GripHorizontal, X, Filter, RotateCcw, ChevronDown, type LucideIcon } from 'lucide-react'
import { useArrastre } from '../hooks/useArrastre'

// Componentes reutilizables (skill cac-fullstack-app: branding, ui-patrones, diseño-experiencia)

export const CLASE_CAMPO =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:bg-slate-50 disabled:text-slate-500'

// --- Encabezado de página con contador circular ---
export function PageHeader({ titulo, subtitulo, acciones, contador }: { titulo: string; subtitulo?: string; acciones?: ReactNode; contador?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-semibold text-brand">{titulo}</h1>
        {subtitulo && <p className="mt-0.5 text-sm text-slate-500">{subtitulo}</p>}
      </div>
      {(contador || acciones) && <div className="flex flex-wrap items-center gap-3">{contador}{acciones}</div>}
    </div>
  )
}

export function ContadorCircular({ valor, etiqueta, de }: { valor: ReactNode; etiqueta: string; de?: number }) {
  return (
    <div title={de !== undefined ? `${valor} de ${de} ${etiqueta}` : `${valor} ${etiqueta}`}
      className="grid h-[84px] w-[84px] shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand to-brand-light p-[3px] shadow-neu transition hover:from-brand-light hover:to-[#2563A8]">
      <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-white text-center transition-colors hover:bg-brand-50">
        <span className="text-xl font-bold leading-none text-brand tabular-nums">{valor}</span>
        <span className="mt-1 text-[10px] font-medium uppercase leading-tight tracking-wide text-slate-500">{etiqueta}</span>
        {de !== undefined && <span className="text-[10px] leading-tight text-slate-400">de {de}</span>}
      </div>
    </div>
  )
}

// --- Tarjetas ---
export function Card({ children, className = '', hover = true }: { children: ReactNode; className?: string; hover?: boolean }) {
  return <div className={`rounded-2xl bg-white shadow-neu ${hover ? 'transition-colors hover:bg-brand-50/50' : ''} ${className}`}>{children}</div>
}

export type Tono = 'blue' | 'green' | 'red' | 'amber' | 'purple' | 'teal' | 'slate'
const GRAD: Record<Tono, string> = {
  blue: 'from-brand to-brand-light hover:from-brand-light hover:to-[#2563A8]',
  green: 'from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700',
  red: 'from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700',
  amber: 'from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600',
  purple: 'from-violet-500 to-violet-600 hover:from-violet-600 hover:to-violet-700',
  teal: 'from-teal-500 to-cyan-600 hover:from-teal-600 hover:to-cyan-700',
  slate: 'from-slate-500 to-slate-600 hover:from-slate-600 hover:to-slate-700',
}

export function MetricCard({ titulo, valor, sub, tono = 'blue', icono: Icono, onClick }: {
  titulo: string; valor: ReactNode; sub?: ReactNode; tono?: Tono; icono?: LucideIcon; onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`mc-subir relative w-full overflow-hidden rounded-2xl bg-gradient-to-br ${GRAD[tono]} p-5 text-left text-white shadow-neu transition`}>
      <div className="pointer-events-none absolute -bottom-8 -right-6 h-28 w-28 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-2 right-6 h-16 w-16 rounded-full bg-white/10" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white/90">{titulo}</p>
          <p className="mt-1 text-3xl font-bold leading-tight tabular-nums">{valor}</p>
          {sub && <p className="mt-0.5 text-xs text-white/80">{sub}</p>}
        </div>
        {Icono && <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/20"><Icono size={20} /></div>}
      </div>
    </Tag>
  )
}

/** Tarjeta KPI: valor + variación + frase de contexto (diseño-experiencia §4) */
export function TarjetaKpi({ icono: Icono, titulo, valor, variacion, subirEsMalo = false, contexto, accion }: {
  icono: LucideIcon; titulo: string; valor: ReactNode; variacion?: number | null; subirEsMalo?: boolean; contexto?: ReactNode; accion?: ReactNode
}) {
  const sube = (variacion ?? 0) >= 0
  const bueno = subirEsMalo ? !sube : sube
  return (
    <Card className="mc-subir p-5">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><span className="text-brand-light"><Icono size={17} /></span>{titulo}</h3>
        {accion}
      </header>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-bold tabular-nums text-slate-900">{valor}</span>
        {variacion !== null && variacion !== undefined && Number.isFinite(variacion) && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${bueno ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
            {sube ? '↑' : '↓'} {Math.abs(variacion).toFixed(1)}%
          </span>
        )}
      </div>
      {contexto && <p className="mt-1 text-xs text-slate-500">{contexto}</p>}
    </Card>
  )
}

export function Segmentado<T extends string | number>({ opciones, valor, onChange }: { opciones: { v: T; l: string }[]; valor: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-xl bg-brand-50 p-1">
      {opciones.map((o) => (
        <button key={String(o.v)} onClick={() => onChange(o.v)}
          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${valor === o.v ? 'bg-white text-brand shadow-neu-xs' : 'text-slate-500 hover:text-brand'}`}>{o.l}</button>
      ))}
    </div>
  )
}

export function BarraApilada({ partes }: { partes: { label: string; valor: number; color: string }[] }) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-slate-100">
        {partes.map((p) => <div key={p.label} title={`${p.label}: ${p.valor}`} style={{ width: `${(p.valor / total) * 100}%`, background: p.color }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {partes.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.label} <b className="tabular-nums text-slate-900">{p.valor}</b>
            <span className="text-slate-400">({Math.round((p.valor / total) * 100)}%)</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// --- Contenido + barra lateral derecha con indicadores y filtros ---
export function ConLateral({ lateral, children }: { lateral: ReactNode; children: ReactNode }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="order-2 min-w-0 xl:order-1">{children}</div>
      <aside className="order-1 min-w-0 space-y-4 xl:sticky xl:top-0 xl:order-2 xl:max-h-[calc(100vh-110px)] xl:overflow-y-auto xl:overscroll-contain xl:p-1">{lateral}</aside>
    </div>
  )
}

const TONO_IND: Record<Tono, string> = {
  blue: 'bg-blue-100 text-blue-700', green: 'bg-emerald-100 text-emerald-700', red: 'bg-rose-100 text-rose-700',
  amber: 'bg-amber-100 text-amber-700', purple: 'bg-violet-100 text-violet-700', teal: 'bg-teal-100 text-teal-700', slate: 'bg-slate-100 text-slate-600',
}
export interface IndicadorItem { label: string; value: ReactNode; hint?: ReactNode; tono?: Tono; icono: LucideIcon; onClick?: () => void; activo?: boolean }

/** Lista de indicadores: cada fila es también un filtro (clic activa / desactiva) */
export function PanelIndicadores({ titulo, accion, items }: { titulo: string; accion?: ReactNode; items: IndicadorItem[] }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-neu-sm">
      <header className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{titulo}</h2>
        {accion}
      </header>
      <ul className="-mx-1.5 space-y-0.5">
        {items.map((i) => {
          const contenido = (
            <>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${TONO_IND[i.tono ?? 'blue']}`}><i.icono size={16} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-slate-700">{i.label}</span>
                {i.hint && <span className="block text-xs text-slate-500">{i.hint}</span>}
              </span>
              <span className="shrink-0 text-lg font-bold tabular-nums text-slate-900">{i.value}</span>
            </>
          )
          const cls = `flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition-colors hover:bg-brand-50 ${i.activo ? 'bg-brand-50 ring-1 ring-brand-light/40' : ''}`
          return (
            <li key={i.label}>
              {i.onClick ? <button onClick={i.onClick} aria-pressed={i.activo} className={cls}>{contenido}</button> : <div className={cls}>{contenido}</div>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// --- Barra de filtros ---
export function FilterBar({ children, onLimpiar, vertical = false, rejilla }: { children: ReactNode; onLimpiar?: () => void; vertical?: boolean; rejilla?: string }) {
  return (
    <div className={vertical ? 'rounded-2xl bg-white p-4 shadow-neu-sm' : 'mb-4 rounded-2xl bg-white p-4 shadow-neu'}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-brand"><Filter size={15} /> Filtros</div>
        {onLimpiar && (
          <button onClick={onLimpiar} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-brand-50 hover:text-brand">
            <RotateCcw size={13} /> Limpiar
          </button>
        )}
      </div>
      <div className={rejilla ?? (vertical ? 'filtros-columna' : 'filtros-linea')}>{children}</div>
    </div>
  )
}

// --- Modal flotante (se arrastra desde el título; siempre con botón cerrar) ---
export function Modal({ open, onClose, titulo, children, ancho = 'max-w-lg', pie, cerrableFuera = true }: {
  open: boolean; onClose: () => void; titulo: ReactNode; children: ReactNode; ancho?: string; pie?: ReactNode; cerrableFuera?: boolean
}) {
  const { pos, ref, iniciarArrastre, reiniciar, arrastrando } = useArrastre()
  useEffect(() => { if (open) reiniciar() }, [open, reiniciar])
  useEffect(() => {
    if (!open || !cerrableFuera) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [open, cerrableFuera, onClose])
  if (!open) return null
  return createPortal(
    <div className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-[#061536]/55 p-4 backdrop-blur-sm"
      onClick={cerrableFuera && !arrastrando ? onClose : undefined}>
      <div ref={ref} style={pos.x || pos.y ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : undefined}
        className={`modal-panel flex w-full ${ancho} max-h-[95vh] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${arrastrando ? 'select-none' : ''}`}
        onClick={(e) => e.stopPropagation()}>
        <div onPointerDown={iniciarArrastre} onDoubleClick={reiniciar} title="Arrastre para mover · doble clic para centrar"
          className={`flex shrink-0 touch-none items-center justify-between gap-3 bg-gradient-to-r from-brand to-brand-light px-5 py-3 font-medium text-white ${arrastrando ? 'cursor-grabbing' : 'cursor-grab'}`}>
          <span className="flex min-w-0 items-center gap-2"><GripHorizontal size={16} className="shrink-0 text-white/50" /><span className="truncate">{titulo}</span></span>
          <button onPointerDown={(e) => e.stopPropagation()} onClick={onClose} aria-label="Cerrar" className="rounded-full p-1 text-white/80 transition hover:bg-white/15 hover:text-white"><X size={18} /></button>
        </div>
        <div className="modal-cuerpo min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {pie && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">{pie}</div>}
      </div>
    </div>,
    document.body,
  )
}

// --- Botón ---
export function Boton({ children, variante = 'primario', className = '', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: 'primario' | 'secundario' | 'peligro' | 'fantasma' | 'acento' }) {
  const clases = {
    primario: 'bg-brand text-white shadow-neu-sm hover:bg-brand-light',
    secundario: 'bg-white text-brand border border-brand/25 hover:bg-brand-50',
    peligro: 'bg-rose-600 text-white hover:bg-rose-700',
    fantasma: 'bg-transparent text-slate-600 hover:bg-slate-100',
    acento: 'bg-acento text-white shadow-neu-sm hover:brightness-110',
  }[variante]
  return (
    <button {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${clases} ${className}`}>
      {children}
    </button>
  )
}

export function Badge({ className = '', children }: { className?: string; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${className}`}>{children}</span>
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <div className={`animate-spin rounded-full border-2 border-slate-300 border-t-brand ${className}`} />
}

export function EstadoVacio({ titulo, descripcion, icono }: { titulo: string; descripcion?: string; icono?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-14 text-center text-slate-400">
      {icono}
      <p className="text-sm font-medium text-slate-500">{titulo}</p>
      {descripcion && <p className="max-w-sm text-xs text-slate-400">{descripcion}</p>}
    </div>
  )
}

// --- Tablas: encabezado oscuro fijo + filas en cebra ---
export function TableShell({ children, altoFijo }: { children: ReactNode; altoFijo?: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-neu">
      <div className="tabla-scroll" data-alto-fijo={altoFijo ? '' : undefined}>
        <table className="w-full text-left text-sm">{children}</table>
      </div>
    </div>
  )
}
export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead className="bg-brand text-[11px] uppercase tracking-wide text-white">
      <tr className="[&>th]:whitespace-nowrap [&>th]:px-3 [&>th]:py-3 [&>th]:font-semibold">{children}</tr>
    </thead>
  )
}
export function filaZebra(i: number, clicable = false) {
  return `border-t border-slate-100 transition-colors hover:bg-brand-50 ${i % 2 === 1 ? 'bg-[#F4F7FC]' : 'bg-white'} ${clicable ? 'cursor-pointer' : ''}`
}
export function FilasEstado({ cargando, vacio, columnas, textoVacio = 'Sin registros — ajuste los filtros', children }: {
  cargando: boolean; vacio: boolean; columnas: number; textoVacio?: ReactNode; children: ReactNode
}) {
  if (cargando) return <tr><td colSpan={columnas} className="py-10 text-center text-slate-400"><div className="flex justify-center"><Spinner /></div></td></tr>
  if (vacio) return <tr><td colSpan={columnas} className="py-10 text-center text-slate-400">{textoVacio}</td></tr>
  return <>{children}</>
}

/** Paginación simple al pie de una tabla */
export function Paginador({ pagina, total, porPagina, onCambiar }: { pagina: number; total: number; porPagina: number; onCambiar: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina))
  if (paginas <= 1) return null
  const btn = 'rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-brand-50 disabled:opacity-30'
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-2 text-xs text-slate-500">
      <span>{(pagina - 1) * porPagina + 1}–{Math.min(total, pagina * porPagina)} de {total}</span>
      <div className="flex items-center gap-1">
        <button className={btn} disabled={pagina === 1} onClick={() => onCambiar(1)}>«</button>
        <button className={btn} disabled={pagina === 1} onClick={() => onCambiar(pagina - 1)}>‹</button>
        <span className="px-2 tabular-nums">{pagina} / {paginas}</span>
        <button className={btn} disabled={pagina === paginas} onClick={() => onCambiar(pagina + 1)}>›</button>
        <button className={btn} disabled={pagina === paginas} onClick={() => onCambiar(paginas)}>»</button>
      </div>
    </div>
  )
}

// --- Campo de formulario con etiqueta ---
export function Campo({ etiqueta, children, ayuda, ancho, requerido }: { etiqueta: string; children: ReactNode; ayuda?: ReactNode; ancho?: boolean; requerido?: boolean }) {
  return (
    <label className={`block ${ancho ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-600">{etiqueta}{requerido && <span className="text-rose-500"> *</span>}</span>
      {children}
      {ayuda && <span className="mt-1 block text-[11px] text-slate-500">{ayuda}</span>}
    </label>
  )
}

/** Valor calculado (solo lectura) con estilo de "fórmula" */
export function Calculado({ etiqueta, valor, tono = 'slate' }: { etiqueta: string; valor: ReactNode; tono?: 'slate' | 'green' | 'amber' | 'red' }) {
  const c = { slate: 'bg-slate-50 text-slate-700', green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-rose-50 text-rose-700' }[tono]
  return (
    <div>
      <span className="mb-1 block text-xs font-semibold text-slate-600">{etiqueta}</span>
      <div className={`rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums ${c}`}>{valor}</div>
    </div>
  )
}

// --- Combobox con buscador (proveedores) ---
export function SelectBuscable({ value, onChange, options, placeholder = '— Seleccione —', disabled }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string; detalle?: string }[]; placeholder?: string; disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [rect, setRect] = useState<{ left: number; top: number; width: number } | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const sel = options.find((o) => o.value === value)

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (t ? options.filter((o) => `${o.label} ${o.detalle ?? ''}`.toLowerCase().includes(t)) : options).slice(0, 200)
  }, [q, options])

  const ubicar = () => { const el = boxRef.current; if (el) { const r = el.getBoundingClientRect(); setRect({ left: r.left, top: r.bottom + 4, width: r.width }) } }
  const abrir = () => { if (disabled) return; setQ(''); setHi(0); ubicar(); setOpen(true) }
  const elegir = (v: string) => { onChange(v); setOpen(false) }

  useEffect(() => {
    if (!open) return
    const reposo = () => ubicar()
    const fuera = (e: MouseEvent) => {
      if (boxRef.current?.contains(e.target as Node) || popRef.current?.contains(e.target as Node)) return
      setOpen(false)
    }
    window.addEventListener('scroll', reposo, true); window.addEventListener('resize', reposo); document.addEventListener('mousedown', fuera)
    return () => { window.removeEventListener('scroll', reposo, true); window.removeEventListener('resize', reposo); document.removeEventListener('mousedown', fuera) }
  }, [open])

  return (
    <div ref={boxRef} className="relative">
      <input className={`${CLASE_CAMPO} pr-8`} disabled={disabled} value={open ? q : (sel?.label ?? '')} placeholder={sel?.label ?? placeholder}
        onFocus={abrir} onChange={(e) => { setQ(e.target.value); setHi(0); if (!open) abrir() }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) abrir(); else setHi((h) => Math.min(h + 1, filtradas.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
          else if (e.key === 'Enter') { if (open && filtradas[hi]) { e.preventDefault(); elegir(filtradas[hi].value) } }
          else if (e.key === 'Escape') setOpen(false)
        }} />
      <ChevronDown size={15} className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      {open && rect && createPortal(
        <div ref={popRef} style={{ position: 'fixed', left: rect.left, top: rect.top, width: rect.width, zIndex: 70 }}
          className="max-h-64 overflow-y-auto rounded-xl bg-white py-1 shadow-2xl ring-1 ring-slate-200">
          {filtradas.map((o, i) => (
            <button key={o.value} type="button" onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => elegir(o.value)}
              className={`block w-full px-3 py-1.5 text-left text-sm ${i === hi ? 'bg-brand-50 text-brand' : 'text-slate-700'} ${o.value === value ? 'font-semibold' : ''}`}>
              {o.label}{o.detalle && <span className="ml-2 text-xs text-slate-400">{o.detalle}</span>}
            </button>
          ))}
          {filtradas.length === 0 && <div className="px-3 py-2 text-sm text-slate-400">Sin coincidencias</div>}
        </div>, document.body)}
    </div>
  )
}

// --- Pestañas ---
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: string; badge?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="mb-4 flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm transition ${value === t.value ? 'bg-brand font-medium text-white shadow-neu-sm' : 'bg-white text-slate-600 shadow-neu-xs hover:text-brand'}`}>
          {t.label}
          {!!t.badge && <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${value === t.value ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-700'}`}>{t.badge}</span>}
        </button>
      ))}
    </div>
  )
}

// Tooltip oscuro institucional para Recharts
export const tooltipOscuro = {
  contentStyle: { background: '#0D2D6B', border: 'none', borderRadius: 10, color: '#fff', fontSize: 12 },
  itemStyle: { color: '#fff' },
  labelStyle: { color: '#EAF0FA', fontWeight: 600 },
  cursor: { fill: 'rgba(13,45,107,0.06)' },
}

/** Campo de dinero en pesos colombianos: muestra "$ 14.418.213" y entrega solo los dígitos */
export function CampoMoneda({ value, onChange, disabled, placeholder = '$ 0' }: { value: string; onChange: (digitos: string) => void; disabled?: boolean; placeholder?: string }) {
  const digitos = value.split('.')[0].replace(/\D/g, '')
  const visible = digitos ? `$ ${Number(digitos).toLocaleString('es-CO', { maximumFractionDigits: 0 })}` : ''
  return (
    <div className="relative">
      <input inputMode="numeric" className={`${CLASE_CAMPO} pr-12 text-right tabular-nums`} value={visible} placeholder={placeholder} disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">COP</span>
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, LabelList } from 'recharts'
import { FileSpreadsheet, ClipboardList, Wallet, Clock3, Timer, Star, AlarmClock, Truck, PackageCheck, CheckCircle2, ArrowRight, Plus, CalendarClock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { leerTodo } from '../hooks/useCatalogos'
import { useAlert } from '../lib/alerts'
import { COLOR_CATEGORIA, MESES, MESES_CORTOS, categoriaDe } from '../lib/constantes'
import { hoyBogota, sumarDiasISO } from '../lib/fechas'
import { diasEntre, fechaCorta, moneda, monedaCorta, puntajeTxt } from '../lib/formato'
import { BarraApilada, Badge, Boton, Card, CLASE_CAMPO, FilterBar, MetricCard, Modal, PageHeader, Segmentado, TarjetaKpi, tooltipOscuro } from '../components/ui'
import { estadoSolicitud } from '../lib/tipos'
import { exportarExcel } from '../lib/exportar'

type S = {
  id: number; anio: number; mes_entrega: number; proceso: string; categoria: string; tipo_gestion: string; numero_oc: string | null; valor_compra: number | null
  etapa: number; anulada: boolean; tiempo_tramite_dias: number | null; tiempo_entrega_solicitante: number | null; dias_retraso_proveedor: number | null
  fecha_entrega_acordada_proveedor: string | null; fecha_entrega_servicio: string | null; proveedor: { razon_social: string } | null
  numero_solicitud: string | null; fecha_envio_oc: string | null
}
type Celda = { n: number; oc: number; valor: number; op: number | null; filas: S[] }
type E = { proveedor_id: number; fecha_recibido: string | null; puntaje: number | null; proveedor: { razon_social: string } | null }

const ACENTO = '#009688'
const GRIS = '#CBD5E1'
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)

export default function Dashboard() {
  const nav = useNavigate()
  const { notify } = useAlert()
  const hoy = hoyBogota()
  const [sol, setSol] = useState<S[]>([])
  const [eva, setEva] = useState<E[]>([])
  const [cargando, setCargando] = useState(true)
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)))
  const [periodo, setPeriodo] = useState<'anio' | 's1' | 's2'>('anio')
  const [proceso, setProceso] = useState('')
  const [categoria, setCategoria] = useState('')
  const [metrica, setMetrica] = useState<'n' | 'op'>('n')
  const [tip, setTip] = useState<{ x: number; y: number; mes: number; c: Celda } | null>(null)
  const [detalle, setDetalle] = useState<{ proceso: string; mes: number; filas: S[] } | null>(null)

  useEffect(() => {
    Promise.all([
      leerTodo<S>((a, b) => supabase.from('solicitudes').select('id, anio, mes_entrega, proceso, categoria, tipo_gestion, numero_oc, numero_solicitud, fecha_envio_oc, valor_compra, etapa, anulada, tiempo_tramite_dias, tiempo_entrega_solicitante, dias_retraso_proveedor, fecha_entrega_acordada_proveedor, fecha_entrega_servicio, proveedor:proveedores(razon_social)').range(a, b)),
      leerTodo<E>((a, b) => supabase.from('evaluaciones').select('proveedor_id, fecha_recibido, puntaje, proveedor:proveedores(razon_social)').range(a, b)),
    ]).then(([s, e]) => { setSol(s); setEva(e) })
      .catch((err) => notify(`No se pudo cargar el dashboard: ${(err as Error).message}`, 'error'))
      .finally(() => setCargando(false))
  }, [notify])

  const anios = useMemo(() => { const s = new Set(sol.map((x) => x.anio)); s.add(Number(hoy.slice(0, 4))); return [...s].sort((a, b) => b - a) }, [sol, hoy])
  const procesos = useMemo(() => [...new Set(sol.map((s) => s.proceso))].sort(), [sol])
  const categorias = useMemo(() => [...new Set(sol.map((s) => s.categoria))].sort(), [sol])
  const enPeriodo = (mes: number) => periodo === 'anio' || (periodo === 's1' ? mes <= 6 : mes > 6)

  const filtrar = (a: number) => sol.filter((s) => !s.anulada && s.anio === a && enPeriodo(s.mes_entrega) && (!proceso || s.proceso === proceso) && (!categoria || s.categoria === categoria))
  const actual = useMemo(() => filtrar(anio), [sol, anio, periodo, proceso, categoria]) // eslint-disable-line react-hooks/exhaustive-deps
  const anterior = useMemo(() => filtrar(anio - 1), [sol, anio, periodo, proceso, categoria]) // eslint-disable-line react-hooks/exhaustive-deps

  const kpis = (l: S[]) => {
    const entregadas = l.filter((s) => s.etapa === 3)
    const conT = entregadas.filter((s) => s.tiempo_entrega_solicitante !== null)
    const conR = entregadas.filter((s) => s.dias_retraso_proveedor !== null)
    const conQ = l.filter((s) => s.tiempo_tramite_dias !== null)
    return {
      n: l.length,
      valor: l.reduce((a, s) => a + (s.valor_compra ?? 0), 0),
      oportunidad: pct(conT.filter((s) => (s.tiempo_entrega_solicitante ?? 0) <= 0).length, conT.length),
      cumplimientoProv: pct(conR.filter((s) => (s.dias_retraso_proveedor ?? 0) <= 0).length, conR.length),
      tramite: conQ.length ? conQ.reduce((a, s) => a + (s.tiempo_tramite_dias ?? 0), 0) / conQ.length : null,
      e1: l.filter((s) => s.etapa === 1).length, e2: l.filter((s) => s.etapa === 2).length, e3: entregadas.length,
    }
  }
  const k = kpis(actual)
  const ka = kpis(anterior)
  const variacion = (a: number | null, b: number | null) => (a === null || b === null || !b ? null : ((a - b) / b) * 100)

  const evaPeriodo = useMemo(() => eva.filter((e) => {
    if (!e.fecha_recibido || e.puntaje === null || Number(e.fecha_recibido.slice(0, 4)) !== anio) return false
    return enPeriodo(Number(e.fecha_recibido.slice(5, 7)))
  }), [eva, anio, periodo]) // eslint-disable-line react-hooks/exhaustive-deps
  const promedioProv = evaPeriodo.length ? evaPeriodo.reduce((a, e) => a + Number(e.puntaje), 0) / evaPeriodo.length : null

  // Categoría por proveedor (promedio de sus OC en el periodo)
  const porProveedor = useMemo(() => {
    const m = new Map<number, { nombre: string; suma: number; n: number }>()
    for (const e of evaPeriodo) {
      const x = m.get(e.proveedor_id) ?? { nombre: e.proveedor?.razon_social ?? '', suma: 0, n: 0 }
      x.suma += Number(e.puntaje); x.n++; m.set(e.proveedor_id, x)
    }
    return [...m.values()].map((x) => ({ ...x, p: Math.round((x.suma / x.n) * 100) / 100 }))
  }, [evaPeriodo])
  const cats = { Cumple: 0, 'Debe mejorar': 0, 'No cumple': 0 }
  for (const p of porProveedor) cats[categoriaDe(p.p)!]++
  const peores = [...porProveedor].sort((a, b) => a.p - b.p).slice(0, 6)

  // Serie mensual: cantidad + % oportunidad
  const mesActual = anio === Number(hoy.slice(0, 4)) ? Number(hoy.slice(5, 7)) : 12
  const serie = MESES_CORTOS.map((m, i) => {
    const l = actual.filter((s) => s.mes_entrega === i + 1)
    const conT = l.filter((s) => s.etapa === 3 && s.tiempo_entrega_solicitante !== null)
    return { mes: m, num: i + 1, n: l.length, oc: new Set(l.map((s) => s.numero_oc).filter(Boolean)).size, valor: l.reduce((a, s) => a + (s.valor_compra ?? 0), 0), filas: l, op: pct(conT.filter((s) => (s.tiempo_entrega_solicitante ?? 0) <= 0).length, conT.length), destacado: i + 1 === mesActual }
  }).filter((_, i) => enPeriodo(i + 1))

  // Valor por categoría
  const porCategoria = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of actual) m.set(s.categoria, (m.get(s.categoria) ?? 0) + (s.valor_compra ?? 0))
    return [...m.entries()].map(([c, v]) => ({ c, v })).sort((a, b) => b.v - a.v).slice(0, 8)
  }, [actual])

  // Mapa de calor proceso × mes
  const calor = useMemo(() => {
    const top = [...new Map(actual.map((s) => [s.proceso, 0])).keys()]
      .map((p) => ({ p, n: actual.filter((s) => s.proceso === p).length })).sort((a, b) => b.n - a.n).slice(0, 10)
    const meses = MESES_CORTOS.map((_, i) => i + 1).filter(enPeriodo)
    const celdas = top.map(({ p }) => meses.map((m) => {
      const l = actual.filter((s) => s.proceso === p && s.mes_entrega === m)
      const conT = l.filter((s) => s.etapa === 3 && s.tiempo_entrega_solicitante !== null)
      const celda: Celda = {
        n: l.length, oc: new Set(l.map((s) => s.numero_oc).filter(Boolean)).size, valor: l.reduce((a, s) => a + (s.valor_compra ?? 0), 0),
        op: pct(conT.filter((s) => (s.tiempo_entrega_solicitante ?? 0) <= 0).length, conT.length), filas: l,
      }
      return celda
    }))
    const max = Math.max(1, ...celdas.flat().map((c) => c.n))
    return { top, meses, celdas, max }
  }, [actual]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tablas operativas: todas las OC pendientes de entrega (Etapa 2), con los filtros de proceso y categoría
  const pendientes = sol.filter((s) => !s.anulada && s.etapa === 2 && s.fecha_entrega_acordada_proveedor && (!proceso || s.proceso === proceso) && (!categoria || s.categoria === categoria))
  const atrasadas = pendientes.filter((s) => s.fecha_entrega_acordada_proveedor! < hoy)
    .map((s) => ({ ...s, dias: diasEntre(s.fecha_entrega_acordada_proveedor, hoy) ?? 0 })).sort((a, b) => b.dias - a.dias)
  const limite30 = sumarDiasISO(hoy, 30)
  const proximas = pendientes.filter((s) => s.fecha_entrega_acordada_proveedor! >= hoy && s.fecha_entrega_acordada_proveedor! <= limite30)
    .map((s) => ({ ...s, dias: diasEntre(hoy, s.fecha_entrega_acordada_proveedor) ?? 0 })).sort((a, b) => a.dias - b.dias)

  const colorCelda = (c: Celda) => {
    if (!c.n) return { background: '#F1F5F9', color: '#94A3B8' }
    if (metrica === 'n') {
      const a = 0.15 + (c.n / calor.max) * 0.85
      return { background: `rgba(0,150,136,${a})`, color: a > 0.55 ? '#fff' : '#0f172a' }
    }
    if (c.op === null) return { background: '#E2E8F0', color: '#64748B' }
    return c.op >= 90 ? { background: '#10B981', color: '#fff' } : c.op >= 70 ? { background: '#FBBF24', color: '#422006' } : { background: '#F43F5E', color: '#fff' }
  }

  return (
    <div className="space-y-5">
      <PageHeader titulo="Dashboard de compras" subtitulo={`Gestión de solicitudes y desempeño de proveedores · ${periodo === 'anio' ? anio : `${anio} semestre ${periodo === 's1' ? 'I' : 'II'}`}`}
        acciones={<>
          <Boton variante="secundario" onClick={() => nav('/solicitudes')}><ClipboardList size={15} /> Ver solicitudes</Boton>
          <Boton onClick={() => nav('/solicitudes')}><Plus size={15} /> Registrar solicitud</Boton>
        </>} />

      <FilterBar onLimpiar={() => { setPeriodo('anio'); setProceso(''); setCategoria('') }}>
        <select className={CLASE_CAMPO} value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{anios.map((a) => <option key={a}>{a}</option>)}</select>
        <select className={CLASE_CAMPO} value={periodo} onChange={(e) => setPeriodo(e.target.value as typeof periodo)}>
          <option value="anio">Año completo</option><option value="s1">Semestre I (ene–jun)</option><option value="s2">Semestre II (jul–dic)</option>
        </select>
        <select className={CLASE_CAMPO} value={proceso} onChange={(e) => setProceso(e.target.value)}><option value="">Todos los procesos</option>{procesos.map((p) => <option key={p}>{p}</option>)}</select>
        <select className={CLASE_CAMPO} value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Todas las categorías</option>{categorias.map((p) => <option key={p}>{p}</option>)}</select>
      </FilterBar>

      {/* Fila 1: tarjetas de estado por etapa */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard titulo="Solicitudes del periodo" valor={cargando ? '…' : k.n} sub={`${ka.n} en el mismo periodo de ${anio - 1}`} icono={ClipboardList} onClick={() => nav('/solicitudes')} />
        <MetricCard titulo="Etapa 1 · Por gestionar" valor={k.e1} sub="Sin OC enviada al proveedor" tono="purple" icono={ClipboardList} onClick={() => nav('/solicitudes')} />
        <MetricCard titulo="Etapa 2 · Por recibir" valor={k.e2} sub={`${atrasadas.length} con fecha acordada vencida`} tono={atrasadas.length ? 'amber' : 'teal'} icono={Truck} onClick={() => nav('/solicitudes')} />
        <MetricCard titulo="Etapa 3 · Entregadas" valor={k.e3} sub={`${pct(k.e3, k.n) ?? 0}% del periodo`} tono="green" icono={PackageCheck} onClick={() => nav('/solicitudes')} />
      </div>

      {/* Fila 2: KPI con variación */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <TarjetaKpi icono={Wallet} titulo="Valor comprado" valor={monedaCorta(k.valor)} variacion={variacion(k.valor, ka.valor)} contexto={`vs ${monedaCorta(ka.valor)} en ${anio - 1}`} />
        <TarjetaKpi icono={CheckCircle2} titulo="Oportunidad al solicitante" valor={k.oportunidad === null ? '—' : `${k.oportunidad}%`} variacion={variacion(k.oportunidad, ka.oportunidad)} contexto="Entregas en o antes de la fecha pactada" />
        <TarjetaKpi icono={Truck} titulo="Cumplimiento proveedores" valor={k.cumplimientoProv === null ? '—' : `${k.cumplimientoProv}%`} variacion={variacion(k.cumplimientoProv, ka.cumplimientoProv)} contexto="Entregas en la fecha acordada con el proveedor" />
        <TarjetaKpi icono={Timer} titulo="Tiempo de trámite" valor={k.tramite === null ? '—' : `${k.tramite.toFixed(1)} d`} variacion={variacion(k.tramite, ka.tramite)} subirEsMalo contexto="Promedio solicitud → envío de OC" />
        <TarjetaKpi icono={Star} titulo="Calificación proveedores" valor={puntajeTxt(promedioProv)} contexto={`${evaPeriodo.length} OC calificadas · sobre 3,00`}
          accion={<button onClick={() => nav('/reevaluacion')} className="text-xs text-brand-light hover:underline">Ver</button>} />
      </div>

      {/* Fila 3: tendencia + desempeño proveedores */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card hover={false} className="p-5 xl:col-span-2">
          <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Solicitudes por mes y oportunidad de entrega</h3>
              <p className="text-xs text-slate-500">Barras: cantidad · línea: % entregas a tiempo al solicitante · clic en un mes para ver sus OC</p>
            </div>
          </header>
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={serie} margin={{ top: 22, right: 36, left: 0, bottom: 0 }} className="cursor-pointer"
                onClick={(e) => { const d = serie[Number(e?.activeTooltipIndex ?? -1)]; if (d?.n) setDetalle({ proceso: proceso || 'Todos los procesos', mes: d.num, filas: d.filas }) }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="n" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="p" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip cursor={tooltipOscuro.cursor} content={({ active, payload }) => {
                  const d = payload?.[0]?.payload as (typeof serie)[number] | undefined
                  return active && d ? <ApoyoMes titulo={`${MESES[d.num - 1]} ${anio}`} oc={d.oc} n={d.n} valor={d.valor} op={d.op} /> : null
                }} />
                <Bar yAxisId="n" dataKey="n" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  {serie.map((s) => <Cell key={s.mes} fill={s.destacado ? '#0D2D6B' : GRIS} />)}
                  <LabelList dataKey="n" position="top" fontSize={10} fill="#475569" />
                </Bar>
                <Line yAxisId="p" dataKey="op" stroke={ACENTO} strokeWidth={2.5} dot={{ r: 3, fill: ACENTO }} connectNulls isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card hover={false} className="p-5">
          <header className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">Desempeño de proveedores</h3>
            <button onClick={() => nav('/reevaluacion')} className="flex items-center gap-1 text-xs text-brand-light hover:underline">Reevaluación <ArrowRight size={12} /></button>
          </header>
          <BarraApilada partes={[
            { label: 'Cumple', valor: cats.Cumple, color: COLOR_CATEGORIA.Cumple.hex },
            { label: 'Debe mejorar', valor: cats['Debe mejorar'], color: COLOR_CATEGORIA['Debe mejorar'].hex },
            { label: 'No cumple', valor: cats['No cumple'], color: COLOR_CATEGORIA['No cumple'].hex },
          ]} />
          <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Menor calificación del periodo</div>
          <ul className="mt-1 divide-y divide-slate-100">
            {peores.map((p) => {
              const c = categoriaDe(p.p)!
              return (
                <li key={p.nombre} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                  <span className="min-w-0 truncate text-slate-700" title={p.nombre}>{p.nombre}</span>
                  <span className="flex shrink-0 items-center gap-2"><span className="text-xs text-slate-400">{p.n} OC</span>
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${COLOR_CATEGORIA[c].badge}`}>{puntajeTxt(p.p)}</span></span>
                </li>
              )
            })}
            {!peores.length && <li className="py-4 text-center text-xs text-slate-400">Sin calificaciones en el periodo</li>}
          </ul>
        </Card>
      </div>

      {/* Fila 4: mapa de calor + valor por categoría */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card hover={false} className="p-5 xl:col-span-2">
          <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Mapa de calor · proceso solicitante × mes</h3>
              <p className="text-xs text-slate-500">{metrica === 'n' ? 'Cantidad de solicitudes' : '% de entregas a tiempo (verde ≥ 90 %, ámbar ≥ 70 %, rojo < 70 %)'}</p>
            </div>
            <Segmentado opciones={[{ v: 'n' as const, l: 'Volumen' }, { v: 'op' as const, l: 'Oportunidad' }]} valor={metrica} onChange={setMetrica} />
          </header>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-xs">
              <thead><tr><th />{calor.meses.map((m) => <th key={m} className="px-1 font-medium text-slate-500">{MESES_CORTOS[m - 1]}</th>)}</tr></thead>
              <tbody>
                {calor.top.map(({ p }, i) => (
                  <tr key={p}>
                    <td className="max-w-[200px] truncate pr-2 text-slate-600" title={p}>{p}</td>
                    {calor.celdas[i].map((c, j) => (
                      <td key={j}
                        onMouseEnter={(e) => { if (!c.n) return; const r = e.currentTarget.getBoundingClientRect(); setTip({ x: r.left + r.width / 2, y: r.top, mes: calor.meses[j], c }) }}
                        onMouseLeave={() => setTip(null)}
                        onClick={() => { if (c.n) { setTip(null); setDetalle({ proceso: p, mes: calor.meses[j], filas: c.filas }) } }}
                        style={{ ...colorCelda(c), animationDelay: `${(i * calor.meses.length + j) * 8}ms` }}
                        className={`mc-celda h-8 min-w-[38px] rounded-md text-center font-semibold tabular-nums transition ${c.n ? 'cursor-pointer hover:ring-2 hover:ring-brand/50' : ''}`}>
                        {c.n ? (metrica === 'n' ? c.n : c.op === null ? '·' : `${Math.round(c.op)}`) : ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!calor.top.length && <p className="py-6 text-center text-xs text-slate-400">Sin solicitudes en el periodo</p>}
            {calor.top.length > 0 && <p className="mt-1 text-[11px] text-slate-400">Pase el cursor por una celda para ver OC y valor; haga clic para ver el detalle de las órdenes de compra.</p>}
          </div>
        </Card>
        <Card hover={false} className="p-5">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Valor comprado por categoría</h3>
          <div className="h-80">
            <ResponsiveContainer>
              <BarChart data={porCategoria} layout="vertical" margin={{ left: 0, right: 56, top: 0, bottom: 0 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="c" width={130} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip {...tooltipOscuro} formatter={(v) => [moneda(Number(v)), 'Valor']} />
                <Bar dataKey="v" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                  {porCategoria.map((c, i) => <Cell key={c.c} fill={i === 0 ? ACENTO : '#94A3B8'} />)}
                  <LabelList dataKey="v" position="right" fontSize={10} fill="#334155" formatter={(v) => monedaCorta(Number(v))} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Fila 5: OC vencidas y próximas a entregar */}
      <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <TablaPendientes titulo="Órdenes de compra con entrega vencida" icono={<AlarmClock size={16} className="text-rose-500" />}
          archivo={`oc_entrega_vencida_${hoy}`} filtros={`${proceso || 'Todos los procesos'} · ${categoria || 'Todas las categorías'} · corte ${fechaCorta(hoy)}`}
          filas={atrasadas} columnaDias="Vencida hace" vacio="Ninguna orden de compra con la fecha de entrega vencida"
          insignia={(d) => <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${d > 15 ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{d} días</span>} />
        <TablaPendientes titulo="Órdenes de compra próximas a entregar (30 días)" icono={<CalendarClock size={16} className="text-acento" />}
          archivo={`oc_proximas_a_entregar_${hoy}`} filtros={`${proceso || 'Todos los procesos'} · ${categoria || 'Todas las categorías'} · corte ${fechaCorta(hoy)}`}
          filas={proximas} columnaDias="Entrega en" vacio="No hay entregas programadas en los próximos 30 días"
          insignia={(d) => <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${d === 0 ? 'bg-amber-50 text-amber-700' : d <= 7 ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700'}`}>{d === 0 ? 'Hoy' : `${d} ${d === 1 ? 'día' : 'días'}`}</span>} />
      </div>
      <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400"><Clock3 size={12} /> Datos en línea desde Supabase · OC pendientes de todas las fechas con los filtros de proceso y categoría · {new Date().toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</div>

      {/* Información de apoyo del mapa de calor */}
      {tip && createPortal(
        <div style={{ position: 'fixed', left: tip.x, top: tip.y - 8, transform: 'translate(-50%, -100%)', zIndex: 60 }}
          className="pointer-events-none">
          <ApoyoMes titulo={`${MESES[tip.mes - 1]} ${anio}`} oc={tip.c.oc} n={tip.c.n} valor={tip.c.valor} op={tip.c.op} />
        </div>, document.body)}

      <Modal open={!!detalle} onClose={() => setDetalle(null)} ancho="max-w-5xl"
        titulo={detalle ? `${detalle.proceso} · ${MESES[detalle.mes - 1]} ${anio}` : ''}
        pie={<Boton onClick={() => setDetalle(null)}>Cerrar</Boton>}>
        {detalle && (() => {
          const valor = detalle.filas.reduce((a, s) => a + (s.valor_compra ?? 0), 0)
          const ocs = new Set(detalle.filas.map((s) => s.numero_oc).filter(Boolean)).size
          return (
            <>
              <div className="mb-3 grid grid-cols-3 gap-3">
                {[['Órdenes de compra', String(ocs)], ['Solicitudes', String(detalle.filas.length)], ['Valor total', moneda(valor)]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-brand-50 px-3 py-2"><div className="text-[11px] uppercase tracking-wide text-slate-500">{k}</div><div className="text-lg font-bold tabular-nums text-brand">{v}</div></div>
                ))}
              </div>
              <div className="max-h-[55vh] overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-brand text-[11px] uppercase tracking-wide text-white">
                    <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left"><th>OC</th><th>N° solicitud</th><th>Proveedor</th><th>Categoría</th><th className="!text-right">Valor</th><th>Envío OC</th><th>Entrega</th><th>Estado</th></tr>
                  </thead>
                  <tbody>
                    {[...detalle.filas].sort((a, b) => (b.valor_compra ?? 0) - (a.valor_compra ?? 0)).map((s, i) => {
                      const est = estadoSolicitud(s)
                      return (
                        <tr key={s.id} className={`border-t border-slate-100 ${i % 2 ? 'bg-[#F4F7FC]' : ''}`}>
                          <td className="px-3 py-1.5 font-mono text-xs">{s.numero_oc ?? '—'}</td>
                          <td className="px-3 py-1.5 text-xs">{s.numero_solicitud ?? '—'}</td>
                          <td className="max-w-[240px] truncate px-3 py-1.5" title={s.proveedor?.razon_social}>{s.proveedor?.razon_social ?? '—'}</td>
                          <td className="max-w-[160px] truncate px-3 py-1.5 text-xs text-slate-600">{s.categoria}</td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{moneda(s.valor_compra)}</td>
                          <td className="px-3 py-1.5 text-xs">{fechaCorta(s.fecha_envio_oc)}</td>
                          <td className="px-3 py-1.5 text-xs">{fechaCorta(s.fecha_entrega_servicio ?? s.fecha_entrega_acordada_proveedor)}</td>
                          <td className="px-3 py-1.5"><Badge className={est.clase}>{est.texto}</Badge></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )
        })()}
      </Modal>
    </div>
  )
}

/** Información de apoyo de un mes (mapa de calor y gráfica mensual) */
function ApoyoMes({ titulo, oc, n, valor, op }: { titulo: string; oc: number; n: number; valor: number; op: number | null }) {
  return (
    <div className="w-56 rounded-xl bg-brand px-3 py-2.5 text-xs text-white shadow-2xl">
      <div className="mb-1 font-semibold text-brand-50">{titulo}</div>
      <div className="flex justify-between"><span className="text-white/70">Órdenes de compra</span><b className="tabular-nums">{oc}</b></div>
      <div className="flex justify-between"><span className="text-white/70">Solicitudes</span><b className="tabular-nums">{n}</b></div>
      <div className="flex justify-between"><span className="text-white/70">Valor</span><b className="tabular-nums">{moneda(valor)}</b></div>
      {op !== null && <div className="flex justify-between"><span className="text-white/70">Entregas a tiempo</span><b className="tabular-nums">{op}%</b></div>}
      <div className="mt-1.5 border-t border-white/15 pt-1 text-[10px] text-white/60">Clic para ver el detalle de las OC</div>
    </div>
  )
}

function TablaPendientes({ titulo, icono, filas, columnaDias, vacio, insignia, archivo, filtros }: {
  titulo: string; icono: React.ReactNode; filas: (S & { dias: number })[]; columnaDias: string; vacio: string; insignia: (d: number) => React.ReactNode
  archivo: string; filtros: string
}) {
  const [exportando, setExportando] = useState(false)
  const { notify } = useAlert()
  async function exportar() {
    setExportando(true)
    await exportarExcel(archivo, titulo, filtros, [
      { header: 'N° OC', key: 'numero_oc', width: 10 }, { header: 'N° solicitud', key: 'numero_solicitud', width: 13 },
      { header: 'Proveedor', key: 'prov', width: 42 }, { header: 'Proceso solicitante', key: 'proceso', width: 32 },
      { header: 'Categoría', key: 'categoria', width: 26 }, { header: 'Tiempo de gestión', key: 'tipo_gestion', width: 13 },
      { header: 'Valor de la compra', key: 'valor_compra', width: 16, tipo: 'moneda' }, { header: 'Fecha envío OC', key: 'envio', width: 13 },
      { header: 'Fecha acordada con el proveedor', key: 'acordada', width: 15 }, { header: `${columnaDias} (días)`, key: 'dias', width: 12, tipo: 'numero' },
    ], filas.map((s) => ({ ...s, prov: s.proveedor?.razon_social ?? '', envio: fechaCorta(s.fecha_envio_oc), acordada: fechaCorta(s.fecha_entrega_acordada_proveedor) })))
      .catch((e) => notify(`No se pudo exportar: ${(e as Error).message}`, 'error'))
    setExportando(false)
  }
  return (
    <Card hover={false} className="flex min-w-0 flex-col p-5">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-800">{icono} <span className="truncate">{titulo}</span></h3>
        <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
          {filas.length} OC · {moneda(filas.reduce((a, s) => a + (s.valor_compra ?? 0), 0))}
          <button onClick={exportar} disabled={!filas.length || exportando} title="Exportar a Excel"
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-medium text-emerald-700 transition hover:bg-emerald-600 hover:text-white disabled:opacity-40">
            <FileSpreadsheet size={13} /> {exportando ? '…' : 'Excel'}
          </button>
        </span>
      </header>
      {filas.length ? (
        // Sin desplazamiento horizontal: anchos fijos y proveedor + proceso en una sola columna
        <div className="max-h-[420px] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200">
          <table className="w-full table-fixed text-sm">
            <colgroup><col className="w-14" /><col /><col className="w-28" /><col className="w-[88px]" /><col className="w-[92px]" /></colgroup>
            <thead className="sticky top-0 z-10 bg-brand text-[11px] uppercase tracking-wide text-white">
              <tr className="[&>th]:px-2.5 [&>th]:py-2 [&>th]:text-left"><th>OC</th><th>Proveedor · proceso</th><th className="!text-right">Valor</th><th>Acordada</th><th>{columnaDias}</th></tr>
            </thead>
            <tbody>
              {filas.map((s, i) => (
                <tr key={s.id} className={`border-t border-slate-100 ${i % 2 ? 'bg-[#F4F7FC]' : ''}`}>
                  <td className="px-2.5 py-1.5 font-mono text-xs">{s.numero_oc}</td>
                  <td className="px-2.5 py-1.5">
                    <div className="truncate text-[13px] text-slate-800" title={s.proveedor?.razon_social}>{s.proveedor?.razon_social}</div>
                    <div className="truncate text-[11px] text-slate-500" title={s.proceso}>{s.proceso}</div>
                  </td>
                  <td className="px-2.5 py-1.5 text-right text-xs tabular-nums">{moneda(s.valor_compra)}</td>
                  <td className="px-2.5 py-1.5 text-xs tabular-nums">{fechaCorta(s.fecha_entrega_acordada_proveedor)}</td>
                  <td className="px-2.5 py-1.5">{insignia(s.dias)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 py-6 text-xs text-emerald-700"><CheckCircle2 size={14} /> {vacio}</div>}
    </Card>
  )
}

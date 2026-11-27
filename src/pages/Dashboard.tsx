import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, LabelList } from 'recharts'
import { ClipboardList, Wallet, Clock3, Timer, Star, AlarmClock, Truck, PackageCheck, CheckCircle2, ArrowRight, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { leerTodo } from '../hooks/useCatalogos'
import { useAlert } from '../lib/alerts'
import { COLOR_CATEGORIA, MESES, MESES_CORTOS, categoriaDe } from '../lib/constantes'
import { hoyBogota } from '../lib/fechas'
import { diasEntre, fechaCorta, moneda, monedaCorta, puntajeTxt } from '../lib/formato'
import { BarraApilada, Boton, Card, CLASE_CAMPO, FilterBar, MetricCard, PageHeader, Segmentado, TarjetaKpi, tooltipOscuro } from '../components/ui'

type S = {
  id: number; anio: number; mes_entrega: number; proceso: string; categoria: string; tipo_gestion: string; numero_oc: string | null; valor_compra: number | null
  etapa: number; anulada: boolean; tiempo_tramite_dias: number | null; tiempo_entrega_solicitante: number | null; dias_retraso_proveedor: number | null
  fecha_entrega_acordada_proveedor: string | null; fecha_entrega_servicio: string | null; proveedor: { razon_social: string } | null
}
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

  useEffect(() => {
    Promise.all([
      leerTodo<S>((a, b) => supabase.from('solicitudes').select('id, anio, mes_entrega, proceso, categoria, tipo_gestion, numero_oc, valor_compra, etapa, anulada, tiempo_tramite_dias, tiempo_entrega_solicitante, dias_retraso_proveedor, fecha_entrega_acordada_proveedor, fecha_entrega_servicio, proveedor:proveedores(razon_social)').range(a, b)),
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
    return { mes: m, n: l.length, op: pct(conT.filter((s) => (s.tiempo_entrega_solicitante ?? 0) <= 0).length, conT.length), destacado: i + 1 === mesActual }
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
      return { n: l.length, op: pct(conT.filter((s) => (s.tiempo_entrega_solicitante ?? 0) <= 0).length, conT.length) }
    }))
    const max = Math.max(1, ...celdas.flat().map((c) => c.n))
    return { top, meses, celdas, max }
  }, [actual]) // eslint-disable-line react-hooks/exhaustive-deps

  const atrasadas = actual.filter((s) => s.etapa === 2 && s.fecha_entrega_acordada_proveedor && s.fecha_entrega_acordada_proveedor < hoy)
    .map((s) => ({ ...s, dias: diasEntre(s.fecha_entrega_acordada_proveedor, hoy) ?? 0 })).sort((a, b) => b.dias - a.dias)

  const colorCelda = (c: { n: number; op: number | null }) => {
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
              <p className="text-xs text-slate-500">Barras: cantidad · línea: % entregas a tiempo al solicitante</p>
            </div>
          </header>
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={serie} margin={{ top: 22, right: 36, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="n" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="p" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip {...tooltipOscuro} formatter={(v, n) => (n === 'op' ? [`${v}%`, 'Oportunidad'] : [v, 'Solicitudes'])} />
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
                      <td key={j} title={`${p} · ${MESES[calor.meses[j] - 1]}: ${c.n} solicitudes${c.op !== null ? ` · ${c.op}% a tiempo` : ''}`}
                        style={{ ...colorCelda(c), animationDelay: `${(i * calor.meses.length + j) * 8}ms` }}
                        className="mc-celda h-8 min-w-[38px] rounded-md text-center font-semibold tabular-nums transition hover:ring-2 hover:ring-brand/40">
                        {c.n ? (metrica === 'n' ? c.n : c.op === null ? '·' : `${Math.round(c.op)}`) : ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!calor.top.length && <p className="py-6 text-center text-xs text-slate-400">Sin solicitudes en el periodo</p>}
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

      {/* Fila 5: OCs con fecha acordada vencida */}
      <Card hover={false} className="p-5">
        <header className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><AlarmClock size={16} className="text-rose-500" /> Órdenes de compra con entrega vencida</h3>
          <span className="text-xs text-slate-500">{atrasadas.length} pendientes</span>
        </header>
        {atrasadas.length ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-brand text-[11px] uppercase tracking-wide text-white"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left"><th>OC</th><th>Proveedor</th><th>Proceso</th><th>Tipo</th><th>Fecha acordada</th><th>Vencida hace</th></tr></thead>
              <tbody>
                {atrasadas.slice(0, 10).map((s, i) => (
                  <tr key={s.id} className={`border-t border-slate-100 ${i % 2 ? 'bg-[#F4F7FC]' : ''}`}>
                    <td className="px-3 py-1.5 font-mono text-xs">{s.numero_oc}</td>
                    <td className="px-3 py-1.5">{s.proveedor?.razon_social}</td>
                    <td className="px-3 py-1.5 text-xs text-slate-600">{s.proceso}</td>
                    <td className="px-3 py-1.5 text-xs">{s.tipo_gestion}</td>
                    <td className="px-3 py-1.5 text-xs">{fechaCorta(s.fecha_entrega_acordada_proveedor)}</td>
                    <td className="px-3 py-1.5"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${s.dias > 15 ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{s.dias} días</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 py-3 text-xs text-emerald-700"><CheckCircle2 size={14} /> Ninguna orden de compra con la fecha de entrega vencida</div>}
        <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-400"><Clock3 size={12} /> Datos en línea desde Supabase · {new Date().toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</div>
      </Card>
    </div>
  )
}

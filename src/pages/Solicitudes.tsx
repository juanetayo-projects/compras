import { useCallback, useEffect, useMemo, useState } from 'react'
import { ClipboardList, Truck, PackageCheck, AlarmClock, TimerOff, Star, Ban, Plus, FileSpreadsheet, FileText, Search, Layers } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esCoordinador } from '../lib/authContext'
import { leerTodo, useCatalogos } from '../hooks/useCatalogos'
import { MESES, MESES_CORTOS } from '../lib/constantes'
import { hoyBogota } from '../lib/fechas'
import { fechaCorta, moneda, puntajeTxt } from '../lib/formato'
import { exportarExcel, exportarPDF } from '../lib/exportar'
import { SELECT_SOLICITUD, estadoSolicitud, fondoEtapa, oportunidad, type Solicitud } from '../lib/tipos'
import {
  Badge, Boton, CLASE_CAMPO, ConLateral, ContadorCircular, FilasEstado, FilterBar, PageHeader, Paginador, PanelIndicadores, TableHead, TableShell,
} from '../components/ui'
import SolicitudForm from '../components/SolicitudForm'
import EvaluacionForm, { type ObjetivoEvaluacion } from '../components/EvaluacionForm'

type Indicador = '' | 'e1' | 'e2' | 'e3' | 'atrasadas' | 'tarde' | 'sincalificar' | 'anuladas'
const POR_PAGINA = 50

const filtrosIniciales = { anio: '', mes: '', proceso: '', categoria: '', tipo: '', proveedor: '', texto: '' }

export default function Solicitudes() {
  const catalogos = useCatalogos()
  const { perfil } = useAuth()
  const { notify } = useAlert()
  const [filas, setFilas] = useState<Solicitud[]>([])
  const [cargando, setCargando] = useState(true)
  const [f, setF] = useState(filtrosIniciales)
  const [ind, setInd] = useState<Indicador>('')
  const [pagina, setPagina] = useState(1)
  const [abierta, setAbierta] = useState<Solicitud | 'nueva' | null>(null)
  const [calificar, setCalificar] = useState<ObjetivoEvaluacion | null>(null)
  const hoy = hoyBogota()

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const datos = await leerTodo<Solicitud>((a, b) => supabase.from('solicitudes').select(SELECT_SOLICITUD)
        .order('fecha_solicitud', { ascending: false, nullsFirst: true }).order('id', { ascending: false }).range(a, b))
      setFilas(datos)
    } catch (e) {
      notify(`No se pudieron cargar las solicitudes: ${(e as Error).message}`, 'error')
    } finally {
      setCargando(false)
    }
  }, [notify])
  useEffect(() => { cargar() }, [cargar])

  const anios = useMemo(() => [...new Set(filas.map((s) => s.anio))].sort((a, b) => b - a), [filas])

  // Filtros generales (sin el indicador) → base para los conteos del panel lateral
  const base = useMemo(() => {
    const t = f.texto.trim().toLowerCase()
    return filas.filter((s) =>
      (!f.anio || String(s.anio) === f.anio) && (!f.mes || String(s.mes_entrega) === f.mes) &&
      (!f.proceso || s.proceso === f.proceso) && (!f.categoria || s.categoria === f.categoria) &&
      (!f.tipo || s.tipo_gestion === f.tipo) && (!f.proveedor || String(s.proveedor_id) === f.proveedor) &&
      (!t || [s.numero_solicitud, s.numero_oc, s.proveedor?.razon_social, s.proveedor?.nit, s.resumen_contenido, s.proceso]
        .some((v) => v?.toLowerCase().includes(t))))
  }, [filas, f])

  const reglas: Record<Exclude<Indicador, ''>, (s: Solicitud) => boolean> = useMemo(() => ({
    e1: (s) => !s.anulada && s.etapa === 1,
    e2: (s) => !s.anulada && s.etapa === 2,
    e3: (s) => !s.anulada && s.etapa === 3,
    atrasadas: (s) => !s.anulada && s.etapa === 2 && !!s.fecha_entrega_acordada_proveedor && s.fecha_entrega_acordada_proveedor < hoy,
    tarde: (s) => !s.anulada && s.etapa === 3 && (s.tiempo_entrega_solicitante ?? 0) > 0,
    sincalificar: (s) => !s.anulada && s.etapa === 3 && !s.evaluacion,
    anuladas: (s) => s.anulada,
  }), [hoy])

  const conteo = (k: Exclude<Indicador, ''>) => base.filter(reglas[k]).length
  const visibles = useMemo(() => (ind ? base.filter(reglas[ind]) : base), [base, ind, reglas])
  useEffect(() => { setPagina(1) }, [f, ind])
  const pag = visibles.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)

  const alternar = (k: Exclude<Indicador, ''>) => setInd((v) => (v === k ? '' : k))

  function alGuardar(s: Solicitud) {
    if (s.id < 0) { setFilas((p) => p.filter((x) => x.id !== -s.id)); setAbierta(null); return }
    setFilas((p) => (p.some((x) => x.id === s.id) ? p.map((x) => (x.id === s.id ? s : x)) : [s, ...p]))
    setAbierta(s)
  }

  const columnasExport = [
    { header: 'Año', key: 'anio', width: 7 }, { header: 'Mes entrega', key: 'mes', width: 11 }, { header: 'Empresa', key: 'empresa', width: 18 },
    { header: 'Sede', key: 'sede', width: 11 }, { header: 'Proceso solicitante', key: 'proceso', width: 30 }, { header: 'Categoría', key: 'categoria', width: 26 },
    { header: 'N° solicitud', key: 'numero_solicitud', width: 13 }, { header: 'Tiempo de gestión', key: 'tipo_gestion', width: 12 },
    { header: 'Tiempo esperado (días)', key: 'tiempo_esperado_dias', width: 10 }, { header: 'Fecha solicitud', key: 'fecha_solicitud', width: 12 },
    { header: 'Fecha pactada solicitante', key: 'fecha_pactada_solicitante', width: 12 }, { header: 'N° OC', key: 'numero_oc', width: 9 },
    { header: 'Valor compra', key: 'valor_compra', width: 15, tipo: 'moneda' as const }, { header: 'NIT', key: 'nit', width: 13 }, { header: 'Razón social', key: 'proveedor', width: 34 },
    { header: 'Fecha envío OC', key: 'fecha_envio_oc', width: 12 }, { header: 'Tiempo trámite (días)', key: 'tiempo_tramite_dias', width: 10 },
    { header: 'Fecha acordada proveedor', key: 'fecha_entrega_acordada_proveedor', width: 12 }, { header: 'Fecha entrega servicio', key: 'fecha_entrega_servicio', width: 12 },
    { header: 'Tiempo entrega solicitante', key: 'tiempo_entrega_solicitante', width: 10 }, { header: 'Oportunidad / observaciones', key: 'oportunidad_observaciones', width: 24 },
    { header: 'Resumen contenido', key: 'resumen_contenido', width: 40 }, { header: 'Estado', key: 'estado', width: 22 }, { header: 'Calificación', key: 'puntaje', width: 10 },
  ]
  const filasExport = () => visibles.map((s) => ({
    ...s, mes: MESES[s.mes_entrega - 1], nit: s.proveedor?.nit ?? '', proveedor: s.proveedor?.razon_social ?? '',
    fecha_solicitud: fechaCorta(s.fecha_solicitud), fecha_pactada_solicitante: fechaCorta(s.fecha_pactada_solicitante), fecha_envio_oc: fechaCorta(s.fecha_envio_oc),
    fecha_entrega_acordada_proveedor: fechaCorta(s.fecha_entrega_acordada_proveedor), fecha_entrega_servicio: fechaCorta(s.fecha_entrega_servicio),
    estado: estadoSolicitud(s).texto, puntaje: s.evaluacion?.puntaje ?? '',
  }))
  const textoFiltros = () => [f.anio && `Año ${f.anio}`, f.mes && MESES[Number(f.mes) - 1], f.proceso, f.categoria, f.tipo, ind && `Indicador: ${ind}`].filter(Boolean).join(' · ') || 'Todos los registros'

  return (
    <div>
      <PageHeader titulo="Solicitudes de compra" subtitulo="Formato CS-F-006 · Etapa 1 registro · Etapa 2 gestión con proveedor · Etapa 3 entrega real"
        contador={<ContadorCircular valor={visibles.length} etiqueta="solicitudes" de={filas.length} />}
        acciones={<>
          <Boton variante="secundario" onClick={() => exportarExcel('solicitudes_compra', 'Control de solicitudes de compra', textoFiltros(), columnasExport, filasExport())}><FileSpreadsheet size={15} /> Excel</Boton>
          <Boton variante="secundario" onClick={() => exportarPDF('solicitudes_compra', 'Control de solicitudes de compra', textoFiltros(),
            ['Mes', 'Proceso', 'Categoría', 'Tipo', 'OC', 'Proveedor', 'Valor', 'F. solicitud', 'F. pactada', 'F. entrega', 'T (días)', 'Estado'],
            visibles.map((s) => [MESES_CORTOS[s.mes_entrega - 1], s.proceso, s.categoria, s.tipo_gestion, s.numero_oc ?? '', s.proveedor?.razon_social ?? '', moneda(s.valor_compra),
              fechaCorta(s.fecha_solicitud), fechaCorta(s.fecha_pactada_solicitante), fechaCorta(s.fecha_entrega_servicio), s.tiempo_entrega_solicitante ?? '', estadoSolicitud(s).texto]))}><FileText size={15} /> PDF</Boton>
          <Boton onClick={() => setAbierta('nueva')}><Plus size={15} /> Nueva solicitud</Boton>
        </>} />

      <ConLateral lateral={<>
        <PanelIndicadores titulo="Etapas del proceso" accion={ind && <button onClick={() => setInd('')} className="text-xs text-brand-light hover:underline">Ver todas</button>} items={[
          { label: 'Etapa 1 · Por gestionar', hint: 'Sin OC enviada al proveedor', value: conteo('e1'), tono: 'blue', icono: ClipboardList, onClick: () => alternar('e1'), activo: ind === 'e1' },
          { label: 'Etapa 2 · Por recibir', hint: 'OC enviada, pendiente entrega', value: conteo('e2'), tono: 'purple', icono: Truck, onClick: () => alternar('e2'), activo: ind === 'e2' },
          { label: 'Etapa 3 · Entregadas', value: conteo('e3'), tono: 'green', icono: PackageCheck, onClick: () => alternar('e3'), activo: ind === 'e3' },
        ]} />
        <PanelIndicadores titulo="Atención" items={[
          { label: 'Proveedor atrasado', hint: 'Fecha acordada vencida sin entrega', value: conteo('atrasadas'), tono: 'red', icono: AlarmClock, onClick: () => alternar('atrasadas'), activo: ind === 'atrasadas' },
          { label: 'Entregadas fuera de tiempo', hint: 'Después de la fecha pactada', value: conteo('tarde'), tono: 'amber', icono: TimerOff, onClick: () => alternar('tarde'), activo: ind === 'tarde' },
          { label: 'Entregadas sin calificar', hint: 'Pendiente calificación del proveedor', value: conteo('sincalificar'), tono: 'teal', icono: Star, onClick: () => alternar('sincalificar'), activo: ind === 'sincalificar' },
          { label: 'Anuladas', value: conteo('anuladas'), tono: 'slate', icono: Ban, onClick: () => alternar('anuladas'), activo: ind === 'anuladas' },
        ]} />
      </>}>
        <FilterBar rejilla="grid grid-cols-2 gap-2 md:grid-cols-4 2xl:grid-cols-8" onLimpiar={() => { setF(filtrosIniciales); setInd('') }}>
          <div className="relative col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${CLASE_CAMPO} pl-8`} placeholder="OC, solicitud, proveedor, NIT…" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
          </div>
          <select className={`${CLASE_CAMPO}`} value={f.anio} onChange={(e) => setF({ ...f, anio: e.target.value })}>
            <option value="">Año</option>{anios.map((a) => <option key={a}>{a}</option>)}
          </select>
          <select className={`${CLASE_CAMPO}`} value={f.mes} onChange={(e) => setF({ ...f, mes: e.target.value })}>
            <option value="">Mes</option>{MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select className={CLASE_CAMPO} value={f.proceso} onChange={(e) => setF({ ...f, proceso: e.target.value })}>
            <option value="">Proceso solicitante</option>{catalogos.proceso.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select className={CLASE_CAMPO} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            <option value="">Categoría</option>{catalogos.categoria.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select className={CLASE_CAMPO} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
            <option value="">Tiempo de gestión</option>{catalogos.tiposGestion.map((p) => <option key={p.id}>{p.nombre}</option>)}
          </select>
          <select className={CLASE_CAMPO} value={f.proveedor} onChange={(e) => setF({ ...f, proveedor: e.target.value })}>
            <option value="">Proveedor</option>{catalogos.proveedores.map((p) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}
          </select>
        </FilterBar>
        <TableShell>
          <TableHead>
            <th>Mes</th><th>N° solicitud</th><th>Proceso · categoría</th><th>Gestión</th><th>OC</th><th>Proveedor</th>
            <th className="text-right">Valor</th><th>F. solicitud</th><th>F. pactada</th><th>F. entrega</th><th>Oportunidad</th><th>Etapa</th>
          </TableHead>
          <tbody>
            <FilasEstado cargando={cargando} vacio={!visibles.length} columnas={12}>
              {pag.map((s, i) => {
                const est = estadoSolicitud(s)
                const op = oportunidad(s.tiempo_entrega_solicitante)
                const atrasada = reglas.atrasadas(s)
                return (
                  <tr key={s.id} className={fondoEtapa(s, i)} onClick={() => setAbierta(s)}>
                    <td className="px-3 py-2 text-xs text-slate-500">{MESES_CORTOS[s.mes_entrega - 1]} {s.anio}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">{s.numero_solicitud ?? '—'}</td>
                    <td className="max-w-[220px] px-3 py-2">
                      <div className="truncate text-slate-800" title={s.proceso}>{s.proceso}</div>
                      <div className="truncate text-xs text-slate-500" title={s.categoria}>{s.categoria}</div>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <span className={s.tipo_gestion === 'Urgente' ? 'font-semibold text-rose-600' : 'text-slate-600'}>{s.tipo_gestion}</span>
                      <div className="text-slate-400">{s.tiempo_esperado_dias} d</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{s.numero_oc ?? '—'}</td>
                    <td className="max-w-[220px] px-3 py-2"><div className="truncate" title={s.proveedor?.razon_social}>{s.proveedor?.razon_social ?? '—'}</div>
                      {s.proveedor && <div className="text-xs text-slate-400">NIT {s.proveedor.nit}</div>}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{moneda(s.valor_compra)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{fechaCorta(s.fecha_solicitud)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{fechaCorta(s.fecha_pactada_solicitante)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{s.fecha_entrega_servicio ? fechaCorta(s.fecha_entrega_servicio)
                      : atrasada ? <span className="font-semibold text-rose-600">Vencida {fechaCorta(s.fecha_entrega_acordada_proveedor)}</span> : '—'}</td>
                    <td className="px-3 py-2">{op ? <Badge className={op.clase}>{op.texto}</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                    <td className="px-3 py-2">
                      <Badge className={est.clase}>{est.texto}</Badge>
                      {s.evaluacion?.puntaje != null && <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500"><Star size={10} className="text-amber-500" /> {puntajeTxt(s.evaluacion.puntaje)}</div>}
                    </td>
                  </tr>
                )
              })}
            </FilasEstado>
          </tbody>
        </TableShell>
        <Paginador pagina={pagina} total={visibles.length} porPagina={POR_PAGINA} onCambiar={setPagina} />
        {!cargando && !filas.length && (
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-500"><Layers size={14} /> Aún no hay solicitudes registradas.</div>
        )}
      </ConLateral>

      <SolicitudForm solicitud={abierta} catalogos={catalogos} onClose={() => setAbierta(null)} onGuardado={alGuardar}
        onCalificar={esCoordinador(perfil) ? (s) => setCalificar({ tipo: 'solicitud', solicitud: s }) : undefined} />
      <EvaluacionForm objetivo={calificar} proveedores={catalogos.proveedores} onClose={() => setCalificar(null)}
        onGuardado={async () => {
          setCalificar(null)
          if (abierta && abierta !== 'nueva') {
            const { data } = await supabase.from('solicitudes').select(SELECT_SOLICITUD).eq('id', abierta.id).single()
            if (data) { const s = data as Solicitud; setFilas((p) => p.map((x) => (x.id === s.id ? s : x))); setAbierta(s) }
          }
        }} />
    </div>
  )
}

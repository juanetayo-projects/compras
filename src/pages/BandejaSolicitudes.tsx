import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search, Inbox, CheckCircle2, Undo2, XCircle, FileText, Truck, PackageCheck, ThumbsUp, Ban, Hourglass, FileSpreadsheet, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esAdmin, esCompras } from '../lib/authContext'
import { leerTodo, useCatalogos } from '../hooks/useCatalogos'
import { fechaCorta, moneda } from '../lib/formato'
import { exportarExcel } from '../lib/exportar'
import { ESTADOS, SELECT_REQ, SELECT_REQ_BASICO, nAdjuntos, semaforo, valorCotizado, valorEstimado, type EstadoReq, type Requerimiento } from '../lib/fase2'
import {
  Badge, Boton, CLASE_CAMPO, ConLateral, ContadorCircular, FilasEstado, FilterBar, PageHeader, Paginador, PanelIndicadores, TableHead, TableShell, filaZebra, type IndicadorItem,
} from '../components/ui'
import RequerimientoForm from '../components/RequerimientoForm'
import RequerimientoDetalle from '../components/RequerimientoDetalle'

export type ModoBandeja = 'mias' | 'aprobar' | 'compras'
const POR_PAGINA = 40

const TITULOS: Record<ModoBandeja, { titulo: string; sub: string }> = {
  mias: { titulo: 'Mis solicitudes de compra', sub: 'Cree solicitudes, siga su estado y confirme la recepción' },
  aprobar: { titulo: 'Aprobación de solicitudes', sub: 'Solicitudes de sus procesos pendientes de aprobación' },
  compras: { titulo: 'Gestión de solicitudes', sub: 'Cotización, orden de compra y recepción de las solicitudes aprobadas' },
}

// Grupos de estados para el panel lateral de cada bandeja
const GRUPOS: Record<ModoBandeja, { clave: string; label: string; estados: EstadoReq[]; icono: IndicadorItem['icono']; tono: IndicadorItem['tono'] }[]> = {
  mias: [
    { clave: 'proceso', label: 'En proceso', estados: ['pendiente_aprobacion', 'aprobada', 'en_cotizacion', 'oc_emitida', 'recibida_parcial'], icono: Hourglass, tono: 'blue' },
    { clave: 'devuelta', label: 'Devueltas para ajustes', estados: ['devuelta'], icono: Undo2, tono: 'amber' },
    { clave: 'recibida', label: 'Por confirmar recepción', estados: ['recibida'], icono: ThumbsUp, tono: 'teal' },
    { clave: 'cerrada', label: 'Cerradas', estados: ['cerrada'], icono: CheckCircle2, tono: 'green' },
    { clave: 'otras', label: 'Rechazadas / anuladas', estados: ['rechazada', 'anulada'], icono: XCircle, tono: 'slate' },
  ],
  aprobar: [
    { clave: 'pend', label: 'Pendientes de aprobar', estados: ['pendiente_aprobacion'], icono: Inbox, tono: 'blue' },
    { clave: 'aprob', label: 'Aprobadas (en curso)', estados: ['aprobada', 'en_cotizacion', 'oc_emitida', 'recibida_parcial', 'recibida'], icono: ShieldCheck, tono: 'green' },
    { clave: 'dev', label: 'Devueltas', estados: ['devuelta'], icono: Undo2, tono: 'amber' },
    { clave: 'rech', label: 'Rechazadas', estados: ['rechazada'], icono: XCircle, tono: 'red' },
    { clave: 'cerr', label: 'Cerradas', estados: ['cerrada'], icono: CheckCircle2, tono: 'slate' },
  ],
  compras: [
    { clave: 'cotizar', label: 'Por cotizar', estados: ['aprobada'], icono: FileText, tono: 'blue' },
    { clave: 'oc', label: 'Por emitir OC', estados: ['en_cotizacion'], icono: Truck, tono: 'purple' },
    { clave: 'recibir', label: 'Por recibir', estados: ['oc_emitida', 'recibida_parcial'], icono: PackageCheck, tono: 'teal' },
    { clave: 'confirmar', label: 'Esperando confirmación', estados: ['recibida'], icono: ThumbsUp, tono: 'amber' },
    { clave: 'aprobacion', label: 'En aprobación', estados: ['pendiente_aprobacion', 'devuelta'], icono: Hourglass, tono: 'slate' },
    { clave: 'cerrada', label: 'Cerradas', estados: ['cerrada'], icono: CheckCircle2, tono: 'green' },
    { clave: 'anulada', label: 'Rechazadas / anuladas', estados: ['rechazada', 'anulada'], icono: Ban, tono: 'red' },
  ],
}

export default function BandejaSolicitudes({ modo }: { modo: ModoBandeja }) {
  const catalogos = useCatalogos()
  const { perfil } = useAuth()
  const { notify } = useAlert()
  const compras = esCompras(perfil)
  const [filas, setFilas] = useState<Requerimiento[]>([])
  const [misProcesos, setMisProcesos] = useState<string[]>([])
  const [cargando, setCargando] = useState(true)
  const [grupo, setGrupo] = useState(GRUPOS[modo][0].clave)
  const [f, setF] = useState({ texto: '', proceso: '', urgencia: '' })
  const [pagina, setPagina] = useState(1)
  const [nueva, setNueva] = useState(false)
  const [corregir, setCorregir] = useState<Requerimiento | null>(null)
  const [verId, setVerId] = useState<number | null>(null)

  const cargar = useCallback(async () => {
    if (!perfil) return
    setCargando(true)
    try {
      const sel = compras ? SELECT_REQ : SELECT_REQ_BASICO
      const datos = await leerTodo<Requerimiento>((a, b) => {
        let q = supabase.from('requerimientos').select(sel).order('fecha', { ascending: false })
        if (modo === 'mias') q = q.eq('solicitante_id', perfil.id)
        return q.range(a, b)
      })
      const { data: ap } = await supabase.from('aprobadores_procesos').select('proceso').eq('perfil_id', perfil.id)
      const procesos = (ap ?? []).map((x) => x.proceso)
      setMisProcesos(procesos)
      setFilas(modo === 'aprobar' && !esAdmin(perfil) ? datos.filter((r) => procesos.includes(r.proceso)) : datos)
    } catch (e) {
      notify(`No se pudieron cargar las solicitudes: ${(e as Error).message}`, 'error')
    } finally {
      setCargando(false)
    }
  }, [perfil, compras, modo, notify])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setGrupo(GRUPOS[modo][0].clave) }, [modo])
  useEffect(() => { setPagina(1) }, [grupo, f])

  const puedeAprobar = useCallback((proceso: string) => esAdmin(perfil) || (!!perfil?.puede_aprobar && misProcesos.includes(proceso)), [perfil, misProcesos])
  const diasMeta = (u: string) => catalogos.tiposGestion.find((t) => t.nombre === u)?.dias_esperados

  const t = f.texto.trim().toLowerCase()
  const base = useMemo(() => filas.filter((r) => (!f.proceso || r.proceso === f.proceso) && (!f.urgencia || r.urgencia === f.urgencia) &&
    (!t || [r.consecutivo, r.justificacion, r.solicitante?.nombre, r.oc?.numero_oc, r.cotizacion?.proveedor?.razon_social, ...(r.items ?? []).map((i) => i.descripcion)]
      .some((v) => v?.toLowerCase().includes(t)))), [filas, f, t])
  const grupoActual = GRUPOS[modo].find((g) => g.clave === grupo) ?? GRUPOS[modo][0]
  const visibles = base.filter((r) => grupoActual.estados.includes(r.estado))

  return (
    <div>
      <PageHeader titulo={TITULOS[modo].titulo} subtitulo={TITULOS[modo].sub}
        contador={<ContadorCircular valor={visibles.length} etiqueta={grupoActual.label.toLowerCase().slice(0, 16)} de={base.length} />}
        acciones={<>
          <Boton variante="secundario" onClick={() => exportarExcel(`solicitudes_${modo}`, TITULOS[modo].titulo, `${grupoActual.label}${f.proceso ? ` · ${f.proceso}` : ''}`,
            [{ header: 'Consecutivo', key: 'consecutivo', width: 14 }, { header: 'Fecha', key: 'fechaTxt', width: 12 }, { header: 'Solicitante', key: 'sol', width: 26 },
              { header: 'Proceso', key: 'proceso', width: 30 }, { header: 'Categoría', key: 'categoria', width: 24 }, { header: 'Urgencia', key: 'urgencia', width: 12 },
              { header: 'Ítems', key: 'nItems', width: 7, tipo: 'numero' }, { header: 'Valor estimado', key: 'vEst', width: 15, tipo: 'moneda' },
              { header: 'Valor cotizado', key: 'vCot', width: 15, tipo: 'moneda' }, { header: 'OC', key: 'oc', width: 10 }, { header: 'Estado', key: 'est', width: 24 }],
            visibles.map((r) => ({ ...r, fechaTxt: fechaCorta(r.fecha.slice(0, 10)), sol: r.solicitante?.nombre, nItems: r.items?.length ?? 0, vEst: valorEstimado(r), vCot: valorCotizado(r) || null, oc: r.oc?.numero_oc ?? '', est: ESTADOS[r.estado].texto })))}>
            <FileSpreadsheet size={15} /> Excel
          </Boton>
          {modo === 'mias' && <Boton onClick={() => setNueva(true)}><Plus size={15} /> Nueva solicitud</Boton>}
        </>} />

      <ConLateral lateral={
        <PanelIndicadores titulo="Estado de las solicitudes" items={GRUPOS[modo].map((g) => ({
          label: g.label, value: base.filter((r) => g.estados.includes(r.estado)).length, tono: g.tono, icono: g.icono, onClick: () => setGrupo(g.clave), activo: grupo === g.clave,
        }))} />
      }>
        <FilterBar onLimpiar={() => setF({ texto: '', proceso: '', urgencia: '' })}>
          <div className="relative" style={{ flexGrow: 2 }}>
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${CLASE_CAMPO} pl-8`} placeholder="Consecutivo, ítem, solicitante, OC, proveedor…" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
          </div>
          {modo !== 'mias' && (
            <select className={CLASE_CAMPO} value={f.proceso} onChange={(e) => setF({ ...f, proceso: e.target.value })}>
              <option value="">Proceso</option>{[...new Set(filas.map((r) => r.proceso))].sort().map((p) => <option key={p}>{p}</option>)}
            </select>
          )}
          <select className={CLASE_CAMPO} value={f.urgencia} onChange={(e) => setF({ ...f, urgencia: e.target.value })}>
            <option value="">Urgencia</option>{catalogos.tiposGestion.map((u) => <option key={u.id}>{u.nombre}</option>)}
          </select>
        </FilterBar>

        <TableShell>
          <TableHead>
            <th>Consecutivo</th><th>Fecha</th>{modo !== 'mias' && <th>Solicitante · proceso</th>}<th>Ítems</th><th>Urgencia</th>
            <th className="text-right">Valor</th><th>Estado</th><th>Tiempo meta</th>
          </TableHead>
          <tbody>
            <FilasEstado cargando={cargando} vacio={!visibles.length} columnas={8}
              textoVacio={modo === 'mias' && !filas.length ? 'Aún no tiene solicitudes. Use «Nueva solicitud» para crear la primera.' : 'Sin solicitudes en este grupo'}>
              {visibles.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((r, i) => {
                const est = ESTADOS[r.estado]
                const activa = !['cerrada', 'anulada', 'rechazada'].includes(r.estado)
                const sem = activa ? semaforo(r.estado === 'pendiente_aprobacion' || r.estado === 'devuelta' ? r.fecha : r.aprobado_at ?? r.fecha, diasMeta(r.urgencia)) : null
                const items = r.items ?? []
                return (
                  <tr key={r.id} className={filaZebra(i, true)} onClick={() => setVerId(r.id)}>
                    <td className="px-3 py-2 font-mono text-xs font-semibold text-brand">{r.consecutivo}
                      {nAdjuntos(r) > 0 && <div title={`${nAdjuntos(r)} documento(s) soporte`} className="mt-0.5 font-sans text-[11px] font-normal text-slate-500">📎 {nAdjuntos(r)}</div>}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{fechaCorta(r.fecha.slice(0, 10))}</td>
                    {modo !== 'mias' && <td className="max-w-[220px] px-3 py-2"><div className="truncate">{r.solicitante?.nombre}</div><div className="truncate text-xs text-slate-500">{r.proceso}</div></td>}
                    <td className="max-w-[260px] px-3 py-2"><div className="truncate text-slate-800" title={items.map((x) => x.descripcion).join(', ')}>{items[0]?.descripcion}{items.length > 1 && <span className="text-slate-400"> +{items.length - 1}</span>}</div>
                      <div className="truncate text-xs text-slate-500">{r.categoria}</div></td>
                    <td className="px-3 py-2 text-xs"><span className={r.urgencia === 'Urgente' || r.urgencia === 'Emergente' ? 'font-semibold text-rose-600' : ''}>{r.urgencia}</span></td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-xs tabular-nums">{moneda(valorCotizado(r) || valorEstimado(r))}<div className="text-[10px] text-slate-400">{valorCotizado(r) ? 'cotizado' : 'estimado'}</div></td>
                    <td className="px-3 py-2"><Badge className={est.clase}>{est.texto}</Badge>{r.oc?.numero_oc && <div className="mt-0.5 text-[11px] text-slate-500">OC {r.oc.numero_oc}</div>}</td>
                    <td className="px-3 py-2">{sem ? <Badge className={sem.clase}>{sem.texto}</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                  </tr>
                )
              })}
            </FilasEstado>
          </tbody>
        </TableShell>
        <Paginador pagina={pagina} total={visibles.length} porPagina={POR_PAGINA} onCambiar={setPagina} />
        <p className="mt-2 text-[11px] text-slate-500">Tiempo meta según la urgencia (Catálogos → Tiempos de gestión): se cuenta desde la creación mientras está en aprobación y desde la aprobación en adelante.</p>
      </ConLateral>

      <RequerimientoForm abierto={nueva || !!corregir} editar={corregir} catalogos={catalogos}
        onClose={() => { setNueva(false); setCorregir(null) }}
        onGuardado={(id) => { setNueva(false); setCorregir(null); cargar(); setVerId(id) }} />
      {verId && <RequerimientoDetalle id={verId} puedeAprobar={puedeAprobar} catalogos={catalogos}
        onClose={() => setVerId(null)} onCambio={cargar} onCorregir={(r) => { setVerId(null); setCorregir(r) }} />}
    </div>
  )
}

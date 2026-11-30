import { useCallback, useEffect, useMemo, useState } from 'react'
import { Star, ClipboardCheck, CheckCircle2, AlertTriangle, XCircle, Plus, FileSpreadsheet, Search, Clock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esCoordinador } from '../lib/authContext'
import { leerTodo, useCatalogos } from '../hooks/useCatalogos'
import { COLOR_CATEGORIA, CRITERIOS, categoriaDe } from '../lib/constantes'
import { diasDesde, fechaCorta, moneda, puntajeTxt } from '../lib/formato'
import { exportarExcel } from '../lib/exportar'
import { SELECT_SOLICITUD, type Evaluacion, type Solicitud } from '../lib/tipos'
import {
  Badge, Boton, CLASE_CAMPO, ConLateral, ContadorCircular, FilasEstado, FilterBar, PageHeader, Paginador, PanelIndicadores, TableHead, TableShell, Tabs, filaZebra,
} from '../components/ui'
import EvaluacionForm, { type ObjetivoEvaluacion } from '../components/EvaluacionForm'
import CalificarPorOC from '../components/CalificarPorOC'

type Vista = 'pendientes' | 'registradas'
const POR_PAGINA = 50

export default function Calificaciones() {
  const catalogos = useCatalogos()
  const { perfil } = useAuth()
  const { notify } = useAlert()
  const puedeCalificar = esCoordinador(perfil)
  const [vista, setVista] = useState<Vista>('pendientes')
  const [pendientes, setPendientes] = useState<Solicitud[]>([])
  const [evals, setEvals] = useState<Evaluacion[]>([])
  const [cargando, setCargando] = useState(true)
  const [objetivo, setObjetivo] = useState<ObjetivoEvaluacion | null>(null)
  const [porOC, setPorOC] = useState(false)
  const [f, setF] = useState({ texto: '', anio: '', semestre: '', categoria: '' })
  const [pagina, setPagina] = useState(1)

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const [p, e] = await Promise.all([
        leerTodo<Solicitud>((a, b) => supabase.from('solicitudes').select(SELECT_SOLICITUD).eq('etapa', 3).eq('anulada', false)
          .order('fecha_entrega_servicio', { ascending: false }).range(a, b)),
        leerTodo<Evaluacion>((a, b) => supabase.from('evaluaciones')
          .select('*, proveedor:proveedores(id, nit, razon_social), solicitud:solicitudes(id, proceso, categoria, numero_solicitud)')
          .order('fecha_recibido', { ascending: false, nullsFirst: false }).range(a, b)),
      ])
      setPendientes(p.filter((s) => !s.evaluacion))
      setEvals(e)
    } catch (err) {
      notify(`No se pudieron cargar las calificaciones: ${(err as Error).message}`, 'error')
    } finally {
      setCargando(false)
    }
  }, [notify])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setPagina(1) }, [vista, f])

  const anios = useMemo(() => [...new Set(evals.map((e) => e.fecha_recibido?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse(), [evals])
  const t = f.texto.trim().toLowerCase()

  const evalsFiltradas = useMemo(() => evals.filter((e) => {
    const sem = e.fecha_recibido ? (Number(e.fecha_recibido.slice(5, 7)) <= 6 ? '1' : '2') : ''
    return (!f.anio || e.fecha_recibido?.startsWith(f.anio)) && (!f.semestre || sem === f.semestre) &&
      (!f.categoria || categoriaDe(e.puntaje) === f.categoria) &&
      (!t || [e.numero_oc, e.proveedor?.razon_social, e.proveedor?.nit, e.numero_factura].some((v) => v?.toLowerCase().includes(t)))
  }), [evals, f, t])
  const pendFiltradas = useMemo(() => pendientes.filter((s) =>
    (!f.anio || String(s.anio) === f.anio) &&
    (!t || [s.numero_oc, s.proveedor?.razon_social, s.proveedor?.nit, s.numero_solicitud].some((v) => v?.toLowerCase().includes(t)))), [pendientes, f, t])

  const porCat = (c: string) => evalsFiltradas.filter((e) => categoriaDe(e.puntaje) === c).length
  const promedio = evalsFiltradas.length ? evalsFiltradas.reduce((s, e) => s + (e.puntaje ?? 0), 0) / evalsFiltradas.filter((e) => e.puntaje != null).length : null
  const lista = vista === 'pendientes' ? pendFiltradas : evalsFiltradas

  return (
    <div>
      <PageHeader titulo="Calificación de proveedores por orden de compra" subtitulo="Seis criterios ponderados · RED-GCS-F-012"
        contador={<ContadorCircular valor={lista.length} etiqueta={vista === 'pendientes' ? 'por calificar' : 'calificadas'} />}
        acciones={<>
          <Boton variante="secundario" onClick={() => exportarExcel('calificaciones_proveedores', 'Seguimiento de proveedores — calificación por OC', [f.anio && `Año ${f.anio}`, f.semestre && `Semestre ${f.semestre}`].filter(Boolean).join(' · ') || 'Todas',
            [{ header: 'N° OC', key: 'numero_oc', width: 9 }, { header: 'NIT', key: 'nit', width: 13 }, { header: 'Razón social', key: 'proveedor', width: 36 },
              { header: 'Fecha acuerdo', key: 'fa', width: 12 }, { header: 'Fecha recibido', key: 'fr', width: 12 }, { header: 'Tiempo entrega', key: 'tiempo_entrega_dias', width: 9 },
              { header: 'Factura', key: 'numero_factura', width: 13 }, { header: 'Valor factura', key: 'valor_factura', width: 15, tipo: 'moneda' as const },
              ...CRITERIOS.map((c, i) => ({ header: `${i + 1}. ${c.titulo}`, key: c.clave, width: 12 })),
              { header: 'Calificación', key: 'puntaje', width: 10 }, { header: 'Categoría', key: 'cat', width: 13 }, { header: 'Observaciones', key: 'observaciones', width: 40 }],
            evalsFiltradas.map((e) => ({ ...e, nit: e.proveedor?.nit, proveedor: e.proveedor?.razon_social, fa: fechaCorta(e.fecha_acuerdo), fr: fechaCorta(e.fecha_recibido), cat: categoriaDe(e.puntaje) })))}>
            <FileSpreadsheet size={15} /> Excel
          </Boton>
          {puedeCalificar && <Boton onClick={() => setPorOC(true)}><Plus size={15} /> Calificar por N° de OC</Boton>}
        </>} />

      <Tabs value={vista} onChange={setVista} tabs={[
        { value: 'pendientes', label: 'Entregas pendientes de calificar', badge: pendientes.length },
        { value: 'registradas', label: 'Calificaciones registradas' },
      ]} />

      <ConLateral lateral={<>
        <PanelIndicadores titulo="Resultado de las calificaciones" items={[
          { label: 'Promedio', hint: 'Sobre 3,00', value: puntajeTxt(promedio), tono: 'blue', icono: Star },
          { label: 'Cumple', hint: '2,50 – 3,00', value: porCat('Cumple'), tono: 'green', icono: CheckCircle2, onClick: () => { setVista('registradas'); setF({ ...f, categoria: f.categoria === 'Cumple' ? '' : 'Cumple' }) }, activo: f.categoria === 'Cumple' },
          { label: 'Debe mejorar', hint: '2,00 – 2,49', value: porCat('Debe mejorar'), tono: 'amber', icono: AlertTriangle, onClick: () => { setVista('registradas'); setF({ ...f, categoria: f.categoria === 'Debe mejorar' ? '' : 'Debe mejorar' }) }, activo: f.categoria === 'Debe mejorar' },
          { label: 'No cumple', hint: '1,00 – 1,99', value: porCat('No cumple'), tono: 'red', icono: XCircle, onClick: () => { setVista('registradas'); setF({ ...f, categoria: f.categoria === 'No cumple' ? '' : 'No cumple' }) }, activo: f.categoria === 'No cumple' },
          { label: 'Pendientes de calificar', value: pendientes.length, tono: 'teal', icono: ClipboardCheck, onClick: () => setVista('pendientes'), activo: vista === 'pendientes' },
        ]} />
        {!puedeCalificar && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Solo el coordinador de compras o el administrador pueden registrar calificaciones.</p>}
      </>}>
        <FilterBar onLimpiar={() => setF({ texto: '', anio: '', semestre: '', categoria: '' })}>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${CLASE_CAMPO} pl-8`} placeholder="OC, proveedor, NIT, factura…" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
          </div>
          <select className={`${CLASE_CAMPO}`} value={f.anio} onChange={(e) => setF({ ...f, anio: e.target.value })}>
            <option value="">Año</option>{anios.map((a) => <option key={a}>{a}</option>)}
          </select>
          <select className={`${CLASE_CAMPO}`} value={f.semestre} onChange={(e) => setF({ ...f, semestre: e.target.value })}>
            <option value="">Semestre</option><option value="1">I (ene–jun)</option><option value="2">II (jul–dic)</option>
          </select>
        </FilterBar>
        {vista === 'pendientes' ? (
          <>
            <TableShell>
              <TableHead><th>OC</th><th>Proveedor</th><th>Proceso</th><th className="text-right">Valor</th><th>F. acordada</th><th>F. entrega</th><th>Cumplimiento</th><th>Espera</th><th /></TableHead>
              <tbody>
                <FilasEstado cargando={cargando} vacio={!pendFiltradas.length} columnas={9} textoVacio="✓ Todas las entregas están calificadas">
                  {pendFiltradas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((s, i) => {
                    const r = s.dias_retraso_proveedor
                    return (
                      <tr key={s.id} className={filaZebra(i, puedeCalificar)} onClick={() => puedeCalificar && setObjetivo({ tipo: 'solicitud', solicitud: s })}>
                        <td className="px-3 py-2 font-mono text-xs">{s.numero_oc}</td>
                        <td className="max-w-[260px] px-3 py-2"><div className="truncate">{s.proveedor?.razon_social}</div><div className="text-xs text-slate-400">NIT {s.proveedor?.nit}</div></td>
                        <td className="max-w-[200px] truncate px-3 py-2 text-xs text-slate-600">{s.proceso}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{moneda(s.valor_compra)}</td>
                        <td className="px-3 py-2 text-xs">{fechaCorta(s.fecha_entrega_acordada_proveedor)}</td>
                        <td className="px-3 py-2 text-xs">{fechaCorta(s.fecha_entrega_servicio)}</td>
                        <td className="px-3 py-2">{r === null ? '—' : <Badge className={r <= 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : r <= 2 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200'}>{r <= 0 ? 'A tiempo' : `${r} d tarde`}</Badge>}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500"><Clock size={11} className="mr-1 inline" />{diasDesde(s.fecha_entrega_servicio)} d</td>
                        <td className="px-3 py-2 text-right">{puedeCalificar && <span className="inline-flex items-center gap-1 rounded-lg bg-acento-claro px-2 py-1 text-xs font-medium text-acento"><Star size={12} /> Calificar</span>}</td>
                      </tr>
                    )
                  })}
                </FilasEstado>
              </tbody>
            </TableShell>
            <Paginador pagina={pagina} total={pendFiltradas.length} porPagina={POR_PAGINA} onCambiar={setPagina} />
          </>
        ) : (
          <>
            <TableShell>
              <TableHead><th>OC</th><th>Proveedor</th><th>F. recibido</th><th className="text-right">Valor</th>{CRITERIOS.map((c, i) => <th key={c.clave} title={c.titulo} className="text-center">C{i + 1}</th>)}<th className="text-center">Puntaje</th><th>Categoría</th></TableHead>
              <tbody>
                <FilasEstado cargando={cargando} vacio={!evalsFiltradas.length} columnas={12}>
                  {evalsFiltradas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((e, i) => {
                    const cat = categoriaDe(e.puntaje)
                    return (
                      <tr key={e.id} className={filaZebra(i, puedeCalificar)} onClick={() => puedeCalificar && setObjetivo({ tipo: 'evaluacion', evaluacion: e })}>
                        <td className="px-3 py-2 font-mono text-xs">{e.numero_oc ?? '—'}</td>
                        <td className="max-w-[260px] px-3 py-2"><div className="truncate">{e.proveedor?.razon_social}</div><div className="text-xs text-slate-400">NIT {e.proveedor?.nit}{e.origen === 'excel' && ' · histórico'}</div></td>
                        <td className="px-3 py-2 text-xs">{fechaCorta(e.fecha_recibido)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{moneda(e.valor_factura)}</td>
                        {CRITERIOS.map((c) => {
                          const v = e[c.clave]
                          return <td key={c.clave} className={`px-2 py-2 text-center text-xs font-semibold ${v === 3 ? 'text-emerald-600' : v === 2 ? 'text-amber-600' : 'text-rose-600'}`}>{v ?? '—'}</td>
                        })}
                        <td className="px-3 py-2 text-center font-bold tabular-nums">{puntajeTxt(e.puntaje)}</td>
                        <td className="px-3 py-2">{cat && <Badge className={COLOR_CATEGORIA[cat].badge}>{cat}</Badge>}</td>
                      </tr>
                    )
                  })}
                </FilasEstado>
              </tbody>
            </TableShell>
            <Paginador pagina={pagina} total={evalsFiltradas.length} porPagina={POR_PAGINA} onCambiar={setPagina} />
          </>
        )}
      </ConLateral>

      <CalificarPorOC open={porOC} onClose={() => setPorOC(false)} onElegir={(o) => { setPorOC(false); setObjetivo(o) }} />
      <EvaluacionForm objetivo={objetivo} proveedores={catalogos.proveedores} onClose={() => setObjetivo(null)} onGuardado={() => { setObjetivo(null); cargar() }} />
    </div>
  )
}

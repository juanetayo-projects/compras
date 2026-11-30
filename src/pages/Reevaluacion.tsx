import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, Send, MailX, FileCheck2, FileSpreadsheet, Search, Building2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esCoordinador } from '../lib/authContext'
import { useCatalogos, type Proveedor } from '../hooks/useCatalogos'
import { COLOR_CATEGORIA, CRITERIOS } from '../lib/constantes'
import { hoyBogota } from '../lib/fechas'
import { moneda, puntajeTxt } from '../lib/formato'
import { exportarExcel } from '../lib/exportar'
import type { Consolidado, Reevaluacion as Reev } from '../lib/tipos'
import {
  Badge, Boton, CLASE_CAMPO, ConLateral, ContadorCircular, FilasEstado, FilterBar, PageHeader, PanelIndicadores, Segmentado, TableHead, TableShell, filaZebra,
} from '../components/ui'
import CartaReevaluacion, { type FilaReev } from '../components/CartaReevaluacion'
import OcDelSemestre from '../components/OcDelSemestre'

export default function Reevaluacion() {
  const { proveedores } = useCatalogos()
  const { perfil } = useAuth()
  const { notify } = useAlert()
  const hoy = hoyBogota()
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)))
  const [semestre, setSemestre] = useState<1 | 2>(Number(hoy.slice(5, 7)) <= 6 ? 1 : 2)
  const [periodos, setPeriodos] = useState<{ anio: number; semestre: number }[]>([])
  const [cons, setCons] = useState<Consolidado[]>([])
  const [reevs, setReevs] = useState<Reev[]>([])
  const [cargando, setCargando] = useState(true)
  const [filtro, setFiltro] = useState<'' | 'Cumple' | 'Debe mejorar' | 'No cumple' | 'enviadas' | 'pendientes' | 'sincorreo'>('')
  const [texto, setTexto] = useState('')
  const [abierta, setAbierta] = useState<FilaReev | null>(null)
  const [verOc, setVerOc] = useState<FilaReev | null>(null)

  useEffect(() => {
    supabase.from('v_consolidado_semestral').select('anio, semestre').then(({ data }) => {
      const unicos = new Map<string, { anio: number; semestre: number }>()
      for (const p of data ?? []) unicos.set(`${p.anio}-${p.semestre}`, p)
      setPeriodos([...unicos.values()].sort((a, b) => b.anio - a.anio || b.semestre - a.semestre))
    })
  }, [])

  const cargar = useCallback(async () => {
    setCargando(true)
    const [c, r] = await Promise.all([
      supabase.from('v_consolidado_semestral').select('*').eq('anio', anio).eq('semestre', semestre).order('puntaje'),
      supabase.from('reevaluaciones').select('*').eq('anio', anio).eq('semestre', semestre),
    ])
    if (c.error) notify(`No se pudo cargar el consolidado: ${c.error.message}`, 'error')
    setCons((c.data ?? []) as Consolidado[])
    setReevs((r.data ?? []) as Reev[])
    setCargando(false)
  }, [anio, semestre, notify])
  useEffect(() => { cargar() }, [cargar])

  const provPorId = useMemo(() => new Map(proveedores.map((p) => [p.id, p])), [proveedores])
  const reevPorProv = useMemo(() => new Map(reevs.map((r) => [r.proveedor_id, r])), [reevs])

  const filas: FilaReev[] = useMemo(() => cons.map((c) => ({
    cons: c, proveedor: provPorId.get(c.proveedor_id) as Proveedor | undefined, reev: reevPorProv.get(c.proveedor_id) ?? null,
  })).filter((f) => f.proveedor), [cons, provPorId, reevPorProv])

  const regla = (f: FilaReev, k: typeof filtro) => {
    switch (k) {
      case 'Cumple': case 'Debe mejorar': case 'No cumple': return f.cons.categoria === k
      case 'enviadas': return f.reev?.estado === 'enviada'
      case 'pendientes': return f.reev?.estado !== 'enviada'
      case 'sincorreo': return !f.proveedor?.correo
      default: return true
    }
  }
  const t = texto.trim().toLowerCase()
  const visibles = filas.filter((f) => regla(f, filtro) && (!t || `${f.proveedor?.razon_social} ${f.proveedor?.nit}`.toLowerCase().includes(t)))
  const n = (k: typeof filtro) => filas.filter((f) => regla(f, k)).length
  const alternar = (k: typeof filtro) => setFiltro((v) => (v === k ? '' : k))

  const opcionesAnio = useMemo(() => {
    const s = new Set(periodos.map((p) => p.anio)); s.add(Number(hoy.slice(0, 4)))
    return [...s].sort((a, b) => b - a).slice(0, 5).map((a) => ({ v: a, l: String(a) }))
  }, [periodos, hoy])

  return (
    <div>
      <PageHeader titulo="Reevaluación semestral de proveedores" subtitulo="Promedio de las OC calificadas en el semestre · carta RED-GCS-F-014"
        contador={<ContadorCircular valor={visibles.length} etiqueta="proveedores" de={filas.length} />}
        acciones={<>
          <Segmentado opciones={opcionesAnio} valor={anio} onChange={setAnio} />
          <Segmentado opciones={[{ v: 1 as const, l: 'Semestre I' }, { v: 2 as const, l: 'Semestre II' }]} valor={semestre} onChange={setSemestre} />
          <Boton variante="secundario" onClick={() => exportarExcel(`reevaluacion_${anio}_S${semestre}`, `Reevaluación de proveedores ${anio} — semestre ${semestre}`, 'Promedio de calificaciones por OC',
            [{ header: 'NIT', key: 'nit', width: 13 }, { header: 'Razón social', key: 'rs', width: 40 }, { header: 'OC calificadas', key: 'n', width: 9 },
              ...CRITERIOS.map((c, i) => ({ header: `${i + 1}. ${c.titulo}`, key: c.corto, width: 12 })),
              { header: 'Calificación', key: 'puntaje', width: 10 }, { header: 'Categoría', key: 'categoria', width: 13 }, { header: 'Valor', key: 'valor', width: 15, tipo: 'moneda' as const },
              { header: 'Correo', key: 'correo', width: 30 }, { header: 'Carta', key: 'estado', width: 10 }],
            visibles.map((f) => ({ ...f.cons, nit: f.proveedor?.nit, rs: f.proveedor?.razon_social, n: f.cons.n_evaluaciones, valor: f.cons.valor_total, correo: f.proveedor?.correo, estado: f.reev?.estado === 'enviada' ? 'Enviada' : 'Pendiente' })),
            visibles.map((f) => (f.cons.categoria === 'No cumple' ? 'FFFDE2E2' : f.cons.categoria === 'Debe mejorar' ? 'FFFEF3C7' : undefined)))}>
            <FileSpreadsheet size={15} /> Excel
          </Boton>
        </>} />

      <ConLateral lateral={<>
        <PanelIndicadores titulo={`Categoría · ${anio}-S${semestre}`} accion={filtro && <button onClick={() => setFiltro('')} className="text-xs text-brand-light hover:underline">Ver todos</button>} items={[
          { label: 'Cumple', hint: '2,50 – 3,00 · cumple satisfactoriamente', value: n('Cumple'), tono: 'green', icono: CheckCircle2, onClick: () => alternar('Cumple'), activo: filtro === 'Cumple' },
          { label: 'Debe mejorar', hint: '2,00 – 2,49 · emitir plan de mejora', value: n('Debe mejorar'), tono: 'amber', icono: AlertTriangle, onClick: () => alternar('Debe mejorar'), activo: filtro === 'Debe mejorar' },
          { label: 'No cumple', hint: '1,00 – 1,99 · proveedor de riesgo', value: n('No cumple'), tono: 'red', icono: XCircle, onClick: () => alternar('No cumple'), activo: filtro === 'No cumple' },
        ]} />
        <PanelIndicadores titulo="Envío de cartas" items={[
          { label: 'Enviadas', value: n('enviadas'), tono: 'teal', icono: Send, onClick: () => alternar('enviadas'), activo: filtro === 'enviadas' },
          { label: 'Pendientes de envío', value: n('pendientes'), tono: 'blue', icono: FileCheck2, onClick: () => alternar('pendientes'), activo: filtro === 'pendientes' },
          { label: 'Proveedor sin correo', hint: 'Complete el correo en Proveedores', value: n('sincorreo'), tono: 'slate', icono: MailX, onClick: () => alternar('sincorreo'), activo: filtro === 'sincorreo' },
        ]} />
      </>}>
        <FilterBar onLimpiar={() => { setTexto(''); setFiltro('') }}>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${CLASE_CAMPO} pl-8`} placeholder="Proveedor o NIT…" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </div>
        </FilterBar>
        <TableShell>
          <TableHead>
            <th>Proveedor</th><th className="text-center">OC</th>{CRITERIOS.map((c, i) => <th key={c.clave} title={`${c.titulo} (${c.peso * 100}%)`} className="text-center">C{i + 1}</th>)}
            <th className="text-center">Calificación</th><th>Categoría</th><th className="text-right">Valor</th><th>Carta</th>
          </TableHead>
          <tbody>
            <FilasEstado cargando={cargando} vacio={!visibles.length} columnas={12} textoVacio={`No hay calificaciones registradas en el semestre ${semestre} de ${anio}.`}>
              {visibles.map((f, i) => (
                <tr key={f.cons.proveedor_id} className={filaZebra(i, true)} onClick={() => setAbierta(f)}>
                  <td className="max-w-[280px] px-3 py-2">
                    <div className="flex items-center gap-2"><Building2 size={14} className="shrink-0 text-slate-400" /><span className="truncate font-medium text-slate-800">{f.proveedor?.razon_social}</span></div>
                    <div className="pl-6 text-xs text-slate-400">NIT {f.proveedor?.nit}{f.proveedor?.correo ? ` · ${f.proveedor.correo}` : ' · sin correo'}</div>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <button onClick={(e) => { e.stopPropagation(); setVerOc(f) }} title="Ver las OC calificadas en el semestre"
                      className="min-w-[36px] rounded-lg bg-brand-50 px-2 py-0.5 font-semibold tabular-nums text-brand underline decoration-dotted underline-offset-2 transition hover:bg-brand hover:text-white">{f.cons.n_evaluaciones}</button>
                  </td>
                  {CRITERIOS.map((c) => {
                    const v = Number(f.cons[c.corto])
                    return <td key={c.clave} className={`px-2 py-2 text-center text-xs tabular-nums ${v >= 2.5 ? 'text-emerald-700' : v >= 2 ? 'text-amber-600' : 'font-semibold text-rose-600'}`}>{puntajeTxt(v)}</td>
                  })}
                  <td className="px-3 py-2 text-center text-base font-bold tabular-nums text-brand">{puntajeTxt(f.cons.puntaje)}</td>
                  <td className="px-3 py-2"><Badge className={COLOR_CATEGORIA[f.cons.categoria].badge}>{f.cons.categoria}</Badge></td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-xs tabular-nums">{moneda(f.cons.valor_total)}</td>
                  <td className="px-3 py-2">{f.reev?.estado === 'enviada'
                    ? <Badge className="bg-teal-50 text-teal-700 border-teal-200"><Send size={10} /> Enviada</Badge>
                    : <Badge className="bg-slate-50 text-slate-500 border-slate-200">{f.reev ? 'Borrador' : 'Pendiente'}</Badge>}</td>
                </tr>
              ))}
            </FilasEstado>
          </tbody>
        </TableShell>
      </ConLateral>

      <OcDelSemestre fila={verOc} anio={anio} semestre={semestre} onClose={() => setVerOc(null)} onVerCarta={(f) => { setVerOc(null); setAbierta(f) }} />
      <CartaReevaluacion fila={abierta} anio={anio} semestre={semestre} puedeEditar={esCoordinador(perfil)}
        onClose={() => setAbierta(null)} onCambio={() => cargar()} />
    </div>
  )
}

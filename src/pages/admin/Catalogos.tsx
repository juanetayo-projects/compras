import { useCallback, useEffect, useState } from 'react'
import { Plus, Pencil, Trash2, Save } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAlert } from '../../lib/alerts'
import type { ItemCatalogo, TipoCatalogo, TipoGestion } from '../../hooks/useCatalogos'
import { Badge, Boton, CLASE_CAMPO, Campo, Card, FilasEstado, Modal, PageHeader, TableHead, TableShell, Tabs, filaZebra } from '../../components/ui'

type Pestana = TipoCatalogo | 'tipos' | 'carta' | 'bodegas'
type Bodega = { id: number; nombre: string; sede: string | null; activo: boolean }
const TITULOS: Record<TipoCatalogo, string> = { proceso: 'Procesos solicitantes', categoria: 'Categorías', sede: 'Sedes', empresa: 'Empresas' }

const PARAMETROS: { clave: string; etiqueta: string; ayuda?: string }[] = [
  { clave: 'firma1_nombre', etiqueta: 'Firma 1 · nombre' }, { clave: 'firma1_cargo', etiqueta: 'Firma 1 · cargo' },
  { clave: 'firma2_nombre', etiqueta: 'Firma 2 · nombre' }, { clave: 'firma2_cargo', etiqueta: 'Firma 2 · cargo' },
  { clave: 'oc_ultimo', etiqueta: 'Último N° de orden de compra emitida', ayuda: 'La próxima OC tomará este número + 1. Cámbielo solo para alinear con otro sistema.' },
  { clave: 'correos_contacto', etiqueta: 'Correos de contacto (texto de la carta)' },
  { clave: 'correo_copia', etiqueta: 'Copia oculta de cada envío', ayuda: 'Opcional: correo del proceso de compras que recibe copia de cada carta enviada' },
]

export default function Catalogos() {
  const { notify, confirm } = useAlert()
  const [tab, setTab] = useState<Pestana>('proceso')
  const [items, setItems] = useState<ItemCatalogo[]>([])
  const [tipos, setTipos] = useState<TipoGestion[]>([])
  const [bodegas, setBodegas] = useState<Bodega[]>([])
  const [param, setParam] = useState<Record<string, string>>({})
  const [cargando, setCargando] = useState(true)
  const [modal, setModal] = useState<{ id?: number; valor: string; orden: string; activo: boolean; dias: string } | null>(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    const [c, t, p] = await Promise.all([
      supabase.from('catalogos').select('*').order('orden').order('valor'),
      supabase.from('tipos_gestion').select('*').order('orden'),
      supabase.from('parametros').select('*'),
    ])
    const bo = await supabase.from('bodegas').select('*').order('nombre')
    setBodegas((bo.data ?? []) as Bodega[])
    setItems((c.data ?? []) as ItemCatalogo[])
    setTipos((t.data ?? []) as TipoGestion[])
    setParam(Object.fromEntries((p.data ?? []).map((x) => [x.clave, x.valor])))
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  async function guardar() {
    if (!modal) return
    if (!modal.valor.trim()) return notify('Escriba el nombre.', 'warning')
    const res = tab === 'bodegas'
      ? (modal.id
        ? await supabase.from('bodegas').update({ nombre: modal.valor.trim(), sede: modal.dias || null, activo: modal.activo }).eq('id', modal.id)
        : await supabase.from('bodegas').insert({ nombre: modal.valor.trim(), sede: modal.dias || null, activo: modal.activo }))
      : tab === 'tipos'
      ? (modal.id
        ? await supabase.from('tipos_gestion').update({ nombre: modal.valor.trim(), dias_esperados: Number(modal.dias) || 0, orden: Number(modal.orden) || 0, activo: modal.activo }).eq('id', modal.id)
        : await supabase.from('tipos_gestion').insert({ nombre: modal.valor.trim(), dias_esperados: Number(modal.dias) || 0, orden: Number(modal.orden) || 0, activo: modal.activo }))
      : (modal.id
        ? await supabase.from('catalogos').update({ valor: modal.valor.trim(), orden: Number(modal.orden) || 0, activo: modal.activo }).eq('id', modal.id)
        : await supabase.from('catalogos').insert({ tipo: tab, valor: modal.valor.trim(), orden: Number(modal.orden) || 0, activo: modal.activo }))
    if (res.error) return notify(res.error.code === '23505' ? 'Ya existe un registro con ese nombre.' : res.error.message, 'error')
    notify('Guardado.', 'success')
    setModal(null)
    cargar()
  }

  async function eliminar(id: number, nombre: string) {
    const ok = await confirm(`¿Eliminar "${nombre}"? Las solicitudes ya registradas conservan el valor. Si solo quiere ocultarlo, márquelo como inactivo.`, { titulo: 'Eliminar', variante: 'peligro', textoConfirmar: 'Eliminar' })
    if (!ok) return
    const { error } = await supabase.from(tab === 'tipos' ? 'tipos_gestion' : tab === 'bodegas' ? 'bodegas' : 'catalogos').delete().eq('id', id)
    if (error) return notify(`No se pudo eliminar: ${error.message}`, 'error')
    notify('Eliminado.', 'success')
    cargar()
  }

  async function guardarParametros() {
    const filas = PARAMETROS.map((p) => ({ clave: p.clave, valor: param[p.clave] ?? '' }))
    const { error } = await supabase.from('parametros').upsert(filas)
    if (error) return notify(error.message, 'error')
    notify('Parámetros de la carta guardados.', 'success')
  }

  const lista = tab === 'tipos' || tab === 'carta' || tab === 'bodegas' ? [] : items.filter((i) => i.tipo === tab)

  return (
    <div>
      <PageHeader titulo="Catálogos" subtitulo="Listas desplegables del formato (hoja Validadores) y parámetros de la carta de reevaluación"
        acciones={tab !== 'carta' && <Boton onClick={() => setModal({ valor: '', orden: '0', activo: true, dias: tab === 'bodegas' ? 'Torre' : '0' })}><Plus size={15} /> Nuevo</Boton>} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'proceso', label: TITULOS.proceso }, { value: 'categoria', label: TITULOS.categoria }, { value: 'sede', label: TITULOS.sede },
        { value: 'empresa', label: TITULOS.empresa }, { value: 'tipos', label: 'Tiempos de gestión' }, { value: 'bodegas', label: 'Bodegas' }, { value: 'carta', label: 'Parámetros (carta y OC)' },
      ]} />

      {tab === 'carta' ? (
        <Card hover={false} className="max-w-3xl p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PARAMETROS.map((p) => (
              <Campo key={p.clave} etiqueta={p.etiqueta} ayuda={p.ayuda} ancho={p.clave.startsWith('correo')}>
                <input className={CLASE_CAMPO} value={param[p.clave] ?? ''} onChange={(e) => setParam({ ...param, [p.clave]: e.target.value })} />
              </Campo>
            ))}
          </div>
          <div className="mt-4 flex justify-end"><Boton onClick={guardarParametros}><Save size={15} /> Guardar parámetros</Boton></div>
        </Card>
      ) : (
        <div className="max-w-4xl">
          <TableShell>
            <TableHead><th>Nombre</th>{tab === 'tipos' && <th className="text-center">Días esperados</th>}{tab === 'bodegas' && <th>Sede</th>}<th className="text-center">Orden</th><th>Estado</th><th className="text-right">Acciones</th></TableHead>
            <tbody>
              <FilasEstado cargando={cargando} vacio={tab === 'tipos' ? !tipos.length : tab === 'bodegas' ? !bodegas.length : !lista.length} columnas={5}>
                {(tab === 'tipos' ? tipos.map((t) => ({ id: t.id, valor: t.nombre, orden: t.orden, activo: t.activo, dias: t.dias_esperados as number | string }))
                  : tab === 'bodegas' ? bodegas.map((b) => ({ id: b.id, valor: b.nombre, orden: 0, activo: b.activo, dias: b.sede ?? '' as number | string }))
                  : lista.map((l) => ({ ...l, dias: 0 as number | string }))).map((r, i) => (
                  <tr key={r.id} className={filaZebra(i)}>
                    <td className="px-3 py-2 font-medium text-slate-800">{r.valor}</td>
                    {tab === 'tipos' && <td className="px-3 py-2 text-center tabular-nums">{r.dias}</td>}
                    {tab === 'bodegas' && <td className="px-3 py-2 text-xs">{r.dias || '—'}</td>}
                    <td className="px-3 py-2 text-center tabular-nums text-slate-500">{r.orden}</td>
                    <td className="px-3 py-2">{r.activo ? <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">Activo</Badge> : <Badge className="bg-slate-100 text-slate-500 border-slate-200">Inactivo</Badge>}</td>
                    <td className="px-3 py-2 text-right">
                      <button title="Editar" onClick={() => setModal({ id: r.id, valor: r.valor, orden: String(r.orden), activo: r.activo, dias: String(r.dias) })} className="mr-2 rounded-lg p-1.5 text-slate-500 hover:bg-brand-50 hover:text-brand"><Pencil size={15} /></button>
                      <button title="Eliminar" onClick={() => eliminar(r.id, r.valor)} className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                    </td>
                  </tr>
                ))}
              </FilasEstado>
            </tbody>
          </TableShell>
        </div>
      )}

      <Modal open={!!modal} onClose={() => setModal(null)} titulo={`${modal?.id ? 'Editar' : 'Nuevo'} · ${tab === 'tipos' ? 'tiempo de gestión' : tab === 'bodegas' ? 'bodega' : tab === 'carta' ? '' : TITULOS[tab].toLowerCase()}`}
        pie={<><Boton variante="secundario" onClick={() => setModal(null)}>Cancelar</Boton><Boton onClick={guardar}>Guardar</Boton></>}>
        {modal && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Campo etiqueta="Nombre" requerido ancho><input className={CLASE_CAMPO} value={modal.valor} onChange={(e) => setModal({ ...modal, valor: e.target.value })} /></Campo>
            {tab === 'bodegas' && <Campo etiqueta="Sede"><input className={CLASE_CAMPO} value={modal.dias} onChange={(e) => setModal({ ...modal, dias: e.target.value })} /></Campo>}
            {tab === 'tipos' && <Campo etiqueta="Tiempo esperado de entrega (días)"><input type="number" min={0} className={CLASE_CAMPO} value={modal.dias} onChange={(e) => setModal({ ...modal, dias: e.target.value })} /></Campo>}
            <Campo etiqueta="Orden"><input type="number" className={CLASE_CAMPO} value={modal.orden} onChange={(e) => setModal({ ...modal, orden: e.target.value })} /></Campo>
            <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600">
              <input type="checkbox" checked={modal.activo} onChange={(e) => setModal({ ...modal, activo: e.target.checked })} /> Activo
            </label>
          </div>
        )}
      </Modal>
    </div>
  )
}

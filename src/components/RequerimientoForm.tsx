import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Send, PackageSearch } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { hoyBogota, sumarDiasISO } from '../lib/fechas'
import { moneda } from '../lib/formato'
import { UNIDADES, avisar, errorRpc, type Requerimiento } from '../lib/fase2'
import type { Catalogos } from '../hooks/useCatalogos'
import { Boton, CLASE_CAMPO, Campo, CampoMoneda, Modal, SelectBuscable } from './ui'

type Producto = { id: number; codigo: string; descripcion: string; unidad: string }
type FilaItem = { clave: number; producto_id: string; descripcion: string; cantidad: string; unidad: string; valor: string }

let contador = 0
const filaVacia = (): FilaItem => ({ clave: ++contador, producto_id: '', descripcion: '', cantidad: '1', unidad: 'UNIDAD', valor: '' })

/** Crear una solicitud de compra o corregirla cuando fue devuelta */
export default function RequerimientoForm({ abierto, editar, catalogos, onClose, onGuardado }: {
  abierto: boolean; editar: Requerimiento | null; catalogos: Catalogos; onClose: () => void; onGuardado: (id: number) => void
}) {
  const { perfil } = useAuth()
  const { notify } = useAlert()
  const [cab, setCab] = useState({ sede: '', proceso: '', categoria: '', urgencia: 'Programada', fecha_requerida: '', justificacion: '' })
  const [items, setItems] = useState<FilaItem[]>([filaVacia()])
  const [productos, setProductos] = useState<Producto[]>([])
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    supabase.from('productos').select('id, codigo, descripcion, unidad').eq('activo', true).order('descripcion').limit(2000)
      .then(({ data }) => setProductos((data ?? []) as Producto[]))
    if (editar) {
      setCab({ sede: editar.sede, proceso: editar.proceso, categoria: editar.categoria, urgencia: editar.urgencia, fecha_requerida: editar.fecha_requerida ?? '', justificacion: editar.justificacion })
      setItems((editar.items ?? []).sort((a, b) => a.orden - b.orden).map((i) => ({
        clave: ++contador, producto_id: i.producto_id ? String(i.producto_id) : '', descripcion: i.descripcion, cantidad: String(i.cantidad),
        unidad: i.unidad, valor: i.valor_unitario_estimado === null ? '' : String(Math.round(Number(i.valor_unitario_estimado))),
      })))
    } else {
      const dias = catalogos.tiposGestion.find((t) => t.nombre === 'Programada')?.dias_esperados ?? 20
      setCab({ sede: perfil?.sede ?? 'Torre', proceso: perfil?.proceso ?? '', categoria: '', urgencia: 'Programada', fecha_requerida: sumarDiasISO(hoyBogota(), dias), justificacion: '' })
      setItems([filaVacia()])
    }
  }, [abierto, editar, perfil, catalogos.tiposGestion])

  const opcionesProd = useMemo(() => productos.map((p) => ({ value: String(p.id), label: p.descripcion, detalle: p.codigo })), [productos])
  const total = items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.valor) || 0), 0)
  const setItem = (clave: number, cambios: Partial<FilaItem>) => setItems((l) => l.map((i) => (i.clave === clave ? { ...i, ...cambios } : i)))

  function cambiarUrgencia(u: string) {
    const dias = catalogos.tiposGestion.find((t) => t.nombre === u)?.dias_esperados ?? 0
    setCab((c) => ({ ...c, urgencia: u, fecha_requerida: sumarDiasISO(hoyBogota(), dias) }))
  }

  async function enviar() {
    if (!cab.proceso || !cab.sede || !cab.categoria) return notify('Seleccione proceso, sede y categoría.', 'warning')
    if (!cab.justificacion.trim()) return notify('Escriba la justificación: para qué se necesita la compra.', 'warning')
    const validos = items.filter((i) => i.descripcion.trim())
    if (!validos.length) return notify('Agregue al menos un ítem con su descripción.', 'warning')
    if (validos.some((i) => !(Number(i.cantidad) > 0))) return notify('Todas las cantidades deben ser mayores que cero.', 'warning')
    setGuardando(true)
    const { data, error } = await supabase.rpc('req_guardar', {
      p_id: editar?.id ?? null,
      p: { ...cab, items: validos.map((i) => ({ producto_id: i.producto_id || null, descripcion: i.descripcion.trim(), cantidad: Number(i.cantidad), unidad: i.unidad, valor_unitario_estimado: i.valor || null })) },
    })
    setGuardando(false)
    if (error) return notify(errorRpc(error), 'error')
    avisar(data as number)
    notify(editar ? 'Solicitud corregida y enviada de nuevo a aprobación.' : 'Solicitud enviada a aprobación. Se avisó por correo al aprobador.', 'success')
    onGuardado(data as number)
  }

  return (
    <Modal open={abierto} onClose={onClose} titulo={editar ? `Corregir solicitud ${editar.consecutivo}` : 'Nueva solicitud de compra'} ancho="max-w-6xl" cerrableFuera={false}
      pie={<>
        <span className="mr-auto text-sm text-slate-500">Valor estimado: <b className="tabular-nums text-brand">{moneda(total)}</b></span>
        <Boton variante="secundario" onClick={onClose}>Cancelar</Boton>
        <Boton onClick={enviar} disabled={guardando}><Send size={15} /> {guardando ? 'Enviando…' : 'Enviar a aprobación'}</Boton>
      </>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Campo etiqueta="Solicitante"><input className={CLASE_CAMPO} value={editar?.solicitante?.nombre ?? perfil?.nombre ?? ''} disabled /></Campo>
        <Campo etiqueta="Proceso solicitante" requerido>
          <select className={CLASE_CAMPO} value={cab.proceso} onChange={(e) => setCab({ ...cab, proceso: e.target.value })}>
            <option value="">— Seleccione —</option>{catalogos.proceso.map((p) => <option key={p}>{p}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Sede" requerido>
          <select className={CLASE_CAMPO} value={cab.sede} onChange={(e) => setCab({ ...cab, sede: e.target.value })}>
            <option value="">— Seleccione —</option>{catalogos.sede.map((p) => <option key={p}>{p}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Categoría" requerido>
          <select className={CLASE_CAMPO} value={cab.categoria} onChange={(e) => setCab({ ...cab, categoria: e.target.value })}>
            <option value="">— Seleccione —</option>{catalogos.categoria.map((p) => <option key={p}>{p}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Urgencia" requerido ayuda={`Tiempo meta: ${catalogos.tiposGestion.find((t) => t.nombre === cab.urgencia)?.dias_esperados ?? '—'} días`}>
          <select className={CLASE_CAMPO} value={cab.urgencia} onChange={(e) => cambiarUrgencia(e.target.value)}>
            {catalogos.tiposGestion.map((t) => <option key={t.id}>{t.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Fecha en que se requiere"><input type="date" className={CLASE_CAMPO} value={cab.fecha_requerida} onChange={(e) => setCab({ ...cab, fecha_requerida: e.target.value })} /></Campo>
        <Campo etiqueta="Justificación" requerido ancho>
          <input className={CLASE_CAMPO} placeholder="¿Para qué se necesita? (uso, servicio, paciente/área beneficiada…)" value={cab.justificacion} onChange={(e) => setCab({ ...cab, justificacion: e.target.value })} />
        </Campo>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
        <div className="flex items-center justify-between bg-brand-50 px-3 py-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-brand"><PackageSearch size={16} /> Ítems a comprar</span>
          <Boton variante="secundario" className="!py-1" onClick={() => setItems((l) => [...l, filaVacia()])}><Plus size={14} /> Agregar ítem</Boton>
        </div>
        <table className="w-full table-fixed text-sm">
          <colgroup><col className="w-8" /><col className="w-[26%]" /><col /><col className="w-24" /><col className="w-32" /><col className="w-40" /><col className="w-32" /><col className="w-10" /></colgroup>
          <thead className="bg-brand text-[11px] uppercase tracking-wide text-white">
            <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-left"><th>#</th><th>Producto del catálogo (opcional)</th><th>Descripción *</th><th>Cantidad *</th><th>Unidad</th><th>Valor unit. estimado</th><th className="!text-right">Subtotal</th><th /></tr>
          </thead>
          <tbody>
            {items.map((i, n) => (
              <tr key={i.clave} className={`border-t border-slate-100 ${n % 2 ? 'bg-[#F7F9FD]' : 'bg-white'}`}>
                <td className="px-2 py-1.5 text-xs text-slate-400">{n + 1}</td>
                <td className="px-2 py-1.5">
                  <SelectBuscable value={i.producto_id} options={opcionesProd} placeholder="Buscar producto…"
                    onChange={(v) => { const p = productos.find((x) => String(x.id) === v); setItem(i.clave, { producto_id: v, ...(p ? { descripcion: p.descripcion, unidad: p.unidad } : {}) }) }} />
                </td>
                <td className="px-2 py-1.5"><input className={CLASE_CAMPO} value={i.descripcion} placeholder="Qué se necesita (marca, referencia, especificación)" onChange={(e) => setItem(i.clave, { descripcion: e.target.value })} /></td>
                <td className="px-2 py-1.5"><input type="number" min={0} step="any" className={`${CLASE_CAMPO} text-right`} value={i.cantidad} onChange={(e) => setItem(i.clave, { cantidad: e.target.value })} /></td>
                <td className="px-2 py-1.5">
                  <select className={CLASE_CAMPO} value={i.unidad} onChange={(e) => setItem(i.clave, { unidad: e.target.value })}>
                    {[...new Set([...UNIDADES, i.unidad])].map((u) => <option key={u}>{u}</option>)}
                  </select>
                </td>
                <td className="px-2 py-1.5"><CampoMoneda value={i.valor} onChange={(v) => setItem(i.clave, { valor: v })} /></td>
                <td className="px-2 py-1.5 text-right text-xs tabular-nums text-slate-700">{moneda((Number(i.cantidad) || 0) * (Number(i.valor) || 0))}</td>
                <td className="px-1 py-1.5 text-center">
                  <button title="Quitar ítem" disabled={items.length === 1} onClick={() => setItems((l) => l.filter((x) => x.clave !== i.clave))}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">El valor estimado es una referencia para el aprobador; compras registra el valor real con la cotización. Si el producto no está en el catálogo, escriba la descripción.</p>
    </Modal>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Trash2, Send, PackageSearch, Paperclip, X, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { hoyBogota, sumarDiasISO } from '../lib/fechas'
import { moneda } from '../lib/formato'
import { UNIDADES, avisar, errorRpc, type Requerimiento } from '../lib/fase2'
import type { Catalogos } from '../hooks/useCatalogos'
import { Boton, CLASE_CAMPO, Campo, CampoMoneda, Modal } from './ui'
import Adjuntos, { ACEPTA, IconoArchivo, filtrarArchivos, subirAdjuntos, tamanoTxt } from './Adjuntos'

type Producto = { id: number; codigo: string; descripcion: string; unidad: string }
type FilaItem = { clave: number; producto_id: string; descripcion: string; especificacion: string; cantidad: string; unidad: string; valor: string }

let contador = 0
const filaVacia = (): FilaItem => ({ clave: ++contador, producto_id: '', descripcion: '', especificacion: '', cantidad: '1', unidad: 'UNIDAD', valor: '' })

/** Crear una solicitud de compra o corregirla cuando fue devuelta */
export default function RequerimientoForm({ abierto, editar, catalogos, onClose, onGuardado }: {
  abierto: boolean; editar: Requerimiento | null; catalogos: Catalogos; onClose: () => void; onGuardado: (id: number) => void
}) {
  const { perfil } = useAuth()
  const { notify, confirm } = useAlert()
  const [cab, setCab] = useState({ sede: '', proceso: '', categoria: '', urgencia: 'Programada', fecha_requerida: '', justificacion: '' })
  const [items, setItems] = useState<FilaItem[]>([filaVacia()])
  const [productos, setProductos] = useState<Producto[]>([])
  const [archivos, setArchivos] = useState<File[]>([])
  const [nAdjuntos, setNAdjuntos] = useState(0)
  const [guardando, setGuardando] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!abierto) return
    setArchivos([])
    setNAdjuntos(0)
    supabase.from('productos').select('id, codigo, descripcion, unidad').eq('activo', true).order('descripcion').limit(3000)
      .then(({ data }) => setProductos((data ?? []) as Producto[]))
    if (editar) {
      setCab({ sede: editar.sede, proceso: editar.proceso, categoria: editar.categoria, urgencia: editar.urgencia, fecha_requerida: editar.fecha_requerida ?? '', justificacion: editar.justificacion })
      setItems((editar.items ?? []).slice().sort((a, b) => a.orden - b.orden).map((i) => ({
        clave: ++contador, producto_id: i.producto_id ? String(i.producto_id) : '', descripcion: i.descripcion, especificacion: i.especificacion ?? '',
        cantidad: String(i.cantidad), unidad: i.unidad, valor: i.valor_unitario_estimado === null ? '' : String(Math.round(Number(i.valor_unitario_estimado))),
      })))
    } else {
      const dias = catalogos.tiposGestion.find((t) => t.nombre === 'Programada')?.dias_esperados ?? 20
      setCab({ sede: perfil?.sede ?? 'Torre', proceso: perfil?.proceso ?? '', categoria: '', urgencia: 'Programada', fecha_requerida: sumarDiasISO(hoyBogota(), dias), justificacion: '' })
      setItems([filaVacia()])
    }
  }, [abierto, editar, perfil, catalogos.tiposGestion])

  const total = items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.valor) || 0), 0)
  const setItem = (clave: number, cambios: Partial<FilaItem>) => setItems((l) => l.map((i) => (i.clave === clave ? { ...i, ...cambios } : i)))

  function cambiarUrgencia(u: string) {
    const dias = catalogos.tiposGestion.find((t) => t.nombre === u)?.dias_esperados ?? 0
    setCab((c) => ({ ...c, urgencia: u, fecha_requerida: sumarDiasISO(hoyBogota(), dias) }))
  }

  function elegirArchivos(files: FileList | null) {
    if (!files?.length) return
    const validos = filtrarArchivos(files, notify)
    setArchivos((l) => [...l, ...validos.filter((f) => !l.some((x) => x.name === f.name && x.size === f.size))])
  }

  async function enviar() {
    if (!cab.proceso || !cab.sede || !cab.categoria) return notify('Seleccione proceso, sede y categoría.', 'warning')
    if (!cab.justificacion.trim()) return notify('Escriba la justificación: para qué se necesita la compra.', 'warning')
    const validos = items.filter((i) => i.descripcion.trim())
    if (!validos.length) return notify('Agregue al menos un ítem con el producto o servicio.', 'warning')
    if (validos.some((i) => !(Number(i.cantidad) > 0))) return notify('Todas las cantidades deben ser mayores que cero.', 'warning')
    // Documentos soporte opcionales: se ofrece adjuntarlos antes de enviar
    if (!archivos.length && !nAdjuntos) {
      const sinAdjuntos = await confirm('¿Desea adjuntar documentos soporte antes de enviar (cotizaciones de proveedores, fichas técnicas, fotos)? Son opcionales.', {
        titulo: 'Documentos soporte', textoConfirmar: 'Enviar sin adjuntos', textoCancelar: 'Adjuntar documentos',
      })
      if (!sinAdjuntos) { input.current?.click(); return }
    }
    setGuardando(true)
    const { data, error } = await supabase.rpc('req_guardar', {
      p_id: editar?.id ?? null,
      p: { ...cab, items: validos.map((i) => ({ producto_id: i.producto_id || null, descripcion: i.descripcion.trim(), especificacion: i.especificacion.trim(), cantidad: Number(i.cantidad), unidad: i.unidad, valor_unitario_estimado: i.valor || null })) },
    })
    if (error) { setGuardando(false); return notify(errorRpc(error), 'error') }
    const id = data as number
    const fallidos = archivos.length ? await subirAdjuntos(id, archivos) : []
    setGuardando(false)
    avisar(id)
    if (fallidos.length) notify(`La solicitud se envió, pero no se pudieron adjuntar: ${fallidos.join(', ')}. Puede adjuntarlos desde el detalle.`, 'warning')
    else notify(editar ? 'Solicitud corregida y enviada de nuevo a aprobación.' : `Solicitud enviada a aprobación${archivos.length ? ` con ${archivos.length} documento(s)` : ''}. Le enviamos un correo de confirmación.`, 'success')
    onGuardado(id)
  }

  return (
    <Modal open={abierto} onClose={onClose} titulo={editar ? `Corregir solicitud ${editar.consecutivo}` : 'Nueva solicitud de compra'} ancho="max-w-6xl" cerrableFuera={false}
      pie={<>
        <span className="mr-auto text-sm text-slate-500">Valor estimado: <b className="tabular-nums text-brand">{moneda(total)}</b>
          {(archivos.length + nAdjuntos) > 0 && <span className="ml-3 inline-flex items-center gap-1 text-xs"><Paperclip size={12} /> {archivos.length + nAdjuntos} documento(s)</span>}</span>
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
          <colgroup><col className="w-8" /><col className="w-[28%]" /><col /><col className="w-24" /><col className="w-32" /><col className="w-40" /><col className="w-28" /><col className="w-10" /></colgroup>
          <thead className="bg-brand text-[11px] uppercase tracking-wide text-white">
            <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-left"><th>#</th><th>Producto o servicio *</th><th>Especificación</th><th>Cantidad *</th><th>Unidad</th><th>Valor unit. estimado</th><th className="!text-right">Subtotal</th><th /></tr>
          </thead>
          <tbody>
            {items.map((i, n) => (
              <tr key={i.clave} className={`border-t border-slate-100 ${n % 2 ? 'bg-[#F7F9FD]' : 'bg-white'}`}>
                <td className="px-2 py-1.5 text-xs text-slate-400">{n + 1}</td>
                <td className="px-2 py-1.5">
                  <ProductoLibre valor={i.descripcion} productoId={i.producto_id} productos={productos}
                    onTexto={(t) => setItem(i.clave, { descripcion: t, producto_id: '' })}
                    onProducto={(p) => setItem(i.clave, { descripcion: p.descripcion, producto_id: String(p.id), unidad: p.unidad })} />
                </td>
                <td className="px-2 py-1.5"><input className={CLASE_CAMPO} value={i.especificacion} placeholder="Color, tamaño, marca, referencia…" onChange={(e) => setItem(i.clave, { especificacion: e.target.value })} /></td>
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
      <p className="mt-1.5 text-[11px] text-slate-500">Escriba el producto o servicio; si existe en el catálogo de inventario aparecerá en la lista para seleccionarlo. El valor estimado es una referencia para el aprobador.</p>

      {/* Documentos soporte (opcionales) */}
      <div className="mt-3 rounded-2xl border border-dashed border-brand/30 bg-brand-50/40 p-3"
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); elegirArchivos(e.dataTransfer.files) }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-brand"><Paperclip size={15} /> Documentos soporte <span className="font-normal text-slate-500">(opcional · cotizaciones, fichas técnicas, fotos · máx. 10 MB c/u)</span></span>
          <input ref={input} type="file" multiple accept={ACEPTA} className="hidden" onChange={(e) => { elegirArchivos(e.target.files); e.target.value = '' }} />
          <Boton variante="secundario" className="!py-1" onClick={() => input.current?.click()}><Upload size={14} /> Seleccionar archivos</Boton>
        </div>
        {archivos.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {archivos.map((f) => (
              <li key={f.name + f.size} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                <IconoArchivo tipo={f.type} nombre={f.name} size={14} />
                <span className="max-w-[220px] truncate" title={f.name}>{f.name}</span>
                <span className="text-slate-400">{tamanoTxt(f.size)}</span>
                <button onClick={() => setArchivos((l) => l.filter((x) => x !== f))} className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Quitar"><X size={12} /></button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-xs text-slate-500">Arrastre los archivos aquí o use «Seleccionar archivos». Se adjuntan al enviar la solicitud.</p>}
        {editar && <div className="mt-3"><Adjuntos requerimientoId={editar.id} puedeSubir={false} puedeBorrar onCambio={setNAdjuntos} /></div>}
      </div>
    </Modal>
  )
}

/** Campo libre con sugerencias del catálogo de productos (no se pierde lo escrito) */
function ProductoLibre({ valor, productoId, productos, onTexto, onProducto }: {
  valor: string; productoId: string; productos: Producto[]; onTexto: (t: string) => void; onProducto: (p: Producto) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [rect, setRect] = useState<{ left: number; top: number; width: number } | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  const t = valor.trim().toLowerCase()
  const sugerencias = useMemo(() => (t.length < 2 ? [] : productos.filter((p) => `${p.descripcion} ${p.codigo}`.toLowerCase().includes(t)).slice(0, 8)), [t, productos])
  const ubicar = () => { const r = ref.current?.getBoundingClientRect(); if (r) setRect({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 280) }) }
  return (
    <div className="relative">
      <input ref={ref} className={`${CLASE_CAMPO} ${productoId ? 'border-emerald-300 bg-emerald-50/40 pr-14' : ''}`} value={valor} placeholder="Ej. Resma de papel, lapicero, mantenimiento…"
        onChange={(e) => { onTexto(e.target.value); ubicar(); setAbierto(true) }} onFocus={() => { ubicar(); setAbierto(true) }} onBlur={() => setTimeout(() => setAbierto(false), 150)} />
      {productoId && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded bg-emerald-100 px-1.5 text-[10px] font-semibold text-emerald-700">catálogo</span>}
      {abierto && sugerencias.length > 0 && rect && createPortal(
        <div style={{ position: 'fixed', left: rect.left, top: rect.top, width: rect.width, zIndex: 70 }} className="max-h-64 overflow-y-auto rounded-xl bg-white py-1 shadow-2xl ring-1 ring-slate-200">
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Del catálogo de inventario</div>
          {sugerencias.map((p) => (
            <button key={p.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onProducto(p); setAbierto(false) }}
              className="block w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-brand-50">{p.descripcion} <span className="text-xs text-slate-400">{p.codigo} · {p.unidad}</span></button>
          ))}
        </div>, document.body)}
    </div>
  )
}

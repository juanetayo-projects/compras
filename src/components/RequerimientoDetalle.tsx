import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, X, Undo2, Ban, Pencil, FileText, Truck, PackageCheck, ThumbsUp, ThumbsDown, Clock, Plus, Mail, Download, Paperclip } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esCompras } from '../lib/authContext'
import { hoyBogota, sumarDiasISO } from '../lib/fechas'
import { fechaCorta, moneda } from '../lib/formato'
import { ESTADOS, PASOS_REQ, SELECT_REQ, SELECT_REQ_BASICO, avisar, errorRpc, nAdjuntos, valorCotizado, valorEstimado, type EventoReq, type Requerimiento } from '../lib/fase2'
import type { Catalogos } from '../hooks/useCatalogos'
import { Badge, Boton, CLASE_CAMPO, Campo, CampoMoneda, Modal, SelectBuscable, Spinner } from './ui'
import Adjuntos from './Adjuntos'
import { descargarOC, cargarDatosOC, enviarOCProveedor } from '../lib/ordenCompra'

const fechaHora = (v: string) => new Date(v).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })

type Accion = null | { tipo: 'decidir'; decision: 'aprobada' | 'devuelta' | 'rechazada' } | { tipo: 'anular' } | { tipo: 'cotizar' } | { tipo: 'oc' } | { tipo: 'recibir' } | { tipo: 'conformidad'; conforme: boolean }

export default function RequerimientoDetalle({ id, puedeAprobar, catalogos, onClose, onCambio, onCorregir }: {
  id: number | null; puedeAprobar: (proceso: string) => boolean; catalogos: Catalogos; onClose: () => void; onCambio: () => void; onCorregir: (r: Requerimiento) => void
}) {
  const { perfil } = useAuth()
  const { notify } = useAlert()
  const compras = esCompras(perfil)
  const [r, setR] = useState<Requerimiento | null>(null)
  const [eventos, setEventos] = useState<EventoReq[]>([])
  const [accion, setAccion] = useState<Accion>(null)
  const [ocOcupado, setOcOcupado] = useState(false)

  const cargar = useCallback(async () => {
    if (!id) return
    const [a, b] = await Promise.all([
      supabase.from('requerimientos').select(compras ? SELECT_REQ : SELECT_REQ_BASICO).eq('id', id).single(),
      supabase.from('requerimiento_eventos').select('id, estado, comentario, created_at, notificado_at, usuario:perfiles(nombre)').eq('requerimiento_id', id).order('created_at'),
    ])
    if (a.error) { notify(errorRpc(a.error), 'error'); return }
    setR(a.data as unknown as Requerimiento)
    setEventos((b.data ?? []) as unknown as EventoReq[])
  }, [id, compras, notify])
  useEffect(() => { setR(null); cargar() }, [cargar])

  async function hecho(msg: string) {
    setAccion(null)
    if (msg) notify(msg, 'success')
    if (id) await avisar(id)
    await cargar()
    onCambio()
  }

  async function accionOC(que: 'pdf' | 'enviar') {
    if (!id) return
    setOcOcupado(true)
    try {
      if (que === 'pdf') await descargarOC(await cargarDatosOC(id, perfil?.nombre ?? ''))
      else { const dest = await enviarOCProveedor(id, perfil?.nombre ?? ''); notify(`Orden de compra enviada al proveedor: ${dest}.`, 'success'); await cargar() }
    } catch (e) { notify((e as Error).message, 'error') }
    setOcOcupado(false)
  }

  if (!id) return null
  const est = r ? ESTADOS[r.estado] : null
  const esDueno = r?.solicitante_id === perfil?.id
  const items = (r?.items ?? []).slice().sort((a, b) => a.orden - b.orden)

  const botones = r && (
    <>
      {esDueno && r.estado === 'devuelta' && <Boton onClick={() => onCorregir(r)}><Pencil size={15} /> Corregir y reenviar</Boton>}
      {((esDueno && ['pendiente_aprobacion', 'devuelta'].includes(r.estado)) || (compras && ['pendiente_aprobacion', 'devuelta', 'aprobada', 'en_cotizacion'].includes(r.estado))) &&
        <Boton variante="fantasma" className="mr-auto text-rose-600 hover:bg-rose-50" onClick={() => setAccion({ tipo: 'anular' })}><Ban size={15} /> Anular</Boton>}
      {r.estado === 'pendiente_aprobacion' && puedeAprobar(r.proceso) && <>
        <Boton variante="secundario" onClick={() => setAccion({ tipo: 'decidir', decision: 'rechazada' })}><X size={15} /> Rechazar</Boton>
        <Boton variante="secundario" onClick={() => setAccion({ tipo: 'decidir', decision: 'devuelta' })}><Undo2 size={15} /> Devolver</Boton>
        <Boton variante="acento" onClick={() => setAccion({ tipo: 'decidir', decision: 'aprobada' })}><Check size={15} /> Aprobar</Boton>
      </>}
      {compras && ['aprobada', 'en_cotizacion'].includes(r.estado) && <Boton variante={r.estado === 'aprobada' ? 'primario' : 'secundario'} onClick={() => setAccion({ tipo: 'cotizar' })}><FileText size={15} /> {r.cotizacion ? 'Editar cotización' : 'Registrar cotización'}</Boton>}
      {compras && r.estado === 'en_cotizacion' && <Boton onClick={() => setAccion({ tipo: 'oc' })}><Truck size={15} /> Emitir orden de compra</Boton>}
      {compras && r.oc?.numero_oc && <Boton variante="secundario" disabled={ocOcupado} onClick={() => accionOC('pdf')}><Download size={15} /> PDF de la OC</Boton>}
      {compras && r.oc?.numero_oc && ['oc_emitida', 'recibida_parcial'].includes(r.estado) && <Boton variante="secundario" disabled={ocOcupado} onClick={() => accionOC('enviar')}><Mail size={15} /> {ocOcupado ? 'Enviando…' : 'Reenviar OC al proveedor'}</Boton>}
      {compras && ['oc_emitida', 'recibida_parcial'].includes(r.estado) && <Boton onClick={() => setAccion({ tipo: 'recibir' })}><PackageCheck size={15} /> Registrar recepción</Boton>}
      {(esDueno || compras) && r.estado === 'recibida' && <>
        <Boton variante="secundario" onClick={() => setAccion({ tipo: 'conformidad', conforme: false })}><ThumbsDown size={15} /> No conforme</Boton>
        <Boton variante="acento" onClick={() => setAccion({ tipo: 'conformidad', conforme: true })}><ThumbsUp size={15} /> Recibido a satisfacción</Boton>
      </>}
      <Boton variante="secundario" onClick={onClose}>Cerrar</Boton>
    </>
  )

  return (
    <Modal open onClose={onClose} ancho="max-w-6xl" titulo={r ? `Solicitud ${r.consecutivo}` : 'Solicitud'} pie={botones}>
      {!r ? <div className="flex justify-center py-16"><Spinner className="h-7 w-7" /></div> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-3">
            {/* Pasos */}
            <ol className="flex flex-wrap items-center gap-1 rounded-2xl bg-slate-50 p-2">
              {PASOS_REQ.map((p, i) => {
                const n = i + 1
                const hecho = est!.paso > n || r.estado === 'cerrada'
                const actual = est!.paso === n && r.estado !== 'cerrada'
                const malo = ['rechazada', 'anulada'].includes(r.estado)
                return (
                  <li key={p} className="flex items-center gap-1">
                    <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${hecho ? 'bg-emerald-100 text-emerald-700' : actual ? (malo ? 'bg-rose-100 text-rose-700' : 'bg-brand text-white') : 'bg-white text-slate-400'}`}>
                      {hecho ? <Check size={12} /> : <span className="tabular-nums">{n}</span>} {p}
                    </span>
                    {n < PASOS_REQ.length && <span className="text-slate-300">›</span>}
                  </li>
                )
              })}
            </ol>

            {nAdjuntos(r) > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                <Paperclip size={14} /> Esta solicitud tiene <b>{nAdjuntos(r)} documento(s) soporte</b>: véalos en el panel de la derecha.
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl border border-slate-200 p-4 text-sm sm:grid-cols-4">
              {[['Estado', <Badge key="e" className={est!.clase}>{est!.texto}</Badge>], ['Solicitante', r.solicitante?.nombre], ['Proceso', r.proceso], ['Sede', r.sede],
                ['Categoría', r.categoria], ['Urgencia', r.urgencia], ['Fecha de solicitud', fechaHora(r.fecha)], ['Se requiere para', fechaCorta(r.fecha_requerida)]].map(([k, v]) => (
                <div key={String(k)}><div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{k}</div><div className="text-slate-800">{v ?? '—'}</div></div>
              ))}
              <div className="col-span-2 sm:col-span-4"><div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Justificación</div><div className="whitespace-pre-line text-slate-800">{r.justificacion}</div></div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <table className="w-full table-fixed text-sm">
                <colgroup><col className="w-8" /><col /><col className="w-20" /><col className="w-24" /><col className="w-28" /><col className="w-28" /><col className="w-24" /></colgroup>
                <thead className="bg-brand text-[11px] uppercase tracking-wide text-white">
                  <tr className="[&>th]:px-2.5 [&>th]:py-2 [&>th]:text-left"><th>#</th><th>Producto o servicio · especificación</th><th className="!text-right">Cant.</th><th>Unidad</th><th className="!text-right">V. estimado</th><th className="!text-right">V. cotizado</th><th className="!text-right">Recibido</th></tr>
                </thead>
                <tbody>
                  {items.map((i, n) => (
                    <tr key={i.id} className={`border-t border-slate-100 ${n % 2 ? 'bg-[#F7F9FD]' : ''}`}>
                      <td className="px-2.5 py-1.5 text-xs text-slate-400">{n + 1}</td>
                      <td className="px-2.5 py-1.5"><div className="truncate font-medium text-slate-800" title={i.descripcion}>{i.descripcion}</div>
                        {(i.especificacion || i.producto) && <div className="truncate text-[11px] text-slate-500" title={i.especificacion ?? ''}>{i.especificacion}{i.especificacion && i.producto ? ' · ' : ''}{i.producto && <span className="text-emerald-600">{i.producto.codigo}</span>}</div>}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">{Number(i.cantidad)}</td>
                      <td className="px-2.5 py-1.5 text-xs">{i.unidad}</td>
                      <td className="px-2.5 py-1.5 text-right text-xs tabular-nums">{moneda(i.valor_unitario_estimado)}</td>
                      <td className="px-2.5 py-1.5 text-right text-xs tabular-nums">{moneda(i.valor_unitario)}</td>
                      <td className={`px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums ${Number(i.cantidad_recibida) >= Number(i.cantidad) ? 'text-emerald-600' : Number(i.cantidad_recibida) > 0 ? 'text-amber-600' : 'text-slate-400'}`}>{Number(i.cantidad_recibida)} / {Number(i.cantidad)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-200 bg-brand-50 text-xs font-bold text-brand">
                    <td colSpan={4} className="px-2.5 py-2">TOTAL</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">{moneda(valorEstimado(r))}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">{valorCotizado(r) ? moneda(valorCotizado(r)) : '—'}</td><td />
                  </tr>
                </tbody>
              </table>
            </div>

            {(r.cotizacion || r.oc) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {r.cotizacion && (
                  <div className="rounded-2xl border border-violet-200 bg-violet-50/60 p-3 text-sm">
                    <div className="mb-1 text-xs font-bold uppercase tracking-wide text-violet-800">Cotización</div>
                    <div className="font-semibold text-slate-800">{r.cotizacion.proveedor?.razon_social}</div>
                    <div className="text-xs text-slate-500">NIT {r.cotizacion.proveedor?.nit} · {fechaCorta(r.cotizacion.fecha)}</div>
                    <div className="mt-1 text-xs text-slate-700">Valor <b>{moneda(r.cotizacion.valor_total)}</b>{r.cotizacion.plazo_entrega_dias != null && ` · entrega en ${r.cotizacion.plazo_entrega_dias} d`}{r.cotizacion.forma_pago && ` · ${r.cotizacion.forma_pago}`}</div>
                  </div>
                )}
                {r.oc && (
                  <div className="rounded-2xl border border-fuchsia-200 bg-fuchsia-50/60 p-3 text-sm">
                    <div className="mb-1 text-xs font-bold uppercase tracking-wide text-fuchsia-800">Orden de compra</div>
                    <div className="font-semibold text-slate-800">OC {r.oc.numero_oc}</div>
                    <div className="text-xs text-slate-700">Enviada {fechaCorta(r.oc.fecha_envio_oc)} · entrega acordada {fechaCorta(r.oc.fecha_entrega_acordada_proveedor)}</div>
                    {r.oc.fecha_entrega_servicio && <div className="text-xs text-emerald-700">Entregada {fechaCorta(r.oc.fecha_entrega_servicio)}</div>}
                  </div>
                )}
              </div>
            )}
            {r.conforme !== null && (
              <div className={`rounded-2xl border p-3 text-sm ${r.conforme ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
                <b>{r.conforme ? 'Recibido a satisfacción' : 'Recibido NO conforme'}</b>{r.conformidad_obs && ` · ${r.conformidad_obs}`}
              </div>
            )}
          </div>

          <aside className="space-y-3">
          <Adjuntos requerimientoId={r.id}
            puedeSubir={compras || (esDueno && !['cerrada', 'anulada', 'rechazada'].includes(r.estado))}
            puedeBorrar={compras || (esDueno && ['pendiente_aprobacion', 'devuelta'].includes(r.estado))} />
          {/* Línea de tiempo */}
          <div className="rounded-2xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><Clock size={13} /> Seguimiento</div>
            <p className="mb-3 rounded-xl bg-brand-50 p-2 text-xs text-brand">{est!.ayuda}</p>
            <ol className="relative space-y-3 border-l-2 border-slate-200 pl-4">
              {eventos.map((e) => {
                const ev = ESTADOS[e.estado as keyof typeof ESTADOS]
                return (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white bg-brand shadow" />
                    <div className="text-xs font-semibold text-slate-800">{e.estado === 'oc_enviada' ? 'OC enviada al proveedor' : ev?.texto ?? e.estado}</div>
                    {e.comentario && <div className="text-xs text-slate-600">{e.comentario}</div>}
                    <div className="text-[11px] text-slate-400">{fechaHora(e.created_at)}{e.usuario?.nombre ? ` · ${e.usuario.nombre}` : ''}</div>
                    {e.notificado_at && <div className="flex items-center gap-1 text-[10px] text-teal-600"><Mail size={10} /> Aviso enviado por correo</div>}
                  </li>
                )
              })}
            </ol>
          </div>
          </aside>
        </div>
      )}

      {r && accion && <Acciones r={r} accion={accion} catalogos={catalogos} onCancelar={() => setAccion(null)} onHecho={hecho} />}
    </Modal>
  )
}

// --------------------------------------------------------------------------- modales de acción
function Acciones({ r, accion, catalogos, onCancelar, onHecho }: {
  r: Requerimiento; accion: NonNullable<Accion>; catalogos: Catalogos; onCancelar: () => void; onHecho: (msg: string) => void
}) {
  const { notify } = useAlert()
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const items = (r.items ?? []).slice().sort((a, b) => a.orden - b.orden)

  // cotización
  const [cot, setCot] = useState({ proveedor_id: r.cotizacion ? String(r.cotizacion.proveedor_id) : '', fecha: r.cotizacion?.fecha ?? hoyBogota(),
    plazo: r.cotizacion?.plazo_entrega_dias != null ? String(r.cotizacion.plazo_entrega_dias) : '', forma_pago: r.cotizacion?.forma_pago ?? 'Crédito 30 días',
    validez: r.cotizacion?.validez_dias != null ? String(r.cotizacion.validez_dias) : '30', observaciones: r.cotizacion?.observaciones ?? '' })
  const [valores, setValores] = useState<Record<number, string>>(() => Object.fromEntries(items.map((i) => [i.id, i.valor_unitario != null ? String(Math.round(Number(i.valor_unitario))) : i.valor_unitario_estimado != null ? String(Math.round(Number(i.valor_unitario_estimado))) : ''])))
  // OC
  const plazo = r.cotizacion?.plazo_entrega_dias ?? catalogos.tiposGestion.find((t) => t.nombre === r.urgencia)?.dias_esperados ?? 0
  const [oc, setOc] = useState({ fecha_envio_oc: hoyBogota(), fecha_entrega_acordada: sumarDiasISO(hoyBogota(), plazo) })
  const [siguienteOC, setSiguienteOC] = useState<string>('')
  const { perfil } = useAuth()
  useEffect(() => {
    if (accion.tipo !== 'oc') return
    supabase.from('parametros').select('valor').eq('clave', 'oc_ultimo').maybeSingle().then(({ data }) => setSiguienteOC(data ? String(Number(data.valor) + 1) : ''))
  }, [accion.tipo])
  // recepción
  const [bodegas, setBodegas] = useState<{ id: number; nombre: string }[]>([])
  const [productos, setProductos] = useState<{ id: number; codigo: string; descripcion: string; unidad: string }[]>([])
  const [rec, setRec] = useState({ bodega_id: '', fecha: hoyBogota(), factura: '', observaciones: '' })
  const [recItems, setRecItems] = useState<Record<number, { cantidad: string; producto_id: string }>>(() =>
    Object.fromEntries(items.map((i) => [i.id, { cantidad: String(Math.max(0, Number(i.cantidad) - Number(i.cantidad_recibida))), producto_id: i.producto_id ? String(i.producto_id) : '' }])))

  useEffect(() => {
    if (accion.tipo !== 'recibir') return
    supabase.from('bodegas').select('id, nombre').eq('activo', true).order('nombre').then(({ data }) => {
      setBodegas(data ?? []); if (data?.length) setRec((x) => ({ ...x, bodega_id: x.bodega_id || String(data[0].id) }))
    })
    supabase.from('productos').select('id, codigo, descripcion, unidad').eq('activo', true).order('descripcion').limit(3000).then(({ data }) => setProductos(data ?? []))
  }, [accion.tipo])

  const opcionesProv = useMemo(() => catalogos.proveedores.filter((p) => p.activo).map((p) => ({ value: String(p.id), label: p.razon_social, detalle: `NIT ${p.nit}` })), [catalogos.proveedores])
  const opcionesProd = useMemo(() => productos.map((p) => ({ value: String(p.id), label: p.descripcion, detalle: p.codigo })), [productos])

  async function crearProducto(itemId: number) {
    const it = items.find((i) => i.id === itemId)!
    const codigo = `P-${Date.now().toString(36).toUpperCase()}`
    const { data, error } = await supabase.from('productos').insert({ codigo, descripcion: it.descripcion.toUpperCase(), unidad: it.unidad, categoria: r.categoria }).select('id, codigo, descripcion, unidad').single()
    if (error) return notify(errorRpc(error), 'error')
    setProductos((l) => [...l, data])
    setRecItems((m) => ({ ...m, [itemId]: { ...m[itemId], producto_id: String(data.id) } }))
    notify(`Producto ${data.codigo} creado en el catálogo de inventario.`, 'success')
  }

  async function ejecutar() {
    setOcupado(true)
    let res: { error: { message?: string } | null } = { error: null }
    let msg = ''
    if (accion.tipo === 'decidir') {
      res = await supabase.rpc('req_decidir', { p_id: r.id, p_decision: accion.decision, p_comentario: texto })
      msg = { aprobada: 'Solicitud aprobada: pasa a compras.', devuelta: 'Solicitud devuelta al solicitante.', rechazada: 'Solicitud rechazada.' }[accion.decision]
    } else if (accion.tipo === 'anular') {
      res = await supabase.rpc('req_anular', { p_id: r.id, p_comentario: texto }); msg = 'Solicitud anulada.'
    } else if (accion.tipo === 'cotizar') {
      res = await supabase.rpc('req_cotizar', { p_id: r.id, p: { proveedor_id: cot.proveedor_id, fecha: cot.fecha, plazo_entrega_dias: cot.plazo, forma_pago: cot.forma_pago, validez_dias: cot.validez, observaciones: cot.observaciones, items: items.map((i) => ({ id: i.id, valor_unitario: valores[i.id] || null })) } })
      msg = 'Cotización registrada.'
    } else if (accion.tipo === 'oc') {
      res = await supabase.rpc('req_emitir_oc', { p_id: r.id, p: oc })
      if (!res.error) {
        try {
          const dest = await enviarOCProveedor(r.id, perfil?.nombre ?? '')
          msg = `Orden de compra emitida, registrada en el control CS-F-006 (Etapa 2) y enviada al proveedor: ${dest}.`
        } catch (e) {
          setOcupado(false)
          notify(`La OC se emitió y quedó registrada, pero no se pudo enviar al proveedor: ${(e as Error).message} Puede reenviarla con «Reenviar OC al proveedor».`, 'warning')
          onHecho('')
          return
        }
      }
    } else if (accion.tipo === 'recibir') {
      res = await supabase.rpc('req_recibir', { p_id: r.id, p: { ...rec, items: items.map((i) => ({ id: i.id, cantidad: recItems[i.id]?.cantidad || 0, producto_id: recItems[i.id]?.producto_id || null })) } })
      msg = 'Recepción registrada: entradas cargadas al inventario.'
    } else if (accion.tipo === 'conformidad') {
      res = await supabase.rpc('req_conformidad', { p_id: r.id, p_conforme: accion.conforme, p_obs: texto }); msg = accion.conforme ? 'Gracias: recepción confirmada.' : 'No conformidad registrada; compras será informado.'
    }
    setOcupado(false)
    if (res.error) return notify(errorRpc(res.error), 'error')
    onHecho(msg)
  }

  const titulos: Record<string, string> = {
    decidir: accion.tipo === 'decidir' ? { aprobada: 'Aprobar solicitud', devuelta: 'Devolver para ajustes', rechazada: 'Rechazar solicitud' }[accion.decision] : '',
    anular: 'Anular solicitud', cotizar: 'Cotización del proveedor', oc: 'Emitir orden de compra', recibir: 'Registrar recepción',
    conformidad: accion.tipo === 'conformidad' && accion.conforme ? 'Confirmar recepción a satisfacción' : 'Registrar no conformidad',
  }
  const pideTexto = accion.tipo === 'decidir' || accion.tipo === 'anular' || accion.tipo === 'conformidad'
  const textoObligatorio = (accion.tipo === 'decidir' && accion.decision !== 'aprobada') || accion.tipo === 'anular' || (accion.tipo === 'conformidad' && !accion.conforme)
  const totalCot = items.reduce((a, i) => a + Number(i.cantidad) * (Number(valores[i.id]) || 0), 0)

  return (
    <Modal open onClose={onCancelar} titulo={`${titulos[accion.tipo]} · ${r.consecutivo}`} ancho={accion.tipo === 'cotizar' || accion.tipo === 'recibir' ? 'max-w-5xl' : 'max-w-lg'}
      pie={<>
        <Boton variante="secundario" onClick={onCancelar}>Cancelar</Boton>
        <Boton variante={accion.tipo === 'decidir' && accion.decision === 'rechazada' || accion.tipo === 'anular' ? 'peligro' : 'primario'}
          disabled={ocupado || (textoObligatorio && !texto.trim())} onClick={ejecutar}>{ocupado ? 'Guardando…' : 'Confirmar'}</Boton>
      </>}>
      {pideTexto && (
        <Campo etiqueta={textoObligatorio ? 'Motivo (obligatorio)' : 'Comentario (opcional)'}>
          <textarea rows={3} autoFocus className={`${CLASE_CAMPO} resize-y`} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </Campo>
      )}

      {accion.tipo === 'cotizar' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-600">Proveedor <span className="text-rose-500">*</span></span>
              <SelectBuscable value={cot.proveedor_id} onChange={(v) => setCot({ ...cot, proveedor_id: v })} options={opcionesProv} placeholder="Buscar proveedor…" /></div>
            <Campo etiqueta="Fecha cotización"><input type="date" className={CLASE_CAMPO} value={cot.fecha} onChange={(e) => setCot({ ...cot, fecha: e.target.value })} /></Campo>
            <Campo etiqueta="Plazo de entrega (días)"><input type="number" min={0} className={CLASE_CAMPO} value={cot.plazo} onChange={(e) => setCot({ ...cot, plazo: e.target.value })} /></Campo>
            <Campo etiqueta="Validez (días)"><input type="number" min={0} className={CLASE_CAMPO} value={cot.validez} onChange={(e) => setCot({ ...cot, validez: e.target.value })} /></Campo>
            <Campo etiqueta="Forma de pago"><input className={CLASE_CAMPO} value={cot.forma_pago} onChange={(e) => setCot({ ...cot, forma_pago: e.target.value })} /></Campo>
            <Campo etiqueta="Observaciones" ancho><input className={CLASE_CAMPO} value={cot.observaciones} onChange={(e) => setCot({ ...cot, observaciones: e.target.value })} /></Campo>
          </div>
          <table className="w-full table-fixed text-sm">
            <colgroup><col /><col className="w-24" /><col className="w-36" /><col className="w-44" /><col className="w-32" /></colgroup>
            <thead className="bg-brand text-[11px] uppercase text-white"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-left"><th>Ítem</th><th className="!text-right">Cantidad</th><th className="!text-right">V. estimado</th><th>Valor unitario cotizado</th><th className="!text-right">Subtotal</th></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.id} className="border-t border-slate-100">
                <td className="truncate px-2 py-1.5" title={i.descripcion}>{i.descripcion}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{Number(i.cantidad)} {i.unidad}</td>
                <td className="px-2 py-1.5 text-right text-xs tabular-nums text-slate-500">{moneda(i.valor_unitario_estimado)}</td>
                <td className="px-2 py-1.5"><CampoMoneda value={valores[i.id] ?? ''} onChange={(v) => setValores({ ...valores, [i.id]: v })} /></td>
                <td className="px-2 py-1.5 text-right text-xs tabular-nums">{moneda(Number(i.cantidad) * (Number(valores[i.id]) || 0))}</td>
              </tr>
            ))}
              <tr className="border-t-2 bg-brand-50 font-bold text-brand"><td colSpan={4} className="px-2 py-2">TOTAL COTIZADO</td><td className="px-2 py-2 text-right tabular-nums">{moneda(totalCot)}</td></tr>
            </tbody>
          </table>
        </div>
      )}

      {accion.tipo === 'oc' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-brand-50 px-4 py-3 sm:col-span-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">N° de orden de compra (consecutivo automático)</div>
            <div className="text-2xl font-bold tabular-nums text-brand">{siguienteOC || '…'}</div>
            <div className="text-[11px] text-slate-500">Se confirma al emitir; si otra OC se emite al mismo tiempo, toma el siguiente número libre.</div>
          </div>
          <Campo etiqueta="Fecha de envío al proveedor"><input type="date" className={CLASE_CAMPO} value={oc.fecha_envio_oc} onChange={(e) => setOc({ ...oc, fecha_envio_oc: e.target.value, fecha_entrega_acordada: sumarDiasISO(e.target.value, plazo) })} /></Campo>
          <Campo etiqueta="Entrega acordada con el proveedor"><input type="date" className={CLASE_CAMPO} value={oc.fecha_entrega_acordada} onChange={(e) => setOc({ ...oc, fecha_entrega_acordada: e.target.value })} /></Campo>
          <p className="text-xs text-slate-500 sm:col-span-2">Al confirmar: se crea el registro en <b>Control de OC (CS-F-006)</b> con las Etapas 1 y 2, y se envía al proveedor <b>{r.cotizacion?.proveedor?.razon_social}</b> un correo con la orden de compra en PDF (valor {moneda(r.cotizacion?.valor_total)}).</p>
        </div>
      )}

      {accion.tipo === 'recibir' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Campo etiqueta="Bodega" requerido><select className={CLASE_CAMPO} value={rec.bodega_id} onChange={(e) => setRec({ ...rec, bodega_id: e.target.value })}>{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select></Campo>
            <Campo etiqueta="Fecha de recepción"><input type="date" className={CLASE_CAMPO} value={rec.fecha} onChange={(e) => setRec({ ...rec, fecha: e.target.value })} /></Campo>
            <Campo etiqueta="N° factura / remisión"><input className={CLASE_CAMPO} value={rec.factura} onChange={(e) => setRec({ ...rec, factura: e.target.value })} /></Campo>
            <Campo etiqueta="Observaciones"><input className={CLASE_CAMPO} value={rec.observaciones} onChange={(e) => setRec({ ...rec, observaciones: e.target.value })} /></Campo>
          </div>
          <table className="w-full table-fixed text-sm">
            <colgroup><col /><col className="w-28" /><col className="w-[34%]" /><col className="w-28" /></colgroup>
            <thead className="bg-brand text-[11px] uppercase text-white"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-left"><th>Ítem</th><th className="!text-right">Pendiente</th><th>Producto de inventario *</th><th>Recibe ahora</th></tr></thead>
            <tbody>{items.map((i) => {
              const pend = Number(i.cantidad) - Number(i.cantidad_recibida)
              return (
                <tr key={i.id} className={`border-t border-slate-100 ${pend <= 0 ? 'opacity-50' : ''}`}>
                  <td className="truncate px-2 py-1.5" title={i.descripcion}>{i.descripcion}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{pend} {i.unidad}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex gap-1">
                      <div className="min-w-0 flex-1"><SelectBuscable value={recItems[i.id]?.producto_id ?? ''} disabled={pend <= 0} options={opcionesProd} placeholder="Buscar producto…"
                        onChange={(v) => setRecItems({ ...recItems, [i.id]: { ...recItems[i.id], producto_id: v } })} /></div>
                      {!recItems[i.id]?.producto_id && pend > 0 && <button title="Crear producto con esta descripción" onClick={() => crearProducto(i.id)} className="shrink-0 rounded-lg border border-brand/30 px-2 text-brand hover:bg-brand-50"><Plus size={14} /></button>}
                    </div>
                  </td>
                  <td className="px-2 py-1.5"><input type="number" min={0} max={pend} step="any" disabled={pend <= 0} className={`${CLASE_CAMPO} text-right`} value={recItems[i.id]?.cantidad ?? ''}
                    onChange={(e) => setRecItems({ ...recItems, [i.id]: { ...recItems[i.id], cantidad: e.target.value } })} /></td>
                </tr>
              )
            })}</tbody>
          </table>
          <p className="text-xs text-slate-500">Cada cantidad recibida entra al inventario de la bodega seleccionada. Cuando se recibe todo, el control de OC pasa a Etapa 3 y el solicitante debe confirmar la recepción.</p>
        </div>
      )}
    </Modal>
  )
}

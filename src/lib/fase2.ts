// Fase 2 · Portal de solicitudes de compra (requerimientos), aprobación, cotización, OC, recepción
import { diasEntre } from './formato'
import { supabase } from './supabase'
import { hoyBogota } from './fechas'

export type EstadoReq =
  | 'pendiente_aprobacion' | 'devuelta' | 'rechazada' | 'aprobada' | 'en_cotizacion' | 'oc_emitida'
  | 'recibida_parcial' | 'recibida' | 'cerrada' | 'anulada'

export type ItemReq = {
  id: number; requerimiento_id: number; producto_id: number | null; descripcion: string; especificacion: string | null; cantidad: number; unidad: string
  valor_unitario_estimado: number | null; valor_unitario: number | null; cantidad_recibida: number; orden: number
  producto?: { codigo: string; descripcion: string } | null
}

export type Requerimiento = {
  id: number; consecutivo: string; fecha: string; solicitante_id: string; empresa: string; sede: string; proceso: string
  categoria: string; urgencia: string; fecha_requerida: string | null; justificacion: string; estado: EstadoReq
  aprobado_por: string | null; aprobado_at: string | null; comprador_id: string | null; solicitud_id: number | null
  conforme: boolean | null; conformidad_at: string | null; conformidad_obs: string | null; created_at: string; updated_at: string
  solicitante?: { nombre: string; email: string } | null
  items?: ItemReq[]
  cotizacion?: Cotizacion | null
  adjuntos?: { count: number }[]
  oc?: { numero_oc: string | null; fecha_envio_oc: string | null; fecha_entrega_acordada_proveedor: string | null; fecha_entrega_servicio: string | null } | null
}

export type Cotizacion = {
  id: number; requerimiento_id: number; proveedor_id: number; fecha: string; valor_total: number; plazo_entrega_dias: number | null
  forma_pago: string | null; validez_dias: number | null; observaciones: string | null
  proveedor?: { razon_social: string; nit: string } | null
}

export type EventoReq = { id: number; estado: string; comentario: string | null; created_at: string; notificado_at: string | null; usuario?: { nombre: string } | null }

export const SELECT_REQ = `*, solicitante:perfiles!requerimientos_solicitante_id_fkey(nombre, email),
  items:requerimiento_items(*, producto:productos(codigo, descripcion)),
  cotizacion:cotizaciones(*, proveedor:proveedores(razon_social, nit)),
  oc:solicitudes!requerimientos_solicitud_id_fkey(numero_oc, fecha_envio_oc, fecha_entrega_acordada_proveedor, fecha_entrega_servicio),
  adjuntos:requerimiento_adjuntos(count)`

// Para quien no es de compras (no puede leer proveedores ni el control F-006)
export const SELECT_REQ_BASICO = `*, solicitante:perfiles!requerimientos_solicitante_id_fkey(nombre, email),
  items:requerimiento_items(*, producto:productos(codigo, descripcion)),
  adjuntos:requerimiento_adjuntos(count)`

export const ESTADOS: Record<EstadoReq, { texto: string; clase: string; paso: number; ayuda: string }> = {
  pendiente_aprobacion: { texto: 'Pendiente de aprobación', clase: 'bg-sky-50 text-sky-700 border-sky-200', paso: 1, ayuda: 'Espera la aprobación del líder del proceso' },
  devuelta: { texto: 'Devuelta para ajustes', clase: 'bg-amber-50 text-amber-700 border-amber-200', paso: 1, ayuda: 'El aprobador pidió correcciones' },
  rechazada: { texto: 'Rechazada', clase: 'bg-rose-50 text-rose-700 border-rose-200', paso: 1, ayuda: 'La solicitud no fue aprobada' },
  aprobada: { texto: 'Aprobada · por cotizar', clase: 'bg-indigo-50 text-indigo-700 border-indigo-200', paso: 2, ayuda: 'Compras está cotizando' },
  en_cotizacion: { texto: 'Cotizada · por emitir OC', clase: 'bg-violet-50 text-violet-700 border-violet-200', paso: 3, ayuda: 'Cotización registrada; falta emitir la OC' },
  oc_emitida: { texto: 'OC emitida · en camino', clase: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200', paso: 4, ayuda: 'El proveedor tiene la orden de compra' },
  recibida_parcial: { texto: 'Recibida parcialmente', clase: 'bg-teal-50 text-teal-700 border-teal-200', paso: 5, ayuda: 'Llegó una parte del pedido' },
  recibida: { texto: 'Recibida · confirme', clase: 'bg-emerald-50 text-emerald-700 border-emerald-200', paso: 5, ayuda: 'Llegó completa; el solicitante debe confirmar' },
  cerrada: { texto: 'Cerrada', clase: 'bg-slate-100 text-slate-600 border-slate-200', paso: 6, ayuda: 'Recibido por el solicitante' },
  anulada: { texto: 'Anulada', clase: 'bg-slate-100 text-slate-400 border-slate-200', paso: 0, ayuda: 'Solicitud anulada' },
}

export const PASOS_REQ = ['Solicitud', 'Aprobación', 'Cotización', 'Orden de compra', 'Recepción', 'Conformidad']

export const UNIDADES = ['UNIDAD', 'CAJA', 'PAQUETE', 'RESMA', 'KIT', 'GALÓN', 'LITRO', 'KILO', 'METRO', 'PAR', 'ROLLO', 'FRASCO', 'SERVICIO']

export const valorEstimado = (r: Requerimiento) => (r.items ?? []).reduce((a, i) => a + Number(i.cantidad) * Number(i.valor_unitario_estimado ?? 0), 0)
export const valorCotizado = (r: Requerimiento) => (r.items ?? []).reduce((a, i) => a + Number(i.cantidad) * Number(i.valor_unitario ?? 0), 0)

/** Semáforo del tiempo meta: días hábiles no; días calendario desde la fecha base vs días de la urgencia */
export function semaforo(desde: string | null | undefined, diasMeta: number | undefined) {
  if (!desde || diasMeta === undefined) return null
  const transcurridos = diasEntre(desde.slice(0, 10), hoyBogota()) ?? 0
  const meta = Math.max(diasMeta, 0)
  const restante = meta - transcurridos
  const clase = restante < 0 ? 'bg-rose-50 text-rose-700 border-rose-200' : restante <= Math.max(1, Math.round(meta * 0.25)) ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
  const texto = restante < 0 ? `Vencida ${-restante} d` : restante === 0 ? 'Vence hoy' : `${restante} d restantes`
  return { transcurridos, restante, clase, texto }
}

/** Mensaje de error legible de una función RPC */
export const errorRpc = (e: { message?: string } | null) => (e?.message ?? 'Error desconocido').replace(/^.*?ERROR:\s*/, '')

/** Envía por correo los avisos de los eventos pendientes de la solicitud (no bloquea la pantalla) */
export async function avisar(requerimientoId: number) {
  const { error } = await supabase.functions.invoke('notificar-solicitud', { body: { requerimientoId } })
  if (error) console.warn('No se pudo enviar el aviso por correo', error)
}

export const nAdjuntos = (r: Requerimiento) => r.adjuntos?.[0]?.count ?? 0

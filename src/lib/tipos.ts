import type { Proveedor } from '../hooks/useCatalogos'

export type Solicitud = {
  id: number
  anio: number
  mes_entrega: number
  empresa: string
  sede: string
  proceso: string
  categoria: string
  numero_solicitud: string | null
  tipo_gestion: string
  tiempo_esperado_dias: number
  fecha_solicitud: string | null
  fecha_pactada_solicitante: string | null
  numero_oc: string | null
  valor_compra: number | null
  proveedor_id: number | null
  fecha_envio_oc: string | null
  fecha_entrega_acordada_proveedor: string | null
  fecha_entrega_servicio: string | null
  oportunidad_observaciones: string | null
  resumen_contenido: string | null
  observaciones: string | null
  cierre: string | null
  factura: string | null
  prioridad: 'Alta' | 'Media' | 'Baja' | null
  anulada: boolean
  tiempo_tramite_dias: number | null
  tiempo_entrega_solicitante: number | null
  dias_retraso_proveedor: number | null
  etapa: 1 | 2 | 3
  origen: 'app' | 'excel'
  created_at: string
  updated_at: string
  proveedor?: Pick<Proveedor, 'id' | 'nit' | 'razon_social' | 'correo'> | null
  evaluacion?: { id: number; puntaje: number | null } | null
}

export const SELECT_SOLICITUD = '*, proveedor:proveedores(id, nit, razon_social, correo), evaluacion:evaluaciones(id, puntaje)'

export type Evaluacion = {
  id: number
  solicitud_id: number | null
  proveedor_id: number
  numero_oc: string | null
  fecha_acuerdo: string | null
  fecha_recibido: string | null
  tiempo_entrega_dias: number | null
  numero_factura: string | null
  valor_factura: number | null
  tipo_evaluacion: string
  c1_cantidades: number | null
  c2_tiempo: number | null
  c3_estado: number | null
  c4_desabastecimiento: number | null
  c5_reclamos: number | null
  c6_efectividad: number | null
  puntaje: number | null
  observaciones: string | null
  origen: 'app' | 'excel'
  created_at: string
  proveedor?: Pick<Proveedor, 'id' | 'nit' | 'razon_social'> | null
  solicitud?: Pick<Solicitud, 'id' | 'proceso' | 'categoria' | 'numero_solicitud'> | null
}

export type Consolidado = {
  proveedor_id: number
  anio: number
  semestre: 1 | 2
  n_evaluaciones: number
  c1: number; c2: number; c3: number; c4: number; c5: number; c6: number
  puntaje: number
  categoria: 'Cumple' | 'Debe mejorar' | 'No cumple'
  valor_total: number
}

export type Reevaluacion = {
  id: number
  proveedor_id: number
  anio: number
  semestre: 1 | 2
  n_evaluaciones: number
  c1: number | null; c2: number | null; c3: number | null; c4: number | null; c5: number | null; c6: number | null
  puntaje: number | null
  categoria: string | null
  plan_mejora: string | null
  estado: 'borrador' | 'enviada'
  enviado_a: string | null
  enviado_at: string | null
}

/** Estado legible de una solicitud */
export function estadoSolicitud(s: Pick<Solicitud, 'anulada'> & { etapa: number }) {
  if (s.anulada) return { texto: 'Anulada', clase: 'bg-slate-100 text-slate-500 border-slate-200' }
  if (s.etapa === 1) return { texto: 'Etapa 1 · Solicitud', clase: 'bg-sky-50 text-sky-700 border-sky-200' }
  if (s.etapa === 2) return { texto: 'Etapa 2 · Con proveedor', clase: 'bg-violet-50 text-violet-700 border-violet-200' }
  return { texto: 'Etapa 3 · Entregada', clase: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
}

/** Fondo de la fila según la etapa (mismos colores del panel de etapas y del formulario) */
export function fondoEtapa(s: Pick<Solicitud, 'anulada' | 'etapa'>, i: number) {
  const base = 'border-t border-white/70 cursor-pointer transition-colors border-l-4'
  if (s.anulada) return `${base} border-l-slate-300 bg-slate-100 hover:bg-slate-200/70 opacity-60`
  if (s.etapa === 1) return `${base} border-l-sky-400 ${i % 2 ? 'bg-sky-100/70' : 'bg-sky-50'} hover:bg-sky-200/60`
  if (s.etapa === 2) return `${base} border-l-violet-400 ${i % 2 ? 'bg-violet-100/70' : 'bg-violet-50'} hover:bg-violet-200/60`
  return `${base} border-l-emerald-400 ${i % 2 ? 'bg-emerald-100/60' : 'bg-emerald-50/70'} hover:bg-emerald-200/50`
}

/** Oportunidad frente a la fecha pactada con el solicitante (columna T) */
export function oportunidad(t: number | null | undefined) {
  if (t === null || t === undefined) return null
  if (t <= 0) return { texto: t === 0 ? 'A tiempo' : `${Math.abs(t)} d antes`, clase: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
  if (t <= 2) return { texto: `${t} d tarde`, clase: 'bg-amber-50 text-amber-700 border-amber-200' }
  return { texto: `${t} d tarde`, clase: 'bg-rose-50 text-rose-700 border-rose-200' }
}

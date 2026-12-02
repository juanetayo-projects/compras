// Reglas del formato RED-GCS-F-006 / F-012 / F-014 (Compras y Suministros)

export type Rol = 'administrador' | 'coordinador' | 'auxiliar' | 'solicitante'
export const ROLES: Rol[] = ['administrador', 'coordinador', 'auxiliar', 'solicitante']
export const ROLES_LABEL: Record<Rol, string> = {
  administrador: 'Administrador',
  coordinador: 'Coordinador de compras',
  auxiliar: 'Auxiliar de compras',
  solicitante: 'Solicitante',
}
export const ROLES_DESCRIPCION: Record<Rol, string> = {
  administrador: 'Acceso total, incluidos usuarios.',
  coordinador: 'Etapas 1-3, calificación de proveedores, reevaluación, envío de cartas y catálogos.',
  auxiliar: 'Registra y actualiza las etapas 1-3, cotizaciones, OC, recepciones e inventario.',
  solicitante: 'Colaborador que crea solicitudes de compra y confirma la recepción; si se autoriza, aprueba las de sus procesos.',
}

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
export const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

export const ETAPAS = [
  { n: 1, titulo: 'Solicitud', detalle: 'Registro de la solicitud de compra', pendiente: 'Pendiente gestión con proveedor' },
  { n: 2, titulo: 'Gestión con proveedor', detalle: 'Orden de compra y fechas de entrega', pendiente: 'Pendiente entrega' },
  { n: 3, titulo: 'Entrega', detalle: 'Entrega real al servicio solicitante', pendiente: 'Entregada' },
] as const

// Criterios de evaluación (hoja "Validadores" y RED-GCS-F-012). Pesos suman 100 %.
export type ClaveCriterio = 'c1_cantidades' | 'c2_tiempo' | 'c3_estado' | 'c4_desabastecimiento' | 'c5_reclamos' | 'c6_efectividad'
export const CRITERIOS: { clave: ClaveCriterio; corto: 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6'; titulo: string; peso: number; opciones: Record<1 | 2 | 3, string> }[] = [
  {
    clave: 'c1_cantidades', corto: 'c1', titulo: 'Cantidades y referencias entregadas', peso: 0.2,
    opciones: { 3: 'Completas', 2: 'Parciales y programando entrega posterior', 1: 'Parciales sin entrega posterior' },
  },
  {
    clave: 'c2_tiempo', corto: 'c2', titulo: 'Tiempo de entrega o prestación del servicio', peso: 0.3,
    opciones: {
      3: 'Entrega en el tiempo requerido / pactado',
      2: 'Entrega 1 y 2 días después del tiempo requerido / pactado',
      1: 'Entrega de 3 días en adelante después del tiempo requerido / pactado',
    },
  },
  {
    clave: 'c3_estado', corto: 'c3', titulo: 'Estado de recepción de productos y/o servicios', peso: 0.3,
    opciones: {
      3: 'Empaque y productos en buenas condiciones / servicio cumple lo pactado',
      2: 'Avería en empaque pero no en productos / servicio cumple parcialmente',
      1: 'Avería en empaque y en productos / servicio no cumple lo pactado',
    },
  },
  {
    clave: 'c4_desabastecimiento', corto: 'c4', titulo: 'Opciones frente a desabastecimiento', peso: 0.1,
    opciones: {
      3: 'Reporta desabastecimiento oportuno y presenta homologaciones',
      2: 'Reporta desabastecimiento oportuno en el mercado',
      1: 'No reporta desabastecimiento oportuno en el mercado',
    },
  },
  {
    clave: 'c5_reclamos', corto: 'c5', titulo: 'Generación de reclamos y/o devoluciones', peso: 0.05,
    opciones: { 3: 'Cero reclamos o devoluciones', 2: 'Se genera devolución o reclamo', 1: 'Se presentan reclamos y devoluciones' },
  },
  {
    clave: 'c6_efectividad', corto: 'c6', titulo: 'Efectividad de reclamos y/o devoluciones reportados', peso: 0.05,
    opciones: {
      3: 'Acepta devoluciones y/o repone oportunamente los productos no conformes',
      2: 'Acepta devoluciones sin reposición de productos no conformes',
      1: 'No acepta devoluciones ni repone productos no conformes',
    },
  },
]

export type Categoria = 'Cumple' | 'Debe mejorar' | 'No cumple'

/** Rangos RED-GCS-F-012: 2,50–3,00 Cumple · 2,00–2,49 Debe mejorar · 1,00–1,99 No cumple */
export function categoriaDe(p: number | null | undefined): Categoria | null {
  if (p === null || p === undefined || Number.isNaN(p)) return null
  if (p >= 2.5) return 'Cumple'
  if (p >= 2) return 'Debe mejorar'
  return 'No cumple'
}

export const ACCION_CATEGORIA: Record<Categoria, string> = {
  Cumple: 'Cumple satisfactoriamente.',
  'Debe mejorar': 'Emitir plan de mejora.',
  'No cumple': 'Proveedor de riesgo, emitir plan de mejora.',
}

export const COLOR_CATEGORIA: Record<Categoria, { badge: string; hex: string }> = {
  Cumple: { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', hex: '#059669' },
  'Debe mejorar': { badge: 'bg-amber-50 text-amber-700 border-amber-200', hex: '#D97706' },
  'No cumple': { badge: 'bg-rose-50 text-rose-700 border-rose-200', hex: '#E11D48' },
}

/** Colores del cuadro "Categoría del proveedor" del formato F-012 / F-014 (Excel) */
export const RANGOS_CATEGORIA: { categoria: Categoria; rango: string; fondo: string; texto: string }[] = [
  { categoria: 'Cumple', rango: '2,50 – 3,00', fondo: '#00B050', texto: '#000000' },
  { categoria: 'Debe mejorar', rango: '2,00 – 2,49', fondo: '#FFFF00', texto: '#000000' },
  { categoria: 'No cumple', rango: '1,00 – 1,99', fondo: '#FF0000', texto: '#000000' },
]

export function puntajeDe(c: Partial<Record<ClaveCriterio, number | null>>): number | null {
  let total = 0
  for (const k of CRITERIOS) {
    const v = c[k.clave]
    if (!v) return null
    total += v * k.peso
  }
  return Math.round(total * 100) / 100
}

/** Criterio 2 sugerido a partir de los días de retraso frente a la fecha acordada con el proveedor */
export function sugerirTiempo(diasRetraso: number | null | undefined): 1 | 2 | 3 | null {
  if (diasRetraso === null || diasRetraso === undefined) return null
  if (diasRetraso <= 0) return 3
  if (diasRetraso <= 2) return 2
  return 1
}

export const PRIORIDADES = ['Alta', 'Media', 'Baja'] as const

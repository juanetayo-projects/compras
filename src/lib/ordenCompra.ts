// Orden de compra en PDF (plantilla provisional mientras llega la oficial)
import { supabase } from './supabase'
import { fechaCorta, moneda } from './formato'
import type { Requerimiento } from './fase2'

export type ProveedorOC = { nit: string; razon_social: string; correo: string | null; correo_copia: string | null; contacto: string | null; telefono: string | null; direccion: string | null; ciudad: string | null }
export type DatosOC = { r: Requerimiento; proveedor: ProveedorOC; comprador: string; firma1Nombre: string; firma1Cargo: string; firma2Nombre: string; firma2Cargo: string }

const AZUL = '#0D2D6B'
const BORDE = '#94A3B8'

async function imagenBase64(ruta: string) {
  const resp = await fetch(`${import.meta.env.BASE_URL}${ruta}`)
  const buf = new Uint8Array(await resp.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i])
  return `data:image/png;base64,${btoa(bin)}`
}

async function pdfMake() {
  const mod = await import('pdfmake/build/pdfmake')
  const fuentes = await import('pdfmake/build/vfs_fonts')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pm = ((mod as any).default ?? mod) as any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const f = fuentes as any
  pm.vfs = f.pdfMake?.vfs ?? f.default?.pdfMake?.vfs ?? f.default?.vfs ?? f.vfs
  return pm
}

/** Carga lo necesario para la OC: solicitud completa, proveedor y parámetros de firmas */
export async function cargarDatosOC(requerimientoId: number, comprador: string): Promise<DatosOC> {
  const { data: r, error } = await supabase.from('requerimientos')
    .select(`*, solicitante:perfiles!requerimientos_solicitante_id_fkey(nombre, email), items:requerimiento_items(*),
      cotizacion:cotizaciones(*, proveedor:proveedores(nit, razon_social, correo, correo_copia, contacto, telefono, direccion, ciudad)),
      oc:solicitudes!requerimientos_solicitud_id_fkey(numero_oc, fecha_envio_oc, fecha_entrega_acordada_proveedor, fecha_entrega_servicio)`)
    .eq('id', requerimientoId).single()
  if (error || !r) throw new Error(error?.message ?? 'Solicitud no encontrada')
  const { data: par } = await supabase.from('parametros').select('clave, valor')
  const p = Object.fromEntries((par ?? []).map((x) => [x.clave, x.valor]))
  const req = r as unknown as Requerimiento & { cotizacion: { proveedor: ProveedorOC } }
  return { r: req, proveedor: req.cotizacion.proveedor, comprador, firma1Nombre: p.firma1_nombre ?? '', firma1Cargo: p.firma1_cargo ?? '', firma2Nombre: p.firma2_nombre ?? '', firma2Cargo: p.firma2_cargo ?? '' }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function definicion(d: DatosOC): Promise<any> {
  const { r, proveedor: pv } = d
  const logo = await imagenBase64('images/logo_cacsb2.png').catch(() => null)
  const items = (r.items ?? []).slice().sort((a, b) => a.orden - b.orden)
  const total = items.reduce((a, i) => a + Number(i.cantidad) * Number(i.valor_unitario ?? 0), 0)
  const c = (text: string, extra: Record<string, unknown> = {}) => ({ text, fontSize: 8.5, margin: [4, 3, 4, 3], ...extra })
  const et = (text: string) => c(text, { bold: true, fillColor: '#EAF0FA', color: AZUL })
  const lay = { hLineColor: BORDE, vLineColor: BORDE }
  return {
    pageSize: 'LETTER', pageMargins: [36, 34, 36, 40],
    footer: (pag: number, tot: number) => ({ text: `Orden de compra ${r.oc?.numero_oc ?? ''} · Clínica CAC Santa Bárbara · Página ${pag} de ${tot}`, alignment: 'center', fontSize: 7, color: '#64748B', margin: [0, 12, 0, 0] }),
    content: [
      {
        table: { widths: [120, '*', 150], body: [[
          logo ? { image: logo, width: 100, margin: [4, 6, 4, 6], rowSpan: 3 } : { text: 'CAC', rowSpan: 3 },
          { stack: [{ text: 'ORDEN DE COMPRA', bold: true, fontSize: 15, color: AZUL }, { text: 'Proceso de Compras y Suministros', fontSize: 8, color: '#64748B' }], alignment: 'center', rowSpan: 3, margin: [0, 12, 0, 0] },
          { text: [{ text: 'N° ', fontSize: 9 }, { text: r.oc?.numero_oc ?? '—', bold: true, fontSize: 14, color: AZUL }], alignment: 'center', margin: [0, 4, 0, 2] },
        ], [{}, {}, c(`Fecha: ${fechaCorta(r.oc?.fecha_envio_oc)}`, { alignment: 'center' })], [{}, {}, c(`Solicitud: ${r.consecutivo}`, { alignment: 'center' })]] },
        layout: lay,
      },
      {
        margin: [0, 10, 0, 0],
        columns: [
          { width: '*', table: { widths: [70, '*'], body: [
            [{ text: 'PROVEEDOR', colSpan: 2, bold: true, color: 'white', fillColor: AZUL, fontSize: 8.5, margin: [4, 3, 4, 3] }, {}],
            [et('Razón social'), c(pv.razon_social, { bold: true })], [et('NIT'), c(pv.nit)], [et('Contacto'), c(pv.contacto ?? '—')],
            [et('Teléfono'), c(pv.telefono ?? '—')], [et('Correo'), c(pv.correo ?? '—')], [et('Dirección'), c([pv.direccion, pv.ciudad].filter(Boolean).join(' · ') || '—')],
          ] }, layout: lay },
          { width: 10, text: '' },
          { width: '*', table: { widths: [82, '*'], body: [
            [{ text: 'COMPRADOR · ENTREGA', colSpan: 2, bold: true, color: 'white', fillColor: AZUL, fontSize: 8.5, margin: [4, 3, 4, 3] }, {}],
            [et('Empresa'), c(r.empresa)], [et('Sede de entrega'), c(r.sede)], [et('Proceso'), c(r.proceso)],
            [et('Entrega acordada'), c(fechaCorta(r.oc?.fecha_entrega_acordada_proveedor), { bold: true })],
            [et('Forma de pago'), c(r.cotizacion?.forma_pago ?? '—')], [et('Comprador'), c(d.comprador)],
          ] }, layout: lay },
        ],
      },
      { margin: [0, 12, 0, 0], table: { widths: ['*'], body: [[{ text: 'DETALLE DE LA COMPRA', bold: true, color: 'white', fillColor: AZUL, alignment: 'center', fontSize: 9, margin: [0, 3, 0, 3] }]] }, layout: 'noBorders' },
      {
        table: {
          headerRows: 1, widths: [18, '*', 46, 46, 70, 76],
          body: [
            [et('#'), et('Producto o servicio · especificación'), et('Cant.'), et('Unidad'), et('Valor unitario'), et('Subtotal')],
            ...items.map((i, n) => [c(String(n + 1), { alignment: 'center' }),
              { stack: [{ text: i.descripcion, bold: true, fontSize: 8.5 }, ...(i.especificacion ? [{ text: i.especificacion, fontSize: 7.5, color: '#475569' }] : [])], margin: [4, 3, 4, 3] },
              c(String(Number(i.cantidad)), { alignment: 'right' }), c(i.unidad), c(moneda(i.valor_unitario), { alignment: 'right' }),
              c(moneda(Number(i.cantidad) * Number(i.valor_unitario ?? 0)), { alignment: 'right' })]),
            [{ text: 'TOTAL ORDEN DE COMPRA', colSpan: 5, bold: true, alignment: 'right', fontSize: 9, margin: [4, 4, 4, 4], fillColor: '#EAF0FA' }, {}, {}, {}, {},
              { text: moneda(total), bold: true, alignment: 'right', fontSize: 10, color: AZUL, margin: [4, 4, 4, 4], fillColor: '#EAF0FA' }],
          ],
        },
        layout: { ...lay, fillColor: (row: number) => (row > 0 && row % 2 === 0 ? '#F7F9FD' : null) },
      },
      { text: 'Valores según la cotización del proveedor. Incluya el número de esta orden de compra en la factura y en la remisión de entrega.', fontSize: 7.5, color: '#475569', margin: [0, 4, 0, 0] },
      { text: 'CONDICIONES', bold: true, color: AZUL, fontSize: 9, margin: [0, 12, 0, 4] },
      { ul: [
        `Entregar en la sede ${r.sede} a más tardar el ${fechaCorta(r.oc?.fecha_entrega_acordada_proveedor)}. Si no puede cumplir la fecha, avise con anticipación.`,
        'Los productos deben llegar completos, en buen estado y en el empaque original; si hay desabastecimiento, informe de inmediato y presente alternativas.',
        'Esta orden se evalúa con los criterios de seguimiento a proveedores (cantidades, oportunidad, estado de recepción, desabastecimiento, reclamos y efectividad).',
        r.cotizacion?.observaciones ? `Observaciones: ${r.cotizacion.observaciones}` : 'Sin observaciones adicionales.',
      ], fontSize: 8, color: '#334155' },
      {
        margin: [0, 40, 0, 0],
        columns: [
          { width: '*', stack: [{ canvas: [{ type: 'line', x1: 10, y1: 0, x2: 220, y2: 0, lineWidth: 0.8 }] }, { text: d.firma2Nombre, bold: true, fontSize: 9, margin: [10, 4, 0, 0] }, { text: d.firma2Cargo, fontSize: 8, margin: [10, 0, 0, 0] }] },
          { width: '*', stack: [{ canvas: [{ type: 'line', x1: 10, y1: 0, x2: 220, y2: 0, lineWidth: 0.8 }] }, { text: d.firma1Nombre, bold: true, fontSize: 9, margin: [10, 4, 0, 0] }, { text: d.firma1Cargo, fontSize: 8, margin: [10, 0, 0, 0] }] },
        ],
      },
    ],
    defaultStyle: { fontSize: 8.5 },
  }
}

export const nombreArchivoOC = (d: DatosOC) => `OC_${d.r.oc?.numero_oc ?? ''}_${d.proveedor.razon_social.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 30)}.pdf`

export async function descargarOC(d: DatosOC) {
  const pm = await pdfMake()
  pm.createPdf(await definicion(d)).download(nombreArchivoOC(d))
}

export async function ocBase64(d: DatosOC): Promise<string> {
  const pm = await pdfMake()
  return await pm.createPdf(await definicion(d)).getBase64()
}

/** Genera el PDF y lo envía al proveedor por correo (Edge Function enviar-oc-proveedor) */
export async function enviarOCProveedor(requerimientoId: number, comprador: string) {
  const datos = await cargarDatosOC(requerimientoId, comprador)
  if (!datos.proveedor.correo) throw new Error('El proveedor no tiene correo registrado. Complételo en Proveedores y reenvíe la OC.')
  const pdfBase64 = await ocBase64(datos)
  const { data, error } = await supabase.functions.invoke('enviar-oc-proveedor', { body: { requerimientoId, pdfBase64, archivo: nombreArchivoOC(datos) } })
  if (error) {
    const detalle = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(detalle?.error ?? error.message)
  }
  if (data?.error) throw new Error(data.error)
  return data.destinatarios as string
}

/** PDF de la OC como URL local (para la vista previa) */
export async function ocBlobUrl(d: DatosOC): Promise<string> {
  const pm = await pdfMake()
  const blob: Blob = await pm.createPdf(await definicion(d)).getBlob()
  return URL.createObjectURL(blob)
}

export type VistaCorreoOC = { asunto: string; html: string; destinatarios: string; copia: string }

/** Correo tal como lo recibirá el proveedor (lo arma la Edge Function, sin enviarlo) */
export async function vistaPreviaCorreoOC(requerimientoId: number): Promise<VistaCorreoOC> {
  const { data, error } = await supabase.functions.invoke('enviar-oc-proveedor', { body: { requerimientoId, vistaPrevia: true } })
  if (error) {
    const detalle = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(detalle?.error ?? error.message)
  }
  if (data?.error) throw new Error(data.error)
  return data as VistaCorreoOC
}

/** Envía el correo con el PDF ya generado */
export async function enviarCorreoOC(requerimientoId: number, pdfBase64: string, archivo: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('enviar-oc-proveedor', { body: { requerimientoId, pdfBase64, archivo } })
  if (error) {
    const detalle = await (error as { context?: Response }).context?.json?.().catch(() => null)
    const estado = (error as { context?: Response }).context?.status
    throw new Error(`${detalle?.error ?? error.message}${estado ? ` (HTTP ${estado})` : ''}`)
  }
  if (data?.error) throw new Error(data.error)
  return data.destinatarios as string
}

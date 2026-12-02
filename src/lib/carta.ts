// Carta RED-GCS-F-014 "Resultado reevaluación del proveedor" → PDF (pdfmake)
import { ACCION_CATEGORIA, CRITERIOS, RANGOS_CATEGORIA, categoriaDe, type Categoria } from './constantes'
import { puntajeTxt } from './formato'

export type DatosCarta = {
  nit: string
  razonSocial: string
  categoriaSuministro: string
  anio: number
  semestre: 1 | 2
  nEvaluaciones: number
  criterios: (number | null)[] // promedio 1..3 de cada criterio
  puntaje: number | null
  planMejora: string
  firma1Nombre: string; firma1Cargo: string; firma2Nombre: string; firma2Cargo: string
  correosContacto: string
}

/** Aporte del criterio a la calificación (promedio × peso), como en RED-GCS-F-012 */
export const ponderado = (v: number | null | undefined, peso: number) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * peso * 100) / 100)

export const periodoTexto = (anio: number, semestre: 1 | 2) => `${semestre === 1 ? 'primer' : 'segundo'} semestre (${semestre === 1 ? 'enero – junio' : 'julio – diciembre'}) de ${anio}`

export function textoResultado(d: DatosCarta) {
  const cat = categoriaDe(d.puntaje)
  return `El resultado obtenido en la reevaluación fue de ${puntajeTxt(d.puntaje)} sobre 3,0, lo cual lo ubica en la categoría ${cat?.toUpperCase() ?? '—'} frente a los requisitos para asegurar la calidad del servicio.` +
    (cat === 'Cumple'
      ? ' Lo invitamos a que siga mejorando, debido a que cuenta con puntos fuertes que lo llevaron a obtener la calificación mencionada.'
      : ' Le solicitamos presentar un plan de mejora frente a los criterios con menor calificación.')
}

export const TEXTO_SALUDO = (d: DatosCarta) =>
  `Reciba un cordial saludo.\n\nComo aliados estratégicos de la Clínica CAC Santa Bárbara, le informamos sobre la reevaluación de proveedores que realizamos en la institución dando cumplimiento a la NTC ISO 9001:2015.\n\n` +
  `De acuerdo con esto, se presentan los resultados obtenidos del seguimiento semestral, en el cual se realizó una ponderación de las compras efectuadas durante el ${periodoTexto(d.anio, d.semestre)} (${d.nEvaluaciones} ${d.nEvaluaciones === 1 ? 'orden de compra calificada' : 'órdenes de compra calificadas'}). ` +
  `Esta reevaluación considera los criterios: 1. Cantidades y referencias entregadas, 2. Tiempo de entrega o prestación del servicio, 3. Estado de recepción de productos y/o servicios, 4. Opciones frente a desabastecimiento, 5. Generación de reclamos y/o devoluciones, 6. Efectividad de reclamos y/o devoluciones reportados.\n\n` +
  'Aspectos que permiten evaluar la capacidad que tienen nuestros proveedores para cumplir con los requerimientos expresados por nuestra empresa.'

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

const AZUL = '#0D2D6B'
const BORDE = '#94A3B8'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function definicion(d: DatosCarta): Promise<any> {
  const logo = await imagenBase64('images/logo_cacsb2.png').catch(() => null)
  const cat = categoriaDe(d.puntaje)
  const celda = (text: string, extra: Record<string, unknown> = {}) => ({ text, fontSize: 9, margin: [4, 3, 4, 3], ...extra })
  const marca = (c: Categoria) => (cat === c ? 'X' : '')
  return {
    pageSize: 'LETTER',
    pageMargins: [40, 36, 40, 40],
    content: [
      {
        table: {
          widths: [110, '*', 130],
          body: [[
            logo ? { image: logo, width: 95, margin: [4, 6, 4, 6], rowSpan: 3 } : { text: 'CAC', rowSpan: 3 },
            { text: 'RESULTADO REEVALUACIÓN DEL PROVEEDOR', bold: true, color: AZUL, alignment: 'center', fontSize: 12, rowSpan: 3, margin: [0, 18, 0, 0] },
            celda('CÓDIGO: RED-GCS-F-014', { fontSize: 8 }),
          ], [{}, {}, celda('VERSIÓN: 01', { fontSize: 8 })], [{}, {}, celda('VIGENCIA: 10 enero 2024', { fontSize: 8 })]],
        },
        layout: { hLineColor: BORDE, vLineColor: BORDE },
      },
      { margin: [0, 12, 0, 0], table: { widths: ['*'], body: [[{ text: 'REGISTRO REEVALUACIÓN DEL PROVEEDOR', bold: true, color: 'white', fillColor: AZUL, alignment: 'center', fontSize: 10, margin: [0, 3, 0, 3] }]] }, layout: 'noBorders' },
      {
        table: {
          widths: [150, '*'],
          body: [
            [celda('NIT', { bold: true, fillColor: '#EAF0FA' }), celda(d.nit)],
            [celda('RAZÓN SOCIAL', { bold: true, fillColor: '#EAF0FA' }), celda(d.razonSocial)],
            [celda('CATEGORÍA DE SUMINISTRO', { bold: true, fillColor: '#EAF0FA' }), celda(d.categoriaSuministro || '—')],
          ],
        },
        layout: { hLineColor: BORDE, vLineColor: BORDE },
      },
      { text: TEXTO_SALUDO(d), fontSize: 9.5, alignment: 'justify', margin: [0, 12, 0, 10], lineHeight: 1.15 },
      {
        columns: [{ width: '*', text: '' }, {
          width: 260,
          table: {
            widths: ['*', 90],
            body: [
              [{ text: 'Categoría del proveedor', colSpan: 2, bold: true, color: 'white', fillColor: AZUL, alignment: 'center', fontSize: 9, margin: [0, 3, 0, 3] }, {}],
              ...RANGOS_CATEGORIA.map((r) => [
                celda(r.categoria, { bold: true, alignment: 'center' }),
                celda(r.rango, { alignment: 'center', fillColor: r.fondo, color: r.texto, bold: cat === r.categoria }),
              ]),
            ],
          },
          layout: { hLineColor: BORDE, vLineColor: BORDE },
        }, { width: '*', text: '' }],
      },
      { margin: [0, 12, 0, 0], table: { widths: ['*'], body: [[{ text: 'REEVALUACIÓN', bold: true, color: 'white', fillColor: AZUL, alignment: 'center', fontSize: 10, margin: [0, 3, 0, 3] }]] }, layout: 'noBorders' },
      {
        table: {
          widths: [22, '*', 58, 42, 62],
          body: [
            [celda('N°', { bold: true, fillColor: '#EAF0FA' }), celda('Criterios', { bold: true, fillColor: '#EAF0FA' }),
              celda('Promedio (1-3)', { bold: true, fillColor: '#EAF0FA', alignment: 'center' }), celda('Peso', { bold: true, fillColor: '#EAF0FA', alignment: 'center' }),
              celda('Resultado', { bold: true, fillColor: '#EAF0FA', alignment: 'center' })],
            ...CRITERIOS.map((c, i) => [celda(String(i + 1), { alignment: 'center' }), celda(c.titulo),
              celda(puntajeTxt(d.criterios[i]), { alignment: 'center' }), celda(`${Math.round(c.peso * 100)} %`, { alignment: 'center' }),
              celda(puntajeTxt(ponderado(d.criterios[i], c.peso)), { alignment: 'center', bold: true })]),
            [{ text: 'CALIFICACIÓN PROVEEDOR', colSpan: 3, bold: true, fontSize: 9.5, margin: [4, 4, 4, 4], fillColor: '#EAF0FA' }, {}, {},
              celda('100 %', { alignment: 'center', bold: true, fillColor: '#EAF0FA' }),
              { text: puntajeTxt(d.puntaje), bold: true, alignment: 'center', fontSize: 11, color: AZUL, margin: [0, 3, 0, 3], fillColor: '#EAF0FA' }],
          ],
        },
        layout: { hLineColor: BORDE, vLineColor: BORDE },
      },
      { text: textoResultado(d), fontSize: 9.5, alignment: 'justify', margin: [0, 10, 0, 4] },
      { text: `En caso de dudas o comentarios por favor contactarse a los siguientes correos electrónicos: ${d.correosContacto}`, fontSize: 9.5, margin: [0, 0, 0, 10] },
      {
        table: {
          widths: ['*', 40, 170],
          body: [
            [celda('CATEGORÍA DEL PROVEEDOR', { bold: true, fillColor: '#EAF0FA' }), celda('', { fillColor: '#EAF0FA' }), celda('ACCIÓN', { bold: true, fillColor: '#EAF0FA' })],
            ...(['Cumple', 'Debe mejorar', 'No cumple'] as Categoria[]).map((c) => [
              celda(c), celda(marca(c), { alignment: 'center', bold: true, color: AZUL }), celda(cat === c ? ACCION_CATEGORIA[c] : ''),
            ]),
          ],
        },
        layout: { hLineColor: BORDE, vLineColor: BORDE },
      },
      { margin: [0, 12, 0, 0], table: { widths: ['*'], body: [[{ text: 'PLAN DE MEJORA', bold: true, color: 'white', fillColor: AZUL, alignment: 'center', fontSize: 10, margin: [0, 3, 0, 3] }]] }, layout: 'noBorders' },
      {
        table: { widths: ['*'], heights: [50], body: [[celda(d.planMejora || (cat === 'Cumple' ? 'No aplica.' : ''))]] },
        layout: { hLineColor: BORDE, vLineColor: BORDE },
      },
      {
        margin: [0, 40, 0, 0],
        columns: [
          { width: '*', stack: [{ canvas: [{ type: 'line', x1: 20, y1: 0, x2: 220, y2: 0, lineWidth: 0.8 }] }, { text: d.firma1Nombre, bold: true, fontSize: 9.5, margin: [20, 4, 0, 0] }, { text: d.firma1Cargo, fontSize: 8.5, margin: [20, 0, 0, 0] }] },
          { width: '*', stack: [{ canvas: [{ type: 'line', x1: 20, y1: 0, x2: 220, y2: 0, lineWidth: 0.8 }] }, { text: d.firma2Nombre, bold: true, fontSize: 9.5, margin: [20, 4, 0, 0] }, { text: d.firma2Cargo, fontSize: 8.5, margin: [20, 0, 0, 0] }] },
        ],
      },
    ],
    defaultStyle: { fontSize: 9.5 },
  }
}

export const nombreArchivoCarta = (d: DatosCarta) =>
  `Reevaluacion_${d.razonSocial.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40)}_${d.anio}-S${d.semestre}.pdf`

export async function descargarCarta(d: DatosCarta) {
  const pm = await pdfMake()
  pm.createPdf(await definicion(d)).download(nombreArchivoCarta(d))
}

/** PDF en base64 (adjunto del correo) */
export async function cartaBase64(d: DatosCarta): Promise<string> {
  const pm = await pdfMake()
  const doc = pm.createPdf(await definicion(d))
  // pdfmake 0.3: getBase64() devuelve una promesa
  return await doc.getBase64()
}

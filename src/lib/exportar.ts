async function logoBase64(): Promise<string> {
  const resp = await fetch(`${import.meta.env.BASE_URL}images/logo_cacsb2.png`)
  const buf = await resp.arrayBuffer()
  let binary = ''
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function descargar(blob: Blob, archivo: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = archivo
  a.click()
  URL.revokeObjectURL(url)
}

export type ColumnaExcel = { header: string; key: string; width?: number; tipo?: 'moneda' | 'numero' }

/**
 * Excel con encabezado institucional: logo, institución, título del informe,
 * filtros aplicados y fecha de generación; títulos de columna fijos y con filtro.
 */
export async function exportarExcel(
  nombre: string,
  titulo: string,
  filtrosTexto: string,
  columnas: ColumnaExcel[],
  filas: Record<string, unknown>[],
  coloresFila?: (string | undefined)[],
) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Compras y Seguimiento a Proveedores — CAC Santa Bárbara'
  const ws = wb.addWorksheet('Datos', { views: [{ state: 'frozen', ySplit: 6 }] })
  const ultima = Math.max(columnas.length, 4)
  columnas.forEach((c, i) => { ws.getColumn(i + 1).width = c.width ?? 20 })

  // Encabezado: logo en A1:B4 y textos desde la columna C
  const logo64 = await logoBase64().catch(() => null)
  if (logo64) {
    const imgId = wb.addImage({ base64: `data:image/png;base64,${logo64}`, extension: 'png' })
    // El logo ocupa las columnas A y B: se ajusta a su ancho para no tapar el título (columna C)
    const anchoAB = ((columnas[0]?.width ?? 20) + (columnas[1]?.width ?? 20)) * 7
    const ancho = Math.max(90, Math.min(150, anchoAB - 8))
    ws.addImage(imgId, { tl: { col: 0.1, row: 0.2 }, ext: { width: ancho, height: Math.round(ancho * 52 / 150) } })
  }
  const texto = (fila: number, valor: string, fuente: Partial<import('exceljs').Font>, alto: number) => {
    ws.mergeCells(fila, 3, fila, ultima)
    const celda = ws.getCell(fila, 3)
    celda.value = valor
    celda.font = fuente
    celda.alignment = { vertical: 'middle', horizontal: 'left' }
    ws.getRow(fila).height = alto
  }
  texto(1, 'CLÍNICA CAC SANTA BÁRBARA · PROCESO DE COMPRAS Y SUMINISTROS', { bold: true, size: 9, color: { argb: 'FF64748B' } }, 16)
  texto(2, titulo, { bold: true, size: 15, color: { argb: 'FF0D2D6B' } }, 24)
  texto(3, filtrosTexto, { italic: true, size: 9, color: { argb: 'FF475569' } }, 15)
  texto(4, `Generado: ${new Date().toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short' })} · ${filas.length} registros`, { size: 8, color: { argb: 'FF94A3B8' } }, 14)
  // Línea institucional bajo el encabezado
  for (let c = 1; c <= ultima; c++) ws.getCell(5, c).border = { top: { style: 'medium', color: { argb: 'FF0D2D6B' } } }
  ws.getRow(5).height = 6

  const encabezado = ws.getRow(6)
  columnas.forEach((c, i) => {
    const celda = encabezado.getCell(i + 1)
    celda.value = c.header
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D2D6B' } }
    celda.font = { color: { argb: 'FFFFFFFF' }, bold: true, size: 10 }
    celda.alignment = { vertical: 'middle', horizontal: c.tipo ? 'right' : 'left', wrapText: true }
  })
  encabezado.height = 30

  filas.forEach((f, i) => {
    const row = ws.addRow(columnas.map((c) => {
      const v = f[c.key]
      if (c.tipo && v !== null && v !== undefined && v !== '') return Number(v)
      return v ?? ''
    }))
    columnas.forEach((c, k) => {
      if (c.tipo === 'moneda') row.getCell(k + 1).numFmt = '"$" #,##0'
      if (c.tipo === 'numero') row.getCell(k + 1).numFmt = '#,##0'
    })
    const color = coloresFila?.[i] ?? (i % 2 === 1 ? 'FFF1F5F9' : undefined)
    if (color) {
      for (let k = 1; k <= columnas.length; k++) row.getCell(k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } }
    }
  })

  // Totales de las columnas de dinero
  if (filas.length && columnas.some((c) => c.tipo === 'moneda')) {
    const total = ws.addRow(columnas.map((c, k) => (c.tipo === 'moneda'
      ? filas.reduce((a, f) => a + (Number(f[c.key]) || 0), 0)
      : k === 0 ? 'TOTAL' : '')))
    total.eachCell((celda, k) => {
      celda.font = { bold: true, color: { argb: 'FF0D2D6B' } }
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF0FA' } }
      if (columnas[k - 1]?.tipo === 'moneda') celda.numFmt = '"$" #,##0'
    })
  }

  ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: columnas.length } }
  const buf = await wb.xlsx.writeBuffer()
  descargar(new Blob([buf]), `${nombre}.xlsx`)
}

export async function exportarPDF(
  nombre: string,
  titulo: string,
  filtrosTexto: string,
  headers: string[],
  filas: (string | number)[][],
) {
  const pdfMakeMod = await import('pdfmake/build/pdfmake')
  const pdfFontsMod = await import('pdfmake/build/vfs_fonts')
  const pdfMake = (pdfMakeMod as unknown as { default: typeof import('pdfmake/build/pdfmake') }).default ?? pdfMakeMod
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fonts = pdfFontsMod as any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(pdfMake as any).vfs = fonts.pdfMake?.vfs ?? fonts.vfs

  const logo64 = await logoBase64().catch(() => null)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(pdfMake as any)
    .createPdf({
      pageOrientation: 'landscape',
      content: [
        ...(logo64 ? [{ image: `data:image/png;base64,${logo64}`, width: 110, margin: [0, 0, 0, 8] as [number, number, number, number] }] : []),
        { text: titulo, style: 'h' },
        { text: filtrosTexto, style: 'sub' },
        {
          table: {
            headerRows: 1,
            body: [headers.map((h) => ({ text: h, color: 'white', bold: true })), ...filas],
          },
          layout: {
            fillColor: (rowIndex: number) =>
              rowIndex === 0 ? '#0D2D6B' : (rowIndex % 2 ? '#F1F5F9' : null),
          },
        },
      ],
      styles: {
        h: { fontSize: 14, bold: true, color: '#0D2D6B', margin: [0, 0, 0, 4] },
        sub: { fontSize: 8, italics: true, color: '#64748B', margin: [0, 0, 0, 8] },
      },
      defaultStyle: { fontSize: 8 },
    })
    .download(`${nombre}.pdf`)
}

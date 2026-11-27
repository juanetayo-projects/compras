import { useEffect, useMemo, useRef, useState } from 'react'
import { Building2, Mail, MailX, Star, Plus, Upload, FileSpreadsheet, Search, Trash2, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esAdmin } from '../lib/authContext'
import { useCatalogos, type Proveedor } from '../hooks/useCatalogos'
import { COLOR_CATEGORIA, categoriaDe } from '../lib/constantes'
import { puntajeTxt } from '../lib/formato'
import { exportarExcel } from '../lib/exportar'
import {
  Badge, Boton, CLASE_CAMPO, Campo, ConLateral, ContadorCircular, FilasEstado, FilterBar, Modal, PageHeader, Paginador, PanelIndicadores, TableHead, TableShell, filaZebra,
} from '../components/ui'
import { guardarProveedor, proveedorAForm, proveedorVacio, type FormProveedor } from '../components/ProveedorRapido'

type Resumen = { proveedor_id: number; n: number; puntaje: number | null }
const POR_PAGINA = 50

export default function Proveedores() {
  const { proveedores, cargando, recargar } = useCatalogos()
  const { perfil } = useAuth()
  const { notify, confirm } = useAlert()
  const [resumen, setResumen] = useState<Map<number, Resumen>>(new Map())
  const [texto, setTexto] = useState('')
  const [filtro, setFiltro] = useState<'' | 'concorreo' | 'sincorreo' | 'inactivos' | 'calificados'>('')
  const [editando, setEditando] = useState<Proveedor | 'nuevo' | null>(null)
  const [form, setForm] = useState<FormProveedor>(proveedorVacio)
  const [guardando, setGuardando] = useState(false)
  const [pagina, setPagina] = useState(1)
  const [importar, setImportar] = useState(false)

  useEffect(() => {
    // Último semestre consolidado por proveedor
    supabase.from('v_consolidado_semestral').select('proveedor_id, anio, semestre, n_evaluaciones, puntaje').order('anio', { ascending: false }).order('semestre', { ascending: false })
      .then(({ data }) => {
        const m = new Map<number, Resumen>()
        for (const r of data ?? []) if (!m.has(r.proveedor_id)) m.set(r.proveedor_id, { proveedor_id: r.proveedor_id, n: r.n_evaluaciones, puntaje: r.puntaje })
        setResumen(m)
      })
  }, [])

  const regla = (p: Proveedor, k: typeof filtro) => {
    switch (k) {
      case 'concorreo': return !!p.correo
      case 'sincorreo': return !p.correo
      case 'inactivos': return !p.activo
      case 'calificados': return resumen.has(p.id)
      default: return true
    }
  }
  const t = texto.trim().toLowerCase()
  const visibles = useMemo(() => proveedores.filter((p) => regla(p, filtro) && (!t || `${p.razon_social} ${p.nit} ${p.correo ?? ''} ${p.contacto ?? ''}`.toLowerCase().includes(t))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [proveedores, filtro, t, resumen])
  useEffect(() => { setPagina(1) }, [filtro, t])
  const n = (k: typeof filtro) => proveedores.filter((p) => regla(p, k)).length
  const alternar = (k: typeof filtro) => setFiltro((v) => (v === k ? '' : k))

  function abrir(p: Proveedor | 'nuevo') {
    setForm(p === 'nuevo' ? proveedorVacio() : proveedorAForm(p))
    setEditando(p)
  }
  async function guardar() {
    setGuardando(true)
    const r = await guardarProveedor(form, editando && editando !== 'nuevo' ? editando.id : undefined)
    setGuardando(false)
    if (r.error) return notify(r.error, 'warning')
    notify('Proveedor guardado.', 'success')
    setEditando(null)
    recargar()
  }
  async function eliminar(p: Proveedor) {
    const ok = await confirm(`¿Eliminar el proveedor ${p.razon_social}? Si tiene solicitudes o calificaciones no se podrá eliminar; en ese caso márquelo como inactivo.`, { titulo: 'Eliminar proveedor', variante: 'peligro', textoConfirmar: 'Eliminar' })
    if (!ok) return
    const { error } = await supabase.from('proveedores').delete().eq('id', p.id)
    if (error) return notify('No se pudo eliminar: el proveedor tiene solicitudes o calificaciones asociadas. Márquelo como inactivo.', 'error')
    notify('Proveedor eliminado.', 'success')
    setEditando(null)
    recargar()
  }

  return (
    <div>
      <PageHeader titulo="Proveedores" subtitulo="Directorio de proveedores: NIT, razón social y contacto para el envío de calificaciones"
        contador={<ContadorCircular valor={visibles.length} etiqueta="proveedores" de={proveedores.length} />}
        acciones={<>
          <Boton variante="secundario" onClick={() => exportarExcel('proveedores', 'Directorio de proveedores', 'Compras y Suministros',
            [{ header: 'NIT', key: 'nit', width: 14 }, { header: 'Razón social', key: 'razon_social', width: 42 }, { header: 'Correo', key: 'correo', width: 32 },
              { header: 'Correo copia', key: 'correo_copia', width: 28 }, { header: 'Contacto', key: 'contacto', width: 24 }, { header: 'Teléfono', key: 'telefono', width: 14 },
              { header: 'Dirección', key: 'direccion', width: 28 }, { header: 'Ciudad', key: 'ciudad', width: 14 }, { header: 'Categoría', key: 'categoria', width: 24 },
              { header: 'Activo', key: 'act', width: 8 }, { header: 'Última calificación', key: 'cal', width: 12 }],
            visibles.map((p) => ({ ...p, act: p.activo ? 'Sí' : 'No', cal: resumen.get(p.id)?.puntaje ?? '' })))}><FileSpreadsheet size={15} /> Excel</Boton>
          <Boton variante="secundario" onClick={() => setImportar(true)}><Upload size={15} /> Importar datos</Boton>
          <Boton onClick={() => abrir('nuevo')}><Plus size={15} /> Nuevo proveedor</Boton>
        </>} />

      <ConLateral lateral={<>
        <PanelIndicadores titulo="Directorio" accion={filtro && <button onClick={() => setFiltro('')} className="text-xs text-brand-light hover:underline">Ver todos</button>} items={[
          { label: 'Total proveedores', value: proveedores.length, tono: 'blue', icono: Building2 },
          { label: 'Con correo', hint: 'Listos para recibir la carta', value: n('concorreo'), tono: 'green', icono: Mail, onClick: () => alternar('concorreo'), activo: filtro === 'concorreo' },
          { label: 'Sin correo', hint: 'Pendiente datos de contacto', value: n('sincorreo'), tono: 'amber', icono: MailX, onClick: () => alternar('sincorreo'), activo: filtro === 'sincorreo' },
          { label: 'Con calificaciones', value: n('calificados'), tono: 'teal', icono: Star, onClick: () => alternar('calificados'), activo: filtro === 'calificados' },
          { label: 'Inactivos', value: n('inactivos'), tono: 'slate', icono: Building2, onClick: () => alternar('inactivos'), activo: filtro === 'inactivos' },
        ]} />
        <FilterBar vertical onLimpiar={() => { setTexto(''); setFiltro('') }}>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${CLASE_CAMPO} pl-8`} placeholder="Razón social, NIT, correo…" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </div>
        </FilterBar>
      </>}>
        <TableShell>
          <TableHead><th>NIT</th><th>Razón social</th><th>Correo</th><th>Contacto</th><th>Teléfono</th><th className="text-center">Última calificación</th><th>Estado</th></TableHead>
          <tbody>
            <FilasEstado cargando={cargando} vacio={!visibles.length} columnas={7}>
              {visibles.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((p, i) => {
                const r = resumen.get(p.id)
                const cat = categoriaDe(r?.puntaje)
                return (
                  <tr key={p.id} className={filaZebra(i, true)} onClick={() => abrir(p)}>
                    <td className="px-3 py-2 font-mono text-xs">{p.nit}</td>
                    <td className="max-w-[320px] truncate px-3 py-2 font-medium text-slate-800">{p.razon_social}</td>
                    <td className="px-3 py-2 text-xs">{p.correo ?? <span className="text-amber-600">Sin correo</span>}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{p.contacto ?? '—'}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{p.telefono ?? '—'}</td>
                    <td className="px-3 py-2 text-center">{cat ? <Badge className={COLOR_CATEGORIA[cat].badge}>{puntajeTxt(r?.puntaje)} · {cat}</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                    <td className="px-3 py-2">{p.activo ? <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">Activo</Badge> : <Badge className="bg-slate-100 text-slate-500 border-slate-200">Inactivo</Badge>}</td>
                  </tr>
                )
              })}
            </FilasEstado>
          </tbody>
        </TableShell>
        <Paginador pagina={pagina} total={visibles.length} porPagina={POR_PAGINA} onCambiar={setPagina} />
      </ConLateral>

      <Modal open={!!editando} onClose={() => setEditando(null)} titulo={editando === 'nuevo' ? 'Nuevo proveedor' : `Proveedor · ${editando?.razon_social ?? ''}`} ancho="max-w-3xl"
        pie={<>
          {editando && editando !== 'nuevo' && esAdmin(perfil) && <Boton variante="fantasma" className="mr-auto text-rose-600 hover:bg-rose-50" onClick={() => eliminar(editando)}><Trash2 size={15} /> Eliminar</Boton>}
          <Boton variante="secundario" onClick={() => setEditando(null)}>Cancelar</Boton>
          <Boton onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Boton>
        </>}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo etiqueta="NIT" requerido ayuda="Sin dígito de verificación"><input className={CLASE_CAMPO} value={form.nit} onChange={(e) => setForm({ ...form, nit: e.target.value })} /></Campo>
          <Campo etiqueta="Razón social / nombre comercial" requerido><input className={CLASE_CAMPO} value={form.razon_social} onChange={(e) => setForm({ ...form, razon_social: e.target.value })} /></Campo>
          <Campo etiqueta="Correo principal" ayuda="Recibe la carta de reevaluación"><input type="email" className={CLASE_CAMPO} value={form.correo} onChange={(e) => setForm({ ...form, correo: e.target.value })} /></Campo>
          <Campo etiqueta="Correo en copia" ayuda="Opcional; varios separados por coma"><input className={CLASE_CAMPO} value={form.correo_copia} onChange={(e) => setForm({ ...form, correo_copia: e.target.value })} /></Campo>
          <Campo etiqueta="Persona de contacto"><input className={CLASE_CAMPO} value={form.contacto} onChange={(e) => setForm({ ...form, contacto: e.target.value })} /></Campo>
          <Campo etiqueta="Teléfono"><input className={CLASE_CAMPO} value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} /></Campo>
          <Campo etiqueta="Dirección"><input className={CLASE_CAMPO} value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} /></Campo>
          <Campo etiqueta="Ciudad"><input className={CLASE_CAMPO} value={form.ciudad} onChange={(e) => setForm({ ...form, ciudad: e.target.value })} /></Campo>
          <Campo etiqueta="Categoría de suministro" ayuda="Aparece en la carta de reevaluación"><input className={CLASE_CAMPO} value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} /></Campo>
          <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600">
            <input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} /> Proveedor activo
          </label>
          <Campo etiqueta="Observaciones" ancho><textarea rows={2} className={`${CLASE_CAMPO} resize-y`} value={form.observaciones} onChange={(e) => setForm({ ...form, observaciones: e.target.value })} /></Campo>
        </div>
      </Modal>

      <ImportarProveedores open={importar} onClose={() => setImportar(false)} existentes={proveedores} onListo={() => { setImportar(false); recargar() }} />
    </div>
  )
}

// ----------------------------------------------------------------------------
// Importación desde Excel: columnas NIT (obligatoria) + razón social, correo, contacto, teléfono…
const ALIAS: Record<string, keyof FormProveedor> = {
  nit: 'nit', 'razon social': 'razon_social', 'razón social': 'razon_social', proveedor: 'razon_social', nombre: 'razon_social',
  correo: 'correo', email: 'correo', 'correo electronico': 'correo', 'correo electrónico': 'correo', 'e-mail': 'correo',
  'correo copia': 'correo_copia', cc: 'correo_copia', contacto: 'contacto', telefono: 'telefono', teléfono: 'telefono', celular: 'telefono',
  direccion: 'direccion', dirección: 'direccion', ciudad: 'ciudad', categoria: 'categoria', categoría: 'categoria',
}
const normal = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[./]/g, '').trim()

function ImportarProveedores({ open, onClose, existentes, onListo }: { open: boolean; onClose: () => void; existentes: Proveedor[]; onListo: () => void }) {
  const { notify } = useAlert()
  const input = useRef<HTMLInputElement>(null)
  const [filas, setFilas] = useState<Partial<FormProveedor>[]>([])
  const [procesando, setProcesando] = useState(false)
  useEffect(() => { if (open) setFilas([]) }, [open])
  const porNit = useMemo(() => new Map(existentes.map((p) => [p.nit, p])), [existentes])

  async function leer(file: File) {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await file.arrayBuffer())
    const ws = wb.worksheets[0]
    // Busca la fila de títulos en las primeras 15 filas (la que tenga "NIT")
    let filaTitulos = 0
    const mapa = new Map<number, keyof FormProveedor>()
    for (let r = 1; r <= Math.min(15, ws.rowCount) && !filaTitulos; r++) {
      ws.getRow(r).eachCell((c, col) => {
        const k = ALIAS[normal(String(c.text ?? ''))]
        if (k) mapa.set(col, k)
      })
      if ([...mapa.values()].includes('nit')) filaTitulos = r
      else mapa.clear()
    }
    if (!filaTitulos) return notify('No se encontró una columna "NIT" en las primeras filas del archivo.', 'warning')
    const datos: Partial<FormProveedor>[] = []
    for (let r = filaTitulos + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r)
      const d: Partial<FormProveedor> = {}
      mapa.forEach((k, col) => { const v = String(row.getCell(col).text ?? '').trim(); if (v) (d as Record<string, string>)[k] = v })
      if (d.nit) { d.nit = d.nit.replace(/[^\dA-Za-z-]/g, '').replace(/-\d$/, ''); datos.push(d) }
    }
    setFilas(datos)
  }

  async function aplicar() {
    setProcesando(true)
    let nuevos = 0, actualizados = 0
    const errores: string[] = []
    for (const d of filas) {
      const ex = porNit.get(d.nit!)
      const base = ex ? proveedorAForm(ex) : proveedorVacio()
      // Solo se sobrescriben los campos que trae el archivo
      const f = { ...base, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v)) } as FormProveedor
      if (!f.razon_social) { errores.push(`NIT ${d.nit}: sin razón social`); continue }
      const r = await guardarProveedor(f, ex?.id)
      if (r.error) errores.push(`NIT ${d.nit}: ${r.error}`)
      else if (ex) actualizados++
      else nuevos++
    }
    setProcesando(false)
    notify(`Importación terminada: ${nuevos} nuevos, ${actualizados} actualizados${errores.length ? `, ${errores.length} con error (${errores.slice(0, 3).join('; ')}${errores.length > 3 ? '…' : ''})` : ''}.`, errores.length ? 'warning' : 'success')
    onListo()
  }

  const nuevos = filas.filter((d) => !porNit.has(d.nit!)).length
  return (
    <Modal open={open} onClose={onClose} titulo="Importar datos de proveedores desde Excel" ancho="max-w-3xl" pie={<>
      <Boton variante="secundario" onClick={onClose}>Cancelar</Boton>
      <Boton onClick={aplicar} disabled={!filas.length || procesando}>{procesando ? 'Importando…' : `Importar ${filas.length} registros`}</Boton>
    </>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">El archivo debe tener una columna <b>NIT</b> y, opcionalmente: Razón social, Correo, Correo copia, Contacto, Teléfono, Dirección, Ciudad, Categoría.
          Los proveedores existentes (mismo NIT) se actualizan solo con los campos que traiga el archivo.</p>
        <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) leer(file); e.target.value = '' }} />
        <Boton variante="secundario" onClick={() => input.current?.click()}><Upload size={15} /> Seleccionar archivo .xlsx</Boton>
        {filas.length > 0 && (
          <>
            <div className="flex gap-3 text-xs">
              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200"><CheckCircle2 size={11} /> {filas.length} filas leídas</Badge>
              <Badge className="bg-sky-50 text-sky-700 border-sky-200">{nuevos} nuevos</Badge>
              <Badge className="bg-violet-50 text-violet-700 border-violet-200">{filas.length - nuevos} actualizaciones</Badge>
            </div>
            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-brand text-white"><tr><th className="px-2 py-1.5 text-left">NIT</th><th className="px-2 py-1.5 text-left">Razón social</th><th className="px-2 py-1.5 text-left">Correo</th><th className="px-2 py-1.5 text-left">Contacto</th></tr></thead>
                <tbody>{filas.slice(0, 200).map((d, i) => (
                  <tr key={`${d.nit}-${i}`} className={filaZebra(i)}><td className="px-2 py-1 font-mono">{d.nit}</td><td className="px-2 py-1">{d.razon_social ?? porNit.get(d.nit!)?.razon_social ?? '—'}</td><td className="px-2 py-1">{d.correo ?? '—'}</td><td className="px-2 py-1">{d.contacto ?? '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

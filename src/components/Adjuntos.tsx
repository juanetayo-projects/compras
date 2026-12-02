import { useCallback, useEffect, useRef, useState } from 'react'
import { Paperclip, FileText, FileSpreadsheet, File as FileIcon, Image as ImageIcon, Trash2, Download, Upload, ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { Boton, Modal, Spinner } from './ui'

export const BUCKET = 'soportes-solicitudes'
export const MAX_MB = 10
export const ACEPTA = '.pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.docx,.doc,.csv,.txt'

export type Adjunto = { id: number; requerimiento_id: number; nombre: string; ruta: string; tipo: string | null; tamano: number | null; created_at: string; url?: string }

export const tamanoTxt = (b: number | null | undefined) => (!b ? '' : b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`)
const esImagen = (t?: string | null, n?: string) => /^image\//.test(t ?? '') || /\.(png|jpe?g|webp|gif)$/i.test(n ?? '')
const esPdf = (t?: string | null, n?: string) => t === 'application/pdf' || /\.pdf$/i.test(n ?? '')
export function IconoArchivo({ tipo, nombre, size = 18 }: { tipo?: string | null; nombre: string; size?: number }) {
  if (esImagen(tipo, nombre)) return <ImageIcon size={size} className="text-sky-600" />
  if (esPdf(tipo, nombre)) return <FileText size={size} className="text-rose-600" />
  if (/\.(xlsx?|csv)$/i.test(nombre)) return <FileSpreadsheet size={size} className="text-emerald-600" />
  return <FileIcon size={size} className="text-slate-500" />
}

/** Valida tamaño de los archivos elegidos; devuelve los válidos y avisa de los rechazados */
export function filtrarArchivos(lista: FileList | File[], notify: (m: string, t: 'warning') => void) {
  const ok: File[] = []
  for (const f of Array.from(lista)) {
    if (f.size > MAX_MB * 1024 * 1024) notify(`"${f.name}" supera ${MAX_MB} MB y no se adjuntó.`, 'warning')
    else ok.push(f)
  }
  return ok
}

/** Sube archivos a la solicitud y registra cada uno; devuelve los nombres que fallaron */
export async function subirAdjuntos(requerimientoId: number, archivos: File[]) {
  const fallidos: string[] = []
  for (const f of archivos) {
    const limpio = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80)
    const ruta = `${requerimientoId}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${limpio}`
    const up = await supabase.storage.from(BUCKET).upload(ruta, f, { contentType: f.type || undefined, upsert: false })
    if (up.error) { fallidos.push(f.name); continue }
    const { data: u } = await supabase.auth.getUser()
    const ins = await supabase.from('requerimiento_adjuntos').insert({ requerimiento_id: requerimientoId, nombre: f.name, ruta, tipo: f.type || null, tamano: f.size, subido_por: u.user?.id })
    if (ins.error) { fallidos.push(f.name); await supabase.storage.from(BUCKET).remove([ruta]) }
  }
  return fallidos
}

/** Panel de documentos soporte con miniaturas, vista previa, subida y borrado */
export default function Adjuntos({ requerimientoId, puedeSubir, puedeBorrar, onCambio }: {
  requerimientoId: number; puedeSubir: boolean; puedeBorrar: boolean; onCambio?: (n: number) => void
}) {
  const { notify, confirm } = useAlert()
  const [lista, setLista] = useState<Adjunto[] | null>(null)
  const [ver, setVer] = useState<Adjunto | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const cargar = useCallback(async () => {
    const { data } = await supabase.from('requerimiento_adjuntos').select('*').eq('requerimiento_id', requerimientoId).order('created_at')
    const filas = (data ?? []) as Adjunto[]
    if (filas.length) {
      const { data: firmadas } = await supabase.storage.from(BUCKET).createSignedUrls(filas.map((a) => a.ruta), 3600)
      for (const a of filas) a.url = firmadas?.find((s) => s.path === a.ruta)?.signedUrl ?? undefined
    }
    setLista(filas)
    onCambio?.(filas.length)
  }, [requerimientoId, onCambio])
  useEffect(() => { cargar() }, [cargar])

  async function subir(files: FileList | null) {
    if (!files?.length) return
    const validos = filtrarArchivos(files, notify)
    if (!validos.length) return
    setSubiendo(true)
    const fallidos = await subirAdjuntos(requerimientoId, validos)
    setSubiendo(false)
    if (fallidos.length) notify(`No se pudieron adjuntar: ${fallidos.join(', ')}`, 'error')
    else notify(`${validos.length} documento(s) adjuntado(s).`, 'success')
    cargar()
  }

  async function borrar(a: Adjunto) {
    const ok = await confirm(`¿Quitar el documento "${a.nombre}"?`, { titulo: 'Quitar documento', variante: 'peligro', textoConfirmar: 'Quitar' })
    if (!ok) return
    const { error } = await supabase.from('requerimiento_adjuntos').delete().eq('id', a.id)
    if (error) return notify('No se pudo quitar el documento.', 'error')
    await supabase.storage.from(BUCKET).remove([a.ruta])
    setVer(null); cargar()
  }

  return (
    <div className="rounded-2xl border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><Paperclip size={13} /> Documentos soporte {lista ? `(${lista.length})` : ''}</span>
        {puedeSubir && (
          <>
            <input ref={input} type="file" multiple accept={ACEPTA} className="hidden" onChange={(e) => { subir(e.target.files); e.target.value = '' }} />
            <button onClick={() => input.current?.click()} disabled={subiendo} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-light transition hover:bg-brand-50 disabled:opacity-50">
              {subiendo ? <Spinner className="h-3 w-3" /> : <Upload size={12} />} Adjuntar
            </button>
          </>
        )}
      </div>
      {!lista && <div className="flex justify-center py-4"><Spinner /></div>}
      {lista && !lista.length && <p className="rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-400">Sin documentos adjuntos</p>}
      <div className="grid grid-cols-2 gap-2">
        {lista?.map((a) => (
          <button key={a.id} onClick={() => setVer(a)} title={a.nombre}
            className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-brand-light hover:shadow-neu-sm">
            <div className="relative h-24 overflow-hidden bg-slate-50">
              {a.url && esImagen(a.tipo, a.nombre) && <img src={a.url} alt={a.nombre} className="h-full w-full object-cover" />}
              {a.url && esPdf(a.tipo, a.nombre) && (
                <iframe src={`${a.url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`} title={a.nombre} tabIndex={-1}
                  className="pointer-events-none h-[300%] w-[300%] origin-top-left scale-[0.3334] border-0 bg-white" />
              )}
              {!(a.url && (esImagen(a.tipo, a.nombre) || esPdf(a.tipo, a.nombre))) && <div className="grid h-full place-items-center"><IconoArchivo tipo={a.tipo} nombre={a.nombre} size={30} /></div>}
              <div className="absolute inset-0 bg-brand/0 transition group-hover:bg-brand/10" />
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1.5">
              <IconoArchivo tipo={a.tipo} nombre={a.nombre} size={13} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-medium text-slate-700">{a.nombre}</span>
                <span className="block text-[10px] text-slate-400">{tamanoTxt(a.tamano)}</span>
              </span>
            </div>
          </button>
        ))}
      </div>

      <Modal open={!!ver} onClose={() => setVer(null)} titulo={ver?.nombre ?? ''} ancho="max-w-5xl"
        pie={ver && <>
          {puedeBorrar && <Boton variante="fantasma" className="mr-auto text-rose-600 hover:bg-rose-50" onClick={() => borrar(ver)}><Trash2 size={15} /> Quitar</Boton>}
          {ver.url && <a href={ver.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-brand/25 px-4 py-2 text-sm font-medium text-brand hover:bg-brand-50"><ExternalLink size={15} /> Abrir</a>}
          {ver.url && <a href={`${ver.url}&download=${encodeURIComponent(ver.nombre)}`} className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-light"><Download size={15} /> Descargar</a>}
        </>}>
        {ver?.url && esImagen(ver.tipo, ver.nombre) && <img src={ver.url} alt={ver.nombre} className="mx-auto max-h-[70vh] rounded-xl" />}
        {ver?.url && esPdf(ver.tipo, ver.nombre) && <iframe src={ver.url} title={ver.nombre} className="h-[70vh] w-full rounded-xl border border-slate-200" />}
        {ver && !(esImagen(ver.tipo, ver.nombre) || esPdf(ver.tipo, ver.nombre)) && (
          <div className="flex flex-col items-center gap-3 py-12 text-slate-500"><IconoArchivo tipo={ver.tipo} nombre={ver.nombre} size={48} />
            <p className="text-sm">Este tipo de archivo no tiene vista previa. Use «Descargar» para abrirlo.</p></div>
        )}
      </Modal>
    </div>
  )
}

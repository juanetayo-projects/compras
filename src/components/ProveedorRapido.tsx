import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import type { Proveedor } from '../hooks/useCatalogos'
import { Boton, CLASE_CAMPO, Campo, Modal } from './ui'

export type FormProveedor = {
  nit: string; razon_social: string; correo: string; correo_copia: string; contacto: string; telefono: string
  direccion: string; ciudad: string; categoria: string; activo: boolean; observaciones: string
}

export const proveedorVacio = (): FormProveedor => ({
  nit: '', razon_social: '', correo: '', correo_copia: '', contacto: '', telefono: '', direccion: '', ciudad: '', categoria: '', activo: true, observaciones: '',
})

export const proveedorAForm = (p: Proveedor): FormProveedor => ({
  nit: p.nit, razon_social: p.razon_social, correo: p.correo ?? '', correo_copia: p.correo_copia ?? '', contacto: p.contacto ?? '',
  telefono: p.telefono ?? '', direccion: p.direccion ?? '', ciudad: p.ciudad ?? '', categoria: p.categoria ?? '', activo: p.activo, observaciones: p.observaciones ?? '',
})

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const n = (v: string) => (v.trim() === '' ? null : v.trim())

/** Valida y guarda un proveedor; devuelve el registro o un mensaje de error */
export async function guardarProveedor(f: FormProveedor, id?: number): Promise<{ data?: Proveedor; error?: string }> {
  const nit = f.nit.replace(/[^\dA-Za-z-]/g, '').replace(/-\d$/, '')
  if (!nit) return { error: 'Escriba el NIT (sin dígito de verificación).' }
  if (!f.razon_social.trim()) return { error: 'Escriba la razón social.' }
  for (const c of [f.correo, f.correo_copia]) {
    for (const parte of c.split(/[;,]/).map((x) => x.trim()).filter(Boolean)) {
      if (!EMAIL_RE.test(parte)) return { error: `El correo "${parte}" no es válido.` }
    }
  }
  const payload = {
    nit, razon_social: f.razon_social.trim().toUpperCase(), correo: n(f.correo)?.toLowerCase() ?? null, correo_copia: n(f.correo_copia)?.toLowerCase() ?? null,
    contacto: n(f.contacto), telefono: n(f.telefono), direccion: n(f.direccion), ciudad: n(f.ciudad), categoria: n(f.categoria), activo: f.activo, observaciones: n(f.observaciones),
  }
  const res = id
    ? await supabase.from('proveedores').update(payload).eq('id', id).select().single()
    : await supabase.from('proveedores').insert(payload).select().single()
  if (res.error) return { error: res.error.code === '23505' ? `Ya existe un proveedor con el NIT ${nit}.` : res.error.message }
  return { data: res.data as Proveedor }
}

/** Alta rápida de proveedor desde la Etapa 2 de una solicitud */
export default function ProveedorRapido({ open, onClose, onCreado }: { open: boolean; onClose: () => void; onCreado: (p: Proveedor) => void }) {
  const { notify } = useAlert()
  const [f, setF] = useState<FormProveedor>(proveedorVacio)
  const [guardando, setGuardando] = useState(false)
  useEffect(() => { if (open) setF(proveedorVacio()) }, [open])

  async function guardar() {
    setGuardando(true)
    const r = await guardarProveedor(f)
    setGuardando(false)
    if (r.error) return notify(r.error, 'warning')
    notify(`Proveedor ${r.data!.razon_social} creado.`, 'success')
    onCreado(r.data!)
  }

  return (
    <Modal open={open} onClose={onClose} titulo="Nuevo proveedor" ancho="max-w-xl" pie={<>
      <Boton variante="secundario" onClick={onClose}>Cancelar</Boton>
      <Boton onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Crear proveedor'}</Boton>
    </>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="NIT" requerido ayuda="Sin dígito de verificación"><input className={CLASE_CAMPO} value={f.nit} onChange={(e) => setF({ ...f, nit: e.target.value })} /></Campo>
        <Campo etiqueta="Razón social / nombre comercial" requerido><input className={CLASE_CAMPO} value={f.razon_social} onChange={(e) => setF({ ...f, razon_social: e.target.value })} /></Campo>
        <Campo etiqueta="Correo (envío de calificaciones)"><input type="email" className={CLASE_CAMPO} value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} /></Campo>
        <Campo etiqueta="Contacto"><input className={CLASE_CAMPO} value={f.contacto} onChange={(e) => setF({ ...f, contacto: e.target.value })} /></Campo>
        <Campo etiqueta="Teléfono"><input className={CLASE_CAMPO} value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} /></Campo>
        <Campo etiqueta="Ciudad"><input className={CLASE_CAMPO} value={f.ciudad} onChange={(e) => setF({ ...f, ciudad: e.target.value })} /></Campo>
      </div>
    </Modal>
  )
}

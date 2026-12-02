import { useCallback, useEffect, useState } from 'react'
import { Plus, KeyRound, UserX, UserCheck, Pencil, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAlert } from '../../lib/alerts'
import { useAuth } from '../../hooks/useAuth'
import { ROLES, ROLES_DESCRIPCION, ROLES_LABEL, type Rol } from '../../lib/constantes'
import { passwordEsValida } from '../../lib/password'
import { PasswordStrengthMeter, MensajeConfirmarPassword } from '../../components/PasswordStrength'
import { Badge, Boton, CLASE_CAMPO, Campo, ContadorCircular, FilasEstado, Modal, PageHeader, TableHead, TableShell, filaZebra } from '../../components/ui'
import { useCatalogos } from '../../hooks/useCatalogos'

type Perfil = { id: string; email: string; nombre: string; rol: Rol; activo: boolean; proceso: string | null; sede: string | null; puede_aprobar: boolean }
type FormUsuario = { id?: string; nombre: string; email: string; rol: Rol; password: string; confirmar: string; proceso: string; sede: string; puede_aprobar: boolean; procesos: string[] }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function traducirError(msg: string) {
  const m = msg.toLowerCase()
  if (m.includes('already') && (m.includes('registered') || m.includes('exists'))) return 'Ya existe un usuario con ese correo.'
  if (m.includes('invalid') && m.includes('email')) return 'El correo no es válido.'
  if (m.includes('password')) return `La contraseña no cumple los requisitos: ${msg}`
  return msg
}

export default function Usuarios() {
  const { perfil: yo } = useAuth()
  const { notify, confirm } = useAlert()
  const [perfiles, setPerfiles] = useState<Perfil[]>([])
  const [cargando, setCargando] = useState(true)
  const [form, setForm] = useState<FormUsuario | null>(null)
  const [aprob, setAprob] = useState<Record<string, string[]>>({})
  const { proceso: procesosCat, sede: sedesCat } = useCatalogos()
  const [reset, setReset] = useState<{ p: Perfil; password: string; confirmar: string } | null>(null)
  const [guardando, setGuardando] = useState(false)

  const cargar = useCallback(async () => {
    setCargando(true)
    const [{ data }, { data: ap }] = await Promise.all([
      supabase.from('perfiles').select('*').order('nombre'),
      supabase.from('aprobadores_procesos').select('perfil_id, proceso'),
    ])
    setPerfiles((data ?? []) as Perfil[])
    const m: Record<string, string[]> = {}
    for (const a of ap ?? []) (m[a.perfil_id] ??= []).push(a.proceso)
    setAprob(m)
    setCargando(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  async function invocar(body: Record<string, unknown>) {
    const { data, error } = await supabase.functions.invoke('admin-usuarios', { body })
    if (error) {
      const detalle = await (error as { context?: Response }).context?.json?.().catch(() => null)
      throw new Error(traducirError(detalle?.error ?? error.message))
    }
    if (data?.error) throw new Error(traducirError(data.error))
    return data
  }

  async function guardar() {
    if (!form) return
    if (!form.nombre.trim()) return notify('Escriba el nombre completo.', 'warning')
    if (!EMAIL_RE.test(form.email.trim())) return notify(`El correo "${form.email}" no es válido.`, 'warning')
    setGuardando(true)
    try {
      const extra = { proceso: form.proceso || null, sede: form.sede || null, puede_aprobar: form.puede_aprobar, procesos_aprueba: form.puede_aprobar ? form.procesos : [] }
      if (form.puede_aprobar && !form.procesos.length) { setGuardando(false); return notify('Seleccione los procesos que este usuario aprueba.', 'warning') }
      if (form.id) await invocar({ accion: 'editar', id: form.id, email: form.email.trim().toLowerCase(), nombre: form.nombre.trim(), rol: form.rol, ...extra })
      else await invocar({ accion: 'crear', email: form.email.trim().toLowerCase(), password: form.password, nombre: form.nombre.trim(), rol: form.rol, ...extra })
      notify(form.id ? 'Usuario actualizado.' : `Usuario ${form.nombre} creado. Comparta la contraseña inicial por un canal seguro.`, 'success')
      setForm(null)
      cargar()
    } catch (e) { notify((e as Error).message, 'error') } finally { setGuardando(false) }
  }

  async function restablecer() {
    if (!reset) return
    setGuardando(true)
    try {
      await invocar({ accion: 'reset', id: reset.p.id, password: reset.password })
      notify(`Contraseña de ${reset.p.nombre} restablecida.`, 'success')
      setReset(null)
    } catch (e) { notify((e as Error).message, 'error') } finally { setGuardando(false) }
  }

  async function enviarEnlace(p: Perfil) {
    const { error } = await supabase.auth.resetPasswordForEmail(p.email, { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}#/reset` })
    if (error) return notify(`No se pudo enviar el enlace: ${error.message}`, 'error')
    notify(`Se envió a ${p.email} un enlace para establecer la contraseña.`, 'success')
  }

  async function alternarActivo(p: Perfil) {
    try { await invocar({ accion: 'activar', id: p.id, activo: !p.activo }); cargar() } catch (e) { notify((e as Error).message, 'error') }
  }

  async function eliminar(p: Perfil) {
    const ok = await confirm(`¿Eliminar el usuario ${p.nombre}? Si ya registró solicitudes, es mejor desactivarlo.`, { titulo: 'Eliminar usuario', variante: 'peligro', textoConfirmar: 'Eliminar' })
    if (!ok) return
    try { await invocar({ accion: 'eliminar', id: p.id }); notify('Usuario eliminado.', 'success'); cargar() } catch (e) { notify((e as Error).message, 'error') }
  }

  return (
    <div>
      <PageHeader titulo="Usuarios" subtitulo="Equipo de compras: administrador, coordinador y auxiliares"
        contador={<ContadorCircular valor={perfiles.filter((p) => p.activo).length} etiqueta="activos" de={perfiles.length} />}
        acciones={<Boton onClick={() => setForm({ nombre: '', email: '', rol: 'solicitante', password: '', confirmar: '', proceso: '', sede: 'Torre', puede_aprobar: false, procesos: [] })}><Plus size={15} /> Nuevo usuario</Boton>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ROLES.map((r) => (
          <div key={r} className="rounded-2xl bg-white p-4 shadow-neu-sm">
            <div className="text-sm font-semibold text-brand">{ROLES_LABEL[r]}</div>
            <div className="mt-1 text-xs text-slate-500">{ROLES_DESCRIPCION[r]}</div>
          </div>
        ))}
      </div>

      <TableShell>
        <TableHead><th>Nombre</th><th>Correo</th><th>Rol</th><th>Proceso · sede</th><th>Aprueba</th><th>Estado</th><th className="text-right">Acciones</th></TableHead>
        <tbody>
          <FilasEstado cargando={cargando} vacio={!perfiles.length} columnas={7}>
            {perfiles.map((p, i) => (
              <tr key={p.id} className={filaZebra(i)}>
                <td className="px-3 py-2 font-medium text-slate-800">{p.nombre}</td>
                <td className="px-3 py-2 text-slate-500">{p.email}</td>
                <td className="px-3 py-2">{ROLES_LABEL[p.rol]}</td>
                <td className="max-w-[200px] px-3 py-2 text-xs"><div className="truncate">{p.proceso ?? '—'}</div><div className="text-slate-400">{p.sede ?? ''}</div></td>
                <td className="max-w-[200px] px-3 py-2 text-xs">{p.puede_aprobar ? <span title={(aprob[p.id] ?? []).join(', ')} className="block truncate text-emerald-700">✓ {(aprob[p.id] ?? []).length} proceso(s)</span> : <span className="text-slate-400">—</span>}</td>
                <td className="px-3 py-2">{p.activo ? <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">Activo</Badge> : <Badge className="bg-slate-100 text-slate-500 border-slate-200">Inactivo</Badge>}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button title="Editar" onClick={() => setForm({ id: p.id, nombre: p.nombre, email: p.email, rol: p.rol, password: '', confirmar: '', proceso: p.proceso ?? '', sede: p.sede ?? '', puede_aprobar: p.puede_aprobar, procesos: aprob[p.id] ?? [] })} className="rounded-lg p-1.5 text-slate-500 hover:bg-brand-50 hover:text-brand"><Pencil size={15} /></button>
                  <button title="Restablecer contraseña" onClick={() => setReset({ p, password: '', confirmar: '' })} className="rounded-lg p-1.5 text-slate-500 hover:bg-brand-50 hover:text-brand"><KeyRound size={15} /></button>
                  {p.id !== yo?.id && <>
                    <button title={p.activo ? 'Desactivar' : 'Activar'} onClick={() => alternarActivo(p)} className="rounded-lg p-1.5 text-slate-500 hover:bg-brand-50 hover:text-brand">{p.activo ? <UserX size={15} /> : <UserCheck size={15} />}</button>
                    <button title="Eliminar" onClick={() => eliminar(p)} className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                  </>}
                </td>
              </tr>
            ))}
          </FilasEstado>
        </tbody>
      </TableShell>

      <Modal open={!!form} onClose={() => setForm(null)} titulo={form?.id ? `Editar usuario · ${form.nombre}` : 'Nuevo usuario'} ancho="max-w-xl"
        pie={<>
          <Boton variante="secundario" onClick={() => setForm(null)}>Cancelar</Boton>
          <Boton onClick={guardar} disabled={guardando || (!form?.id && (!passwordEsValida(form?.password ?? '') || form?.password !== form?.confirmar))}>{guardando ? 'Guardando…' : form?.id ? 'Guardar cambios' : 'Crear usuario'}</Boton>
        </>}>
        {form && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Campo etiqueta="Nombre completo" requerido><input className={CLASE_CAMPO} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></Campo>
            <Campo etiqueta="Correo (usuario de acceso)" requerido><input type="email" className={CLASE_CAMPO} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Campo>
            <Campo etiqueta="Rol" ancho ayuda={ROLES_DESCRIPCION[form.rol]}>
              <select className={CLASE_CAMPO} value={form.rol} disabled={form.id === yo?.id} onChange={(e) => setForm({ ...form, rol: e.target.value as Rol })}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLES_LABEL[r]}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Proceso al que pertenece" ayuda="Se precarga al crear solicitudes">
              <select className={CLASE_CAMPO} value={form.proceso} onChange={(e) => setForm({ ...form, proceso: e.target.value })}><option value="">—</option>{procesosCat.map((x) => <option key={x}>{x}</option>)}</select>
            </Campo>
            <Campo etiqueta="Sede">
              <select className={CLASE_CAMPO} value={form.sede} onChange={(e) => setForm({ ...form, sede: e.target.value })}><option value="">—</option>{sedesCat.map((x) => <option key={x}>{x}</option>)}</select>
            </Campo>
            <div className="rounded-xl border border-slate-200 p-3 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={form.puede_aprobar} onChange={(e) => setForm({ ...form, puede_aprobar: e.target.checked })} /> Autorizado para aprobar solicitudes de compra
              </label>
              {form.puede_aprobar && (
                <div className="mt-2">
                  <div className="mb-1 text-xs text-slate-500">Procesos que aprueba ({form.procesos.length}):</div>
                  <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                    {procesosCat.map((x) => {
                      const on = form.procesos.includes(x)
                      return <button key={x} type="button" onClick={() => setForm({ ...form, procesos: on ? form.procesos.filter((y) => y !== x) : [...form.procesos, x] })}
                        className={`rounded-full border px-2.5 py-1 text-xs transition ${on ? 'border-brand bg-brand text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-brand-50'}`}>{x}</button>
                    })}
                  </div>
                </div>
              )}
            </div>
            {!form.id && <>
              <div><Campo etiqueta="Contraseña inicial" requerido><input type="password" autoComplete="new-password" className={CLASE_CAMPO} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Campo><PasswordStrengthMeter password={form.password} /></div>
              <div><Campo etiqueta="Confirmar contraseña" requerido><input type="password" autoComplete="new-password" className={CLASE_CAMPO} value={form.confirmar} onChange={(e) => setForm({ ...form, confirmar: e.target.value })} /></Campo><MensajeConfirmarPassword password={form.password} confirmar={form.confirmar} /></div>
            </>}
          </div>
        )}
      </Modal>

      <Modal open={!!reset} onClose={() => setReset(null)} titulo={`Restablecer contraseña · ${reset?.p.nombre ?? ''}`}
        pie={<>
          <Boton variante="secundario" onClick={() => reset && enviarEnlace(reset.p)}>Enviar enlace por correo</Boton>
          <Boton variante="secundario" onClick={() => setReset(null)}>Cancelar</Boton>
          <Boton onClick={restablecer} disabled={guardando || !passwordEsValida(reset?.password ?? '') || reset?.password !== reset?.confirmar}>{guardando ? 'Guardando…' : 'Restablecer'}</Boton>
        </>}>
        {reset && (
          <div className="space-y-3">
            <Campo etiqueta="Nueva contraseña"><input type="password" autoComplete="new-password" className={CLASE_CAMPO} value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} /></Campo>
            <PasswordStrengthMeter password={reset.password} />
            <Campo etiqueta="Confirmar contraseña"><input type="password" autoComplete="new-password" className={CLASE_CAMPO} value={reset.confirmar} onChange={(e) => setReset({ ...reset, confirmar: e.target.value })} /></Campo>
            <MensajeConfirmarPassword password={reset.password} confirmar={reset.confirmar} />
          </div>
        )}
      </Modal>
    </div>
  )
}

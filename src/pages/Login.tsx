import { useState, type FormEvent } from 'react'
import { Mail, Lock, LogIn } from 'lucide-react'
import { AVISO_LOGIN } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Boton, CLASE_CAMPO, Modal } from '../components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Aviso cuando la sesión anterior expiró y se cerró sola (lib/auth.tsx)
  const [error, setError] = useState(() => {
    try {
      const aviso = sessionStorage.getItem(AVISO_LOGIN)
      if (aviso) sessionStorage.removeItem(AVISO_LOGIN)
      return aviso ?? ''
    } catch { return '' }
  })
  const [cargando, setCargando] = useState(false)
  const [recuperar, setRecuperar] = useState(false)
  const [emailRec, setEmailRec] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setError(''); setMensaje('')
    setCargando(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
      if (error) setError('Credenciales inválidas. Verifique su correo y contraseña.')
    } catch (err) {
      setError(`No se pudo iniciar sesión: ${(err as Error).message ?? 'error desconocido'}.`)
    } finally {
      setCargando(false)
    }
  }

  async function enviarRecuperacion(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    const { error } = await supabase.auth.resetPasswordForEmail(emailRec.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}#/reset`,
    })
    setEnviando(false)
    if (error) { setError(`No se pudo enviar el enlace: ${error.message}`); return }
    setRecuperar(false)
    setMensaje('Si el correo está registrado, recibirá un enlace para restablecer la contraseña.')
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-brand-dark to-brand-dark2 p-4">
      <img src={`${import.meta.env.BASE_URL}images/fachada.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" />
      <div className="absolute inset-0 bg-gradient-to-br from-brand-dark/90 to-brand-dark2/80" />
      <form onSubmit={entrar} className="relative w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
        <div className="flex flex-col items-center gap-2 bg-gradient-to-br from-brand to-brand-light px-8 py-7 text-center text-white">
          <img src={`${import.meta.env.BASE_URL}images/logo_cacsb_blanc.png`} alt="CAC Santa Bárbara" className="h-12" />
          <h1 className="text-lg font-semibold">Compras y Seguimiento a Proveedores</h1>
          <p className="text-xs text-white/70">Clínica CAC Santa Bárbara · Compras y Suministros</p>
        </div>
        <div className="space-y-4 p-8">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-600">Correo electrónico</span>
            <div className="relative">
              <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)}
                className={`${CLASE_CAMPO} pl-9`} placeholder="usuario@cacsantabarbara.co" />
            </div>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-600">Contraseña</span>
            <div className="relative">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
                className={`${CLASE_CAMPO} pl-9`} placeholder="••••••••" />
            </div>
          </label>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</p>}
          {mensaje && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{mensaje}</p>}
          <Boton type="submit" disabled={cargando} className="w-full py-2.5"><LogIn size={16} /> {cargando ? 'Ingresando…' : 'Ingresar'}</Boton>
          <div className="text-center text-xs">
            <button type="button" onClick={() => { setEmailRec(email); setRecuperar(true) }} className="text-brand-light hover:underline">¿Olvidó su contraseña?</button>
          </div>
        </div>
      </form>

      <Modal open={recuperar} onClose={() => setRecuperar(false)} titulo="Recuperar contraseña">
        <form onSubmit={enviarRecuperacion} className="space-y-4">
          <p className="text-sm text-slate-500">Le enviaremos un enlace a su correo para restablecer la contraseña.</p>
          <input required type="email" value={emailRec} onChange={(e) => setEmailRec(e.target.value)} className={CLASE_CAMPO} placeholder="usuario@cacsantabarbara.co" />
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Boton type="button" variante="secundario" onClick={() => setRecuperar(false)}>Cancelar</Boton>
            <Boton type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar enlace'}</Boton>
          </div>
        </form>
      </Modal>
    </div>
  )
}

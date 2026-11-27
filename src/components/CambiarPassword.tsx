import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { passwordEsValida } from '../lib/password'
import { useAlert } from '../lib/alerts'
import { Boton, CLASE_CAMPO, Campo, Modal } from './ui'
import { MensajeConfirmarPassword, PasswordStrengthMeter } from './PasswordStrength'

/** El usuario cambia su propia contraseña (menú del encabezado) */
export default function CambiarPassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify } = useAlert()
  const [pass, setPass] = useState('')
  const [conf, setConf] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function guardar() {
    setGuardando(true)
    const { error } = await supabase.auth.updateUser({ password: pass })
    setGuardando(false)
    if (error) return notify(error.message, 'error')
    setPass(''); setConf(''); onClose()
    notify('Su contraseña se actualizó correctamente.', 'success')
  }

  return (
    <Modal open={open} onClose={onClose} titulo="Cambiar contraseña" pie={<>
      <Boton variante="secundario" onClick={onClose}>Cancelar</Boton>
      <Boton onClick={guardar} disabled={guardando || !passwordEsValida(pass) || pass !== conf}>{guardando ? 'Guardando…' : 'Guardar'}</Boton>
    </>}>
      <div className="space-y-3">
        <Campo etiqueta="Nueva contraseña"><input type="password" autoComplete="new-password" className={CLASE_CAMPO} value={pass} onChange={(e) => setPass(e.target.value)} /></Campo>
        <PasswordStrengthMeter password={pass} />
        <Campo etiqueta="Confirmar contraseña"><input type="password" autoComplete="new-password" className={CLASE_CAMPO} value={conf} onChange={(e) => setConf(e.target.value)} /></Campo>
        <MensajeConfirmarPassword password={pass} confirmar={conf} />
        <p className="text-xs text-slate-500">Mínimo 8 caracteres, combinando mayúsculas, minúsculas, números o símbolos.</p>
      </div>
    </Modal>
  )
}

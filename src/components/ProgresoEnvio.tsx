import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X, Loader2, RotateCcw, Copy, MailCheck, AlertTriangle, type LucideIcon, Save, FileText, Send, ClipboardCheck } from 'lucide-react'
import { Boton } from './ui'

// Vista de ejecución del envío de la carta (skill cac-fullstack-app, diseño §3.7):
// termómetro de progreso, etapas con su estado y, si algo falla, el tipo de
// falla con las acciones que debe seguir el usuario.

export type EstadoPaso = 'pendiente' | 'en_curso' | 'ok' | 'error'
export type ClavePaso = 'guardar' | 'pdf' | 'enviar' | 'registro'

export const PASOS: { clave: ClavePaso; titulo: string; detalle: string; icono: LucideIcon }[] = [
  { clave: 'guardar', titulo: 'Guardando la reevaluación', detalle: 'Calificación del semestre y plan de mejora', icono: Save },
  { clave: 'pdf', titulo: 'Generando la carta en PDF', detalle: 'Formato RED-GCS-F-014', icono: FileText },
  { clave: 'enviar', titulo: 'Enviando el correo', detalle: 'Servicio de correo Resend', icono: Send },
  { clave: 'registro', titulo: 'Registrando el envío', detalle: 'Historial y estado "Enviada"', icono: ClipboardCheck },
]

export type Falla = { tipo: string; mensaje: string; acciones: string[]; tecnico: string; reintentable: boolean }

/** Traduce el error técnico a un tipo de falla con acciones concretas */
export function diagnosticar(paso: ClavePaso, err: unknown): Falla {
  const tecnico = err instanceof Error ? err.message : String(err)
  const t = tecnico.toLowerCase()
  const f = (tipo: string, mensaje: string, acciones: string[], reintentable = true): Falla => ({ tipo, mensaje, acciones, tecnico, reintentable })

  if (/failed to fetch|networkerror|network request failed|load failed|err_internet|fetch failed/.test(t)) {
    return f('Sin conexión', 'No fue posible comunicarse con el servidor.', [
      'Verifique la conexión a internet o la red de la clínica.', 'Pulse "Reintentar" cuando la conexión se restablezca.'])
  }
  if (/no autenticado|jwt|pgrst30|401/.test(t) && !/resend/.test(t)) {
    return f('Sesión vencida', 'Su sesión expiró mientras se preparaba el envío.', [
      'Cierre sesión e ingrese de nuevo.', 'Vuelva a abrir la reevaluación y envíela otra vez.'], false)
  }
  if (/solo el coordinador|403|permission denied|row-level security/.test(t) && !/resend/.test(t)) {
    return f('Sin permiso', 'Su usuario no tiene permiso para enviar cartas a proveedores.', [
      'Solicite al administrador el rol "Coordinador de compras".'], false)
  }
  if (/resend_api_key/.test(t)) {
    return f('Servicio de correo sin configurar', 'Falta la clave de Resend en Supabase.', [
      'El administrador debe guardar el secreto RESEND_API_KEY en Supabase → Edge Functions → Secrets.',
      'Mientras tanto puede descargar el PDF y enviarlo manualmente.'], false)
  }
  if (/api key is invalid|invalid api key|api_key|restricted/.test(t)) {
    return f('Clave de Resend inválida', 'Resend rechazó la clave configurada (vencida, borrada o sin permiso de envío).', [
      'Genere una nueva clave en resend.com → API Keys con permiso "Sending access".',
      'Reemplace el secreto RESEND_API_KEY en Supabase → Edge Functions → Secrets.'], false)
  }
  if (/domain|dominio|not verified|verify/.test(t)) {
    return f('Dominio de correo no verificado', 'Resend no permite enviar desde notificaciones@cacsantabarbara.co.', [
      'Revise en resend.com → Domains que cacsantabarbara.co esté "Verified".',
      'Si la clave se creó para otro dominio, cree una nueva para cacsantabarbara.co.'], false)
  }
  if (/too many|rate limit|429|daily|quota/.test(t)) {
    return f('Límite de envíos alcanzado', 'Resend recibió demasiados correos en poco tiempo o se alcanzó la cuota del plan.', [
      'Espere unos minutos y pulse "Reintentar".', 'Si persiste, revise el plan y el uso en resend.com.'])
  }
  if (/correo válido|sin correo|correo registrado|invalid.*(to|email)|validation_error/.test(t)) {
    return f('Correo del proveedor inválido', 'El correo registrado para el proveedor no es válido o fue rechazado.', [
      'Corrija el correo en Proveedores (correo principal y copia).', 'Vuelva a enviar la carta.'], false)
  }
  if (paso === 'pdf') {
    return f('No se pudo generar el PDF', 'El navegador no logró construir la carta.', [
      'Recargue la página (Ctrl + F5) e intente de nuevo.', 'Si persiste, pruebe con Chrome o Edge actualizados.'])
  }
  if (paso === 'guardar') {
    return f('No se pudo guardar la reevaluación', 'La base de datos no aceptó los datos de la reevaluación.', [
      'Pulse "Reintentar".', 'Si persiste, comparta el detalle técnico con el administrador.'])
  }
  if (/resend rechazó|502|500|edge function|non-2xx/.test(t)) {
    return f('El servicio de correo rechazó el envío', 'Resend devolvió un error al procesar el correo.', [
      'Pulse "Reintentar" en unos minutos.', 'Si persiste, comparta el detalle técnico con el administrador.'])
  }
  return f('Error inesperado', 'Ocurrió un error no identificado durante el envío.', [
    'Pulse "Reintentar".', 'Si persiste, copie el detalle técnico y envíelo al administrador.'])
}

export type PasoInfo = { clave: ClavePaso; titulo: string; detalle: string; icono: LucideIcon }
export type TextosProgreso = { enCurso: string; ok: string; mensajeOk: string }
const TEXTOS_CARTA: TextosProgreso = {
  enCurso: 'Enviando carta de reevaluación…', ok: 'Correo enviado',
  mensajeOk: 'La carta se envió con el PDF adjunto y quedó registrada en el historial de envíos. La reevaluación aparece como Enviada.',
}

export default function ProgresoEnvio({ abierto, estados, falla, destino, pasoFallido, onReintentar, onCerrar, pasos = PASOS, textos = TEXTOS_CARTA }: {
  pasos?: PasoInfo[]
  textos?: TextosProgreso
  abierto: boolean
  estados: Record<ClavePaso, EstadoPaso>
  falla: Falla | null
  destino: string
  pasoFallido: ClavePaso | null
  onReintentar: () => void
  onCerrar: () => void
}) {
  const [segundos, setSegundos] = useState(0)
  const [copiado, setCopiado] = useState(false)
  const enCurso = pasos.some((p) => estados[p.clave] === 'en_curso')
  const terminado = pasos.every((p) => estados[p.clave] === 'ok')

  useEffect(() => {
    if (!abierto || !enCurso) return
    const inicio = Date.now()
    setSegundos(0)
    const t = setInterval(() => setSegundos(Math.floor((Date.now() - inicio) / 1000)), 500)
    return () => clearInterval(t)
  }, [abierto, enCurso])

  if (!abierto) return null
  const hechos = pasos.filter((p) => estados[p.clave] === 'ok').length
  const porcentaje = terminado ? 100 : Math.round(((hechos + (enCurso ? 0.5 : 0)) / pasos.length) * 100)
  const barra = falla ? 'bg-rose-500' : terminado ? 'bg-emerald-500' : 'termometro-relleno'

  return createPortal(
    <div className="modal-overlay fixed inset-0 z-[90] grid place-items-center bg-[#061536]/60 p-4 backdrop-blur-sm">
      <div className="modal-panel w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-live="polite">
        <div className={`px-5 py-4 text-white ${falla ? 'bg-gradient-to-r from-rose-600 to-rose-500' : terminado ? 'bg-gradient-to-r from-emerald-600 to-emerald-500' : 'bg-gradient-to-r from-brand to-brand-light'}`}>
          <div className="flex items-center gap-2 text-base font-semibold">
            {falla ? <AlertTriangle size={18} /> : terminado ? <MailCheck size={18} /> : <Loader2 size={18} className="animate-spin" />}
            {falla ? `No se pudo enviar · ${falla.tipo}` : terminado ? textos.ok : textos.enCurso}
          </div>
          <div className="mt-0.5 truncate text-xs text-white/80">Destinatario: {destino}</div>
        </div>

        <div className="space-y-4 p-5">
          {/* Termómetro */}
          <div>
            <div className="mb-1 flex justify-between text-xs text-slate-500">
              <span>{falla ? 'Proceso detenido' : terminado ? 'Proceso completado' : `Paso ${Math.min(hechos + 1, pasos.length)} de ${pasos.length}`}</span>
              <span className="tabular-nums">{porcentaje}%{enCurso && segundos > 0 ? ` · ${segundos} s` : ''}</span>
            </div>
            <div className="h-4 overflow-hidden rounded-full bg-slate-100 shadow-inner">
              <div className={`h-full rounded-full transition-all duration-500 ${barra}`} style={{ width: `${Math.max(porcentaje, 4)}%` }} />
            </div>
          </div>

          {/* Etapas */}
          <ol className="space-y-1.5">
            {pasos.map((p) => {
              const e = estados[p.clave]
              const estilo = { ok: 'bg-emerald-500 text-white', error: 'bg-rose-500 text-white', en_curso: 'bg-brand text-white', pendiente: 'bg-slate-100 text-slate-400' }[e]
              return (
                <li key={p.clave} className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${e === 'en_curso' ? 'bg-brand-50' : e === 'error' ? 'bg-rose-50' : ''}`}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${estilo}`}>
                    {e === 'ok' ? <Check size={15} /> : e === 'error' ? <X size={15} /> : e === 'en_curso' ? <Loader2 size={15} className="animate-spin" /> : <p.icono size={14} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${e === 'pendiente' ? 'text-slate-400' : 'font-medium text-slate-800'}`}>{p.titulo}</span>
                    <span className="block text-[11px] text-slate-500">{e === 'error' ? 'Falló en este paso' : p.detalle}</span>
                  </span>
                </li>
              )
            })}
          </ol>

          {enCurso && segundos >= 15 && (
            <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">El envío está tardando más de lo normal. No cierre esta ventana; si supera un minuto, revise su conexión.</p>
          )}

          {/* Falla y acciones */}
          {falla && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm">
              <div className="font-semibold text-rose-700">{falla.mensaje}</div>
              <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-rose-700/80">Qué hacer</div>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-slate-700">{falla.acciones.map((a) => <li key={a}>{a}</li>)}</ol>
              <details className="mt-2 text-xs text-slate-500">
                <summary className="cursor-pointer hover:text-slate-700">Detalle técnico{pasoFallido ? ` (paso: ${pasos.find((p) => p.clave === pasoFallido)?.titulo})` : ''}</summary>
                <code className="mt-1 block whitespace-pre-wrap break-all rounded-lg bg-white p-2 text-[11px] text-slate-600">{falla.tecnico}</code>
              </details>
            </div>
          )}

          {terminado && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{textos.mensajeOk}</p>}
        </div>

        {!enCurso && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">
            {falla && (
              <Boton variante="fantasma" className="mr-auto" onClick={() => { navigator.clipboard?.writeText(`${falla.tipo}: ${falla.tecnico}`); setCopiado(true); setTimeout(() => setCopiado(false), 1500) }}>
                <Copy size={14} /> {copiado ? 'Copiado' : 'Copiar detalle'}
              </Boton>
            )}
            {falla?.reintentable && <Boton variante="secundario" onClick={onReintentar}><RotateCcw size={15} /> Reintentar</Boton>}
            <Boton onClick={onCerrar}>{terminado ? 'Listo' : 'Cerrar'}</Boton>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

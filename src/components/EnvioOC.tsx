import { useEffect, useState } from 'react'
import { FileText, Send, FileSearch, FileOutput, ClipboardCheck, AlertTriangle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { cargarDatosOC, enviarCorreoOC, nombreArchivoOC, ocBase64, ocBlobUrl, vistaPreviaCorreoOC, type DatosOC, type VistaCorreoOC } from '../lib/ordenCompra'
import { moneda } from '../lib/formato'
import { Boton, Modal, Spinner, Tabs } from './ui'
import ProgresoEnvio, { diagnosticar, type ClavePaso, type EstadoPaso, type Falla, type PasoInfo } from './ProgresoEnvio'

const PASOS_OC: PasoInfo[] = [
  { clave: 'guardar', titulo: 'Preparando la orden de compra', detalle: 'Datos del proveedor, ítems y condiciones', icono: FileSearch },
  { clave: 'pdf', titulo: 'Generando la OC en PDF', detalle: 'Documento que se adjunta al correo', icono: FileOutput },
  { clave: 'enviar', titulo: 'Enviando el correo al proveedor', detalle: 'Servicio de correo Resend', icono: Send },
  { clave: 'registro', titulo: 'Registrando el envío', detalle: 'Seguimiento de la solicitud', icono: ClipboardCheck },
]
const INICIAL: Record<ClavePaso, EstadoPaso> = { guardar: 'pendiente', pdf: 'pendiente', enviar: 'pendiente', registro: 'pendiente' }

/** Vista previa del correo y del PDF de la OC; al confirmar, envío con termómetro de progreso */
export default function EnvioOC({ requerimientoId, abierto, recienEmitida, onClose, onEnviado }: {
  requerimientoId: number; abierto: boolean; recienEmitida?: boolean; onClose: () => void; onEnviado: () => void
}) {
  const { perfil } = useAuth()
  const [vista, setVista] = useState<'correo' | 'pdf'>('correo')
  const [correo, setCorreo] = useState<VistaCorreoOC | null>(null)
  const [datos, setDatos] = useState<DatosOC | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  // termómetro
  const [progreso, setProgreso] = useState(false)
  const [pasos, setPasos] = useState(INICIAL)
  const [falla, setFalla] = useState<Falla | null>(null)
  const [pasoFallido, setPasoFallido] = useState<ClavePaso | null>(null)

  useEffect(() => {
    if (!abierto) return
    let url: string | null = null
    setCorreo(null); setDatos(null); setPdfUrl(null); setErrorCarga(null); setVista('correo')
    ;(async () => {
      try {
        const [c, d] = await Promise.all([vistaPreviaCorreoOC(requerimientoId), cargarDatosOC(requerimientoId, perfil?.nombre ?? '')])
        setCorreo(c); setDatos(d)
        url = await ocBlobUrl(d); setPdfUrl(url)
      } catch (e) { setErrorCarga((e as Error).message) }
    })()
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [abierto, requerimientoId, perfil?.nombre])

  async function enviar() {
    const estados = { ...INICIAL }
    const marcar = (k: ClavePaso, e: EstadoPaso) => { estados[k] = e; setPasos({ ...estados }) }
    setFalla(null); setPasoFallido(null); setPasos({ ...estados }); setProgreso(true)
    let actual: ClavePaso = 'guardar'
    try {
      marcar('guardar', 'en_curso')
      const d = await cargarDatosOC(requerimientoId, perfil?.nombre ?? '')
      if (!d.proveedor.correo) throw new Error('El proveedor no tiene correo registrado (correo válido). Complételo en Proveedores.')
      marcar('guardar', 'ok')

      actual = 'pdf'; marcar('pdf', 'en_curso')
      const pdf = await ocBase64(d)
      if (!pdf || pdf.length < 1000) throw new Error('El PDF generado está vacío')
      marcar('pdf', 'ok')

      actual = 'enviar'; marcar('enviar', 'en_curso')
      await enviarCorreoOC(requerimientoId, pdf, nombreArchivoOC(d))
      marcar('enviar', 'ok')

      actual = 'registro'; marcar('registro', 'en_curso')
      const { data } = await supabase.from('requerimiento_eventos').select('id').eq('requerimiento_id', requerimientoId).eq('estado', 'oc_enviada')
        .gte('created_at', new Date(Date.now() - 5 * 60_000).toISOString()).limit(1)
      if (!data?.length) throw new Error('El correo salió pero no se confirmó el registro en el seguimiento. Actualice la página para verificarlo.')
      marcar('registro', 'ok')
      onEnviado()
    } catch (e) {
      marcar(actual, 'error'); setPasoFallido(actual); setFalla(diagnosticar(actual, e))
    }
  }

  const sinCorreo = !!correo && !correo.destinatarios
  return (
    <>
      <Modal open={abierto && !progreso} onClose={onClose} ancho="max-w-5xl" titulo={`Enviar orden de compra ${datos?.r.oc?.numero_oc ?? ''} al proveedor`}
        pie={<>
          <span className="mr-auto text-xs text-slate-500">{recienEmitida ? 'La OC ya quedó emitida; si no la envía ahora puede hacerlo luego con «Reenviar OC al proveedor».' : 'Revise el correo y el PDF antes de enviar.'}</span>
          <Boton variante="secundario" onClick={onClose}>{recienEmitida ? 'Enviar después' : 'Cancelar'}</Boton>
          <Boton variante="acento" disabled={!correo || !pdfUrl || sinCorreo} onClick={enviar}><Send size={15} /> Enviar al proveedor</Boton>
        </>}>
        {errorCarga && <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><AlertTriangle size={16} /> No se pudo preparar la vista previa: {errorCarga}</div>}
        {!errorCarga && !correo && <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>}
        {correo && (
          <>
            <div className="mb-3 grid gap-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="flex gap-2"><span className="w-20 shrink-0 text-slate-500">Para</span>
                {correo.destinatarios ? <b className="text-slate-800">{correo.destinatarios}</b> : <b className="text-rose-600">El proveedor no tiene correo: regístrelo en Proveedores</b>}</div>
              {correo.copia && <div className="flex gap-2"><span className="w-20 shrink-0 text-slate-500">CCO</span><span>{correo.copia}</span></div>}
              <div className="flex gap-2"><span className="w-20 shrink-0 text-slate-500">Asunto</span><span className="font-medium">{correo.asunto}</span></div>
              <div className="flex gap-2"><span className="w-20 shrink-0 text-slate-500">Adjunto</span>
                <span className="inline-flex items-center gap-1 text-rose-700"><FileText size={14} /> {datos ? nombreArchivoOC(datos) : '…'}</span>
                {datos && <span className="text-slate-400">· total {moneda((datos.r.items ?? []).reduce((a, i) => a + Number(i.cantidad) * Number(i.valor_unitario ?? 0), 0))}</span>}</div>
            </div>
            <Tabs value={vista} onChange={setVista} tabs={[{ value: 'correo', label: 'Correo' }, { value: 'pdf', label: 'PDF de la OC' }]} />
            {vista === 'correo'
              ? <iframe title="Vista previa del correo" srcDoc={correo.html} sandbox="" className="h-[56vh] w-full rounded-xl border border-slate-200 bg-[#E4E9F3]" />
              : pdfUrl ? <iframe title="PDF de la OC" src={pdfUrl} className="h-[56vh] w-full rounded-xl border border-slate-200" /> : <div className="flex justify-center py-20"><Spinner /></div>}
          </>
        )}
      </Modal>

      <ProgresoEnvio abierto={progreso} estados={pasos} falla={falla} destino={correo?.destinatarios ?? ''} pasoFallido={pasoFallido}
        pasos={PASOS_OC}
        textos={{ enCurso: 'Enviando la orden de compra…', ok: 'Orden de compra enviada',
          mensajeOk: 'El proveedor recibió el correo con la orden de compra en PDF. El envío quedó registrado en el seguimiento de la solicitud.' }}
        onReintentar={enviar}
        onCerrar={() => { const exito = !falla && pasos.registro === 'ok'; setProgreso(false); if (exito) onClose() }} />
    </>
  )
}


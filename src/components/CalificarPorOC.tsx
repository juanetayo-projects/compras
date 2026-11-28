import { useEffect, useState, type FormEvent } from 'react'
import { Search, Star, Eye, Clock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { estadoSolicitud, SELECT_SOLICITUD, type Evaluacion, type Solicitud } from '../lib/tipos'
import { fechaCorta, moneda } from '../lib/formato'
import type { ObjetivoEvaluacion } from './EvaluacionForm'
import { Badge, Boton, CLASE_CAMPO, Modal, Spinner } from './ui'

/** La calificación siempre se liga a una orden de compra: primero se busca la OC */
export default function CalificarPorOC({ open, onClose, onElegir }: { open: boolean; onClose: () => void; onElegir: (o: ObjetivoEvaluacion) => void }) {
  const [oc, setOc] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [resultado, setResultado] = useState<Solicitud[] | null>(null)
  useEffect(() => { if (open) { setOc(''); setResultado(null) } }, [open])

  async function buscar(e: FormEvent) {
    e.preventDefault()
    if (!oc.trim()) return
    setBuscando(true)
    const { data } = await supabase.from('solicitudes').select(SELECT_SOLICITUD).eq('numero_oc', oc.trim()).order('id', { ascending: false })
    setResultado((data ?? []) as Solicitud[])
    setBuscando(false)
  }

  async function verCalificacion(s: Solicitud) {
    const { data } = await supabase.from('evaluaciones').select('*, proveedor:proveedores(id, nit, razon_social)').eq('id', s.evaluacion!.id).single()
    if (data) onElegir({ tipo: 'solicitud', solicitud: s, evaluacion: data as Evaluacion })
  }

  return (
    <Modal open={open} onClose={onClose} titulo="Calificar proveedor por N° de orden de compra" ancho="max-w-2xl"
      pie={<Boton variante="secundario" onClick={onClose}>Cerrar</Boton>}>
      <form onSubmit={buscar} className="flex gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input autoFocus className={`${CLASE_CAMPO} pl-9`} placeholder="Escriba el N° de la OC…" value={oc} onChange={(e) => setOc(e.target.value)} />
        </div>
        <Boton type="submit" disabled={buscando || !oc.trim()}>{buscando ? <Spinner className="h-4 w-4" /> : <Search size={15} />} Buscar</Boton>
      </form>
      <p className="mt-2 text-xs text-slate-500">Solo se califican órdenes de compra registradas y entregadas (Etapa 3). Una OC se califica una sola vez.</p>

      {resultado && (
        <div className="mt-4 space-y-2">
          {!resultado.length && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">No hay una solicitud con la OC <b>{oc}</b>. Regístrela primero en Solicitudes de compra (Etapa 2).</div>}
          {resultado.map((s) => {
            const est = estadoSolicitud(s)
            return (
              <div key={s.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-slate-800">OC {s.numero_oc} · {s.proveedor?.razon_social ?? 'Sin proveedor'}</div>
                  <div className="text-xs text-slate-500">{s.proceso} · {moneda(s.valor_compra)} · {s.fecha_entrega_servicio ? `entregada ${fechaCorta(s.fecha_entrega_servicio)}` : 'sin entrega'}</div>
                  <Badge className={`mt-1 ${est.clase}`}>{est.texto}</Badge>
                </div>
                {s.anulada ? <span className="text-xs text-slate-400">Anulada</span>
                  : s.etapa < 3 ? <span className="flex items-center gap-1 text-xs text-amber-700"><Clock size={13} /> Aún no entregada</span>
                  : s.evaluacion ? <Boton variante="secundario" onClick={() => verCalificacion(s)}><Eye size={15} /> Ver calificación</Boton>
                  : <Boton variante="acento" onClick={() => onElegir({ tipo: 'solicitud', solicitud: s })}><Star size={15} /> Calificar</Boton>}
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Sparkles, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esAdmin } from '../lib/authContext'
import { CRITERIOS, COLOR_CATEGORIA, categoriaDe, puntajeDe, sugerirTiempo, type ClaveCriterio } from '../lib/constantes'
import { diasEntre, fechaCorta, moneda, puntajeTxt, textoDias } from '../lib/formato'
import type { Evaluacion, Solicitud } from '../lib/tipos'
import type { Proveedor } from '../hooks/useCatalogos'
import { Badge, Boton, CLASE_CAMPO, Calculado, Campo, Modal, SelectBuscable } from './ui'

export type ObjetivoEvaluacion =
  | { tipo: 'solicitud'; solicitud: Solicitud; evaluacion?: Evaluacion | null }
  | { tipo: 'evaluacion'; evaluacion: Evaluacion }
  | { tipo: 'manual' }

type Crit = Record<ClaveCriterio, number | null>
const critVacios = (): Crit => ({ c1_cantidades: 3, c2_tiempo: null, c3_estado: 3, c4_desabastecimiento: 3, c5_reclamos: 3, c6_efectividad: 3 })

/** Calificación del proveedor por orden de compra (hoja "SEGUIMIENTO PROVEEDORES") */
export default function EvaluacionForm({ objetivo, proveedores, onClose, onGuardado }: {
  objetivo: ObjetivoEvaluacion | null
  proveedores: Proveedor[]
  onClose: () => void
  onGuardado: () => void
}) {
  const { perfil } = useAuth()
  const { notify, confirm } = useAlert()
  const [crit, setCrit] = useState<Crit>(critVacios)
  const [datos, setDatos] = useState({ proveedor_id: '', numero_oc: '', fecha_acuerdo: '', fecha_recibido: '', numero_factura: '', valor_factura: '', observaciones: '' })
  const [guardando, setGuardando] = useState(false)

  const existente = objetivo?.tipo === 'evaluacion' ? objetivo.evaluacion : objetivo?.tipo === 'solicitud' ? objetivo.evaluacion ?? null : null
  const solicitud = objetivo?.tipo === 'solicitud' ? objetivo.solicitud : null

  useEffect(() => {
    if (!objetivo) return
    if (existente) {
      setCrit({
        c1_cantidades: existente.c1_cantidades, c2_tiempo: existente.c2_tiempo, c3_estado: existente.c3_estado,
        c4_desabastecimiento: existente.c4_desabastecimiento, c5_reclamos: existente.c5_reclamos, c6_efectividad: existente.c6_efectividad,
      })
      setDatos({
        proveedor_id: String(existente.proveedor_id), numero_oc: existente.numero_oc ?? '', fecha_acuerdo: existente.fecha_acuerdo ?? '',
        fecha_recibido: existente.fecha_recibido ?? '', numero_factura: existente.numero_factura ?? '',
        valor_factura: existente.valor_factura === null ? '' : String(existente.valor_factura), observaciones: existente.observaciones ?? '',
      })
    } else if (solicitud) {
      const c = critVacios()
      c.c2_tiempo = sugerirTiempo(solicitud.dias_retraso_proveedor)
      setCrit(c)
      setDatos({
        proveedor_id: String(solicitud.proveedor_id ?? ''), numero_oc: solicitud.numero_oc ?? '', fecha_acuerdo: solicitud.fecha_entrega_acordada_proveedor ?? '',
        fecha_recibido: solicitud.fecha_entrega_servicio ?? '', numero_factura: solicitud.factura ?? '',
        valor_factura: solicitud.valor_compra === null ? '' : String(solicitud.valor_compra), observaciones: '',
      })
    } else {
      setCrit(critVacios())
      setDatos({ proveedor_id: '', numero_oc: '', fecha_acuerdo: '', fecha_recibido: '', numero_factura: '', valor_factura: '', observaciones: '' })
    }
  }, [objetivo, existente, solicitud])

  const retraso = diasEntre(datos.fecha_acuerdo, datos.fecha_recibido)
  const sugerido = sugerirTiempo(retraso)
  const puntaje = puntajeDe(crit)
  const categoria = categoriaDe(puntaje)
  const opcionesProv = useMemo(() => proveedores.map((p) => ({ value: String(p.id), label: p.razon_social, detalle: `NIT ${p.nit}` })), [proveedores])
  const nombreProv = proveedores.find((p) => String(p.id) === datos.proveedor_id)?.razon_social

  async function guardar() {
    if (!datos.proveedor_id) return notify('Seleccione el proveedor.', 'warning')
    if (!datos.fecha_recibido) return notify('Indique la fecha de recibido del producto o servicio: define el semestre de la reevaluación.', 'warning')
    const faltan = CRITERIOS.filter((c) => !crit[c.clave])
    if (faltan.length) return notify(`Califique: ${faltan.map((c) => c.titulo).join(', ')}.`, 'warning')
    const payload = {
      ...crit,
      proveedor_id: Number(datos.proveedor_id), numero_oc: datos.numero_oc.trim() || null, fecha_acuerdo: datos.fecha_acuerdo || null,
      fecha_recibido: datos.fecha_recibido || null, numero_factura: datos.numero_factura.trim() || null,
      valor_factura: datos.valor_factura.trim() === '' ? null : Number(datos.valor_factura), observaciones: datos.observaciones.trim() || null,
    }
    setGuardando(true)
    const { error } = existente
      ? await supabase.from('evaluaciones').update(payload).eq('id', existente.id)
      : await supabase.from('evaluaciones').insert({ ...payload, solicitud_id: solicitud?.id ?? null, creado_por: perfil?.id })
    setGuardando(false)
    if (error) return notify(`No se pudo guardar la calificación: ${error.message}`, 'error')
    notify(`Calificación registrada: ${puntajeTxt(puntaje)} · ${categoria}.`, 'success')
    onGuardado()
  }

  async function eliminar() {
    if (!existente) return
    const ok = await confirm('¿Eliminar esta calificación? Dejará de contar en la reevaluación semestral.', { titulo: 'Eliminar calificación', variante: 'peligro', textoConfirmar: 'Eliminar' })
    if (!ok) return
    const { error } = await supabase.from('evaluaciones').delete().eq('id', existente.id)
    if (error) return notify(error.message, 'error')
    notify('Calificación eliminada.', 'success')
    onGuardado()
  }

  return (
    <Modal open={!!objetivo} onClose={onClose} titulo={`Calificación del proveedor${nombreProv ? ` · ${nombreProv}` : ''}`} ancho="max-w-5xl" cerrableFuera={false}
      pie={<>
        {existente && esAdmin(perfil) && <Boton variante="fantasma" className="mr-auto text-rose-600 hover:bg-rose-50" onClick={eliminar}><Trash2 size={15} /> Eliminar</Boton>}
        <Boton variante="secundario" onClick={onClose}>Cancelar</Boton>
        <Boton onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar calificación'}</Boton>
      </>}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-3">
          <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Proveedor <span className="text-rose-500">*</span></span>
              <SelectBuscable value={datos.proveedor_id} onChange={(v) => setDatos({ ...datos, proveedor_id: v })} options={opcionesProv} disabled={!!solicitud} />
            </div>
            <Campo etiqueta="N° orden de compra"><input className={CLASE_CAMPO} disabled={!!solicitud} value={datos.numero_oc} onChange={(e) => setDatos({ ...datos, numero_oc: e.target.value })} /></Campo>
            <Campo etiqueta="Fecha acuerdo prov. entrega"><input type="date" className={CLASE_CAMPO} value={datos.fecha_acuerdo} onChange={(e) => setDatos({ ...datos, fecha_acuerdo: e.target.value })} /></Campo>
            <Campo etiqueta="Fecha recibido producto / servicio" requerido><input type="date" className={CLASE_CAMPO} value={datos.fecha_recibido} onChange={(e) => setDatos({ ...datos, fecha_recibido: e.target.value })} /></Campo>
            <Calculado etiqueta="Tiempo de entrega del proveedor" valor={retraso === null ? '—' : retraso <= 0 ? `A tiempo (${textoDias(retraso)})` : `${textoDias(retraso)} tarde`}
              tono={retraso === null ? 'slate' : retraso <= 0 ? 'green' : retraso <= 2 ? 'amber' : 'red'} />
            <Campo etiqueta="N° factura / remisión"><input className={CLASE_CAMPO} value={datos.numero_factura} onChange={(e) => setDatos({ ...datos, numero_factura: e.target.value })} /></Campo>
            <Campo etiqueta="Valor factura ($)"><input type="number" step="any" className={CLASE_CAMPO} value={datos.valor_factura} onChange={(e) => setDatos({ ...datos, valor_factura: e.target.value })} /></Campo>
            <Campo etiqueta="Tipo de evaluación"><input className={CLASE_CAMPO} value="Seguimiento" disabled /></Campo>
          </section>

          {CRITERIOS.map((c, i) => (
            <fieldset key={c.clave} className="rounded-2xl border border-slate-200 p-3">
              <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-slate-800">
                {i + 1}. {c.titulo} <span className="text-xs font-normal text-slate-400">peso {c.peso * 100}%</span>
                {c.clave === 'c2_tiempo' && sugerido && (
                  <button type="button" onClick={() => setCrit({ ...crit, c2_tiempo: sugerido })}
                    className="ml-1 inline-flex items-center gap-1 rounded-full bg-acento-claro px-2 py-0.5 text-[11px] font-medium text-acento hover:brightness-95">
                    <Sparkles size={11} /> Sugerido por fechas: {sugerido}
                  </button>
                )}
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {([3, 2, 1] as const).map((v) => {
                  const activo = crit[c.clave] === v
                  const tono = v === 3 ? 'border-emerald-400 bg-emerald-50 ring-emerald-300' : v === 2 ? 'border-amber-400 bg-amber-50 ring-amber-300' : 'border-rose-400 bg-rose-50 ring-rose-300'
                  return (
                    <button key={v} type="button" onClick={() => setCrit({ ...crit, [c.clave]: v })}
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-left text-xs transition hover:bg-brand-50 ${activo ? `${tono} ring-2` : 'border-slate-200 bg-white text-slate-600'}`}>
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${activo ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}>{v}</span>
                      <span className="leading-snug">{c.opciones[v]}</span>
                    </button>
                  )
                })}
              </div>
            </fieldset>
          ))}
          <Campo etiqueta="Observaciones"><textarea rows={2} className={`${CLASE_CAMPO} resize-y`} value={datos.observaciones} onChange={(e) => setDatos({ ...datos, observaciones: e.target.value })} /></Campo>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-0 lg:self-start">
          <div className="rounded-2xl bg-gradient-to-br from-brand to-brand-light p-5 text-center text-white shadow-neu">
            <div className="text-xs uppercase tracking-wide text-white/70">Calificación del proveedor</div>
            <div className="mt-1 text-5xl font-bold tabular-nums">{puntajeTxt(puntaje)}</div>
            <div className="text-xs text-white/70">sobre 3,00</div>
            {categoria && <Badge className={`mt-3 ${COLOR_CATEGORIA[categoria].badge}`}>{categoria}</Badge>}
          </div>
          <div className="rounded-2xl border border-slate-200 p-3 text-xs">
            <div className="mb-2 font-semibold text-slate-700">Ponderación</div>
            {CRITERIOS.map((c, i) => (
              <div key={c.clave} className="flex justify-between py-0.5 text-slate-600">
                <span>{i + 1}. {c.titulo.split(' ').slice(0, 2).join(' ')}…</span>
                <span className="tabular-nums">{crit[c.clave] ?? '—'} × {c.peso.toFixed(2)} = <b>{crit[c.clave] ? (crit[c.clave]! * c.peso).toFixed(2) : '—'}</b></span>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-slate-200 p-3 text-[11px] leading-relaxed text-slate-500">
            <b className="text-slate-700">Rangos:</b> 2,50–3,00 Cumple · 2,00–2,49 Debe mejorar · 1,00–1,99 No cumple.
            {solicitud && <div className="mt-2">OC {solicitud.numero_oc} · {moneda(solicitud.valor_compra)} · entregada {fechaCorta(solicitud.fecha_entrega_servicio)}</div>}
          </div>
        </aside>
      </div>
    </Modal>
  )
}

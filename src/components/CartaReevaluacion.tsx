import { useEffect, useState } from 'react'
import { Download, Save, Send, MailX, History } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { ACCION_CATEGORIA, COLOR_CATEGORIA, CRITERIOS, RANGOS_CATEGORIA, type Categoria } from '../lib/constantes'
import { puntajeTxt } from '../lib/formato'
import { TEXTO_SALUDO, cartaBase64, descargarCarta, ponderado, textoResultado, type DatosCarta } from '../lib/carta'
import type { Consolidado, Reevaluacion } from '../lib/tipos'
import type { Proveedor } from '../hooks/useCatalogos'
import { Badge, Boton, CLASE_CAMPO, Campo, Modal } from './ui'
import ProgresoEnvio, { diagnosticar, type ClavePaso, type EstadoPaso, type Falla } from './ProgresoEnvio'

export type FilaReev = { cons: Consolidado; proveedor?: Proveedor; reev: Reevaluacion | null }
type Envio = { id: number; destinatarios: string; estado: string; detalle: string | null; created_at: string }

export default function CartaReevaluacion({ fila, anio, semestre, puedeEditar, onClose, onCambio }: {
  fila: FilaReev | null; anio: number; semestre: 1 | 2; puedeEditar: boolean; onClose: () => void; onCambio: () => void
}) {
  const { notify, confirm } = useAlert()
  const [plan, setPlan] = useState('')
  const [catSuministro, setCatSuministro] = useState('')
  const [param, setParam] = useState<Record<string, string>>({})
  const [envios, setEnvios] = useState<Envio[]>([])
  const [trabajando, setTrabajando] = useState<'' | 'guardar' | 'pdf' | 'enviar'>('')
  const [progreso, setProgreso] = useState(false)
  const [pasos, setPasos] = useState<Record<ClavePaso, EstadoPaso>>({ guardar: 'pendiente', pdf: 'pendiente', enviar: 'pendiente', registro: 'pendiente' })
  const [falla, setFalla] = useState<Falla | null>(null)
  const [pasoFallido, setPasoFallido] = useState<ClavePaso | null>(null)
  const [destino, setDestino] = useState('')

  useEffect(() => {
    if (!fila) return
    setPlan(fila.reev?.plan_mejora ?? '')
    setCatSuministro(fila.proveedor?.categoria ?? '')
    supabase.from('parametros').select('*').then(({ data }) => setParam(Object.fromEntries((data ?? []).map((p) => [p.clave, p.valor]))))
    // Categoría de suministro más frecuente en las compras del proveedor, si no tiene una propia
    if (!fila.proveedor?.categoria) {
      supabase.from('solicitudes').select('categoria').eq('proveedor_id', fila.cons.proveedor_id).limit(500).then(({ data }) => {
        const c = new Map<string, number>()
        for (const r of data ?? []) c.set(r.categoria, (c.get(r.categoria) ?? 0) + 1)
        const top = [...c.entries()].sort((a, b) => b[1] - a[1])[0]
        if (top) setCatSuministro(top[0])
      })
    }
    if (fila.reev) {
      supabase.from('envios_correo').select('*').eq('reevaluacion_id', fila.reev.id).order('created_at', { ascending: false })
        .then(({ data }) => setEnvios((data ?? []) as Envio[]))
    } else setEnvios([])
  }, [fila])

  if (!fila) return null
  const { cons, proveedor } = fila
  const cat = cons.categoria as Categoria
  const datos: DatosCarta = {
    nit: proveedor?.nit ?? '', razonSocial: proveedor?.razon_social ?? '', categoriaSuministro: catSuministro, anio, semestre,
    nEvaluaciones: cons.n_evaluaciones, criterios: CRITERIOS.map((c) => Number(cons[c.corto])), puntaje: Number(cons.puntaje), planMejora: plan,
    firma1Nombre: param.firma1_nombre ?? '', firma1Cargo: param.firma1_cargo ?? '', firma2Nombre: param.firma2_nombre ?? '', firma2Cargo: param.firma2_cargo ?? '',
    correosContacto: param.correos_contacto ?? '',
  }

  /** Guarda la foto del consolidado + plan de mejora (tabla reevaluaciones) */
  async function guardar(silencioso = false): Promise<number | null> {
    setTrabajando('guardar')
    const payload = {
      proveedor_id: cons.proveedor_id, anio, semestre, n_evaluaciones: cons.n_evaluaciones,
      c1: cons.c1, c2: cons.c2, c3: cons.c3, c4: cons.c4, c5: cons.c5, c6: cons.c6, puntaje: cons.puntaje, categoria: cons.categoria,
      plan_mejora: plan.trim() || null,
    }
    const { data, error } = await supabase.from('reevaluaciones').upsert(payload, { onConflict: 'proveedor_id,anio,semestre' }).select('id').single()
    setTrabajando('')
    if (error) { notify(`No se pudo guardar: ${error.message}`, 'error'); return null }
    if (!silencioso) notify('Reevaluación guardada.', 'success')
    onCambio()
    return data.id as number
  }

  async function pdf() {
    setTrabajando('pdf')
    try { await descargarCarta(datos) } catch (e) { notify(`No se pudo generar el PDF: ${(e as Error).message}`, 'error') }
    setTrabajando('')
  }

  async function enviar() {
    if (!proveedor?.correo) return notify('El proveedor no tiene correo registrado. Complételo en Proveedores.', 'warning')
    if (cat !== 'Cumple' && !plan.trim()) {
      const seguir = await confirm('La categoría es "' + cat + '" y no se registró un plan de mejora. ¿Enviar de todas formas?', { titulo: 'Plan de mejora vacío', textoConfirmar: 'Enviar' })
      if (!seguir) return
    }
    const destinos = [proveedor.correo, proveedor.correo_copia].filter(Boolean).join(', ')
    const ok = await confirm(`Se enviará la carta de reevaluación ${anio}-S${semestre} (${puntajeTxt(cons.puntaje)} · ${cat}) a: ${destinos}.`, {
      titulo: 'Enviar resultado al proveedor', textoConfirmar: 'Enviar correo',
    })
    if (!ok) return
    setDestino(destinos)
    await ejecutarEnvio()
  }

  /** Envío paso a paso con termómetro; si un paso falla se detiene y explica qué hacer */
  async function ejecutarEnvio() {
    const estados: Record<ClavePaso, EstadoPaso> = { guardar: 'pendiente', pdf: 'pendiente', enviar: 'pendiente', registro: 'pendiente' }
    const marcar = (k: ClavePaso, e: EstadoPaso) => { estados[k] = e; setPasos({ ...estados }) }
    setFalla(null); setPasoFallido(null); setPasos({ ...estados }); setProgreso(true); setTrabajando('enviar')
    let actual: ClavePaso = 'guardar'
    try {
      marcar('guardar', 'en_curso')
      const { data: reev, error: e1 } = await supabase.from('reevaluaciones').upsert({
        proveedor_id: cons.proveedor_id, anio, semestre, n_evaluaciones: cons.n_evaluaciones,
        c1: cons.c1, c2: cons.c2, c3: cons.c3, c4: cons.c4, c5: cons.c5, c6: cons.c6, puntaje: cons.puntaje, categoria: cons.categoria,
        plan_mejora: plan.trim() || null,
      }, { onConflict: 'proveedor_id,anio,semestre' }).select('id').single()
      if (e1 || !reev) throw new Error(e1?.message ?? 'Sin respuesta al guardar')
      marcar('guardar', 'ok')

      actual = 'pdf'; marcar('pdf', 'en_curso')
      const pdfBase64 = await cartaBase64(datos)
      if (!pdfBase64 || pdfBase64.length < 1000) throw new Error('El PDF generado está vacío')
      marcar('pdf', 'ok')

      actual = 'enviar'; marcar('enviar', 'en_curso')
      const { data, error } = await supabase.functions.invoke('enviar-reevaluacion', { body: { reevaluacionId: reev.id, pdfBase64, textoResultado: textoResultado(datos) } })
      if (error) {
        const detalle = await (error as { context?: Response }).context?.json?.().catch(() => null)
        const estado = (error as { context?: Response }).context?.status
        throw new Error(`${detalle?.error ?? error.message}${estado ? ` (HTTP ${estado})` : ''}`)
      }
      if (data?.error) throw new Error(data.error)
      marcar('enviar', 'ok')

      actual = 'registro'; marcar('registro', 'en_curso')
      const { data: verif } = await supabase.from('reevaluaciones').select('estado').eq('id', reev.id).single()
      if (verif?.estado !== 'enviada') throw new Error('El correo salió pero no se confirmó el registro del envío. Actualice la página para verificar el estado.')
      marcar('registro', 'ok')
      onCambio()
    } catch (e) {
      marcar(actual, 'error')
      setPasoFallido(actual)
      setFalla(diagnosticar(actual, e))
    } finally {
      setTrabajando('')
    }
  }

  return (
    <Modal open onClose={onClose} titulo={`Reevaluación ${anio}-S${semestre} · ${proveedor?.razon_social ?? ''}`} ancho="max-w-6xl"
      pie={<>
        {fila.reev?.estado === 'enviada' && <span className="mr-auto text-xs text-teal-700">Enviada a {fila.reev.enviado_a} el {new Date(fila.reev.enviado_at!).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</span>}
        <Boton variante="secundario" onClick={onClose}>Cerrar</Boton>
        <Boton variante="secundario" onClick={pdf} disabled={!!trabajando}><Download size={15} /> {trabajando === 'pdf' ? 'Generando…' : 'Descargar PDF'}</Boton>
        {puedeEditar && <Boton variante="secundario" onClick={() => guardar()} disabled={!!trabajando}><Save size={15} /> Guardar</Boton>}
        {puedeEditar && (
          <Boton variante="acento" onClick={enviar} disabled={!!trabajando || !proveedor?.correo} title={proveedor?.correo ? '' : 'Proveedor sin correo'}>
            {proveedor?.correo ? <Send size={15} /> : <MailX size={15} />} {trabajando === 'enviar' ? 'Enviando…' : fila.reev?.estado === 'enviada' ? 'Reenviar' : 'Enviar por correo'}
          </Boton>
        )}
      </>}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Vista previa de la carta F-014 */}
        <article className="rounded-xl border border-slate-300 bg-white p-6 text-[13px] leading-relaxed text-slate-700 shadow-inner">
          <header className="mb-4 grid grid-cols-[130px_1fr_150px] items-center border border-slate-400 text-xs">
            <img src={`${import.meta.env.BASE_URL}images/logo_cacsb2.png`} alt="CAC" className="h-12 justify-self-center" />
            <div className="border-x border-slate-400 px-2 py-4 text-center text-sm font-bold text-brand">RESULTADO REEVALUACIÓN DEL PROVEEDOR</div>
            <div className="divide-y divide-slate-400 text-[11px]"><div className="px-2 py-1">CÓDIGO: RED-GCS-F-014</div><div className="px-2 py-1">VERSIÓN: 01</div><div className="px-2 py-1">VIGENCIA: 10 enero 2024</div></div>
          </header>
          <div className="mb-1 bg-brand py-1 text-center text-xs font-bold text-white">REGISTRO REEVALUACIÓN DEL PROVEEDOR</div>
          <table className="mb-4 w-full border border-slate-300 text-xs">
            <tbody>
              {[['NIT', datos.nit], ['RAZÓN SOCIAL', datos.razonSocial], ['CATEGORÍA DE SUMINISTRO', datos.categoriaSuministro || '—']].map(([k, v]) => (
                <tr key={k} className="border-b border-slate-300"><th className="w-48 bg-brand-50 px-2 py-1 text-left">{k}</th><td className="px-2 py-1">{v}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="mb-4 whitespace-pre-line text-justify">{TEXTO_SALUDO(datos)}</p>
          <table className="mx-auto mb-4 w-80 border border-slate-400 text-xs">
            <thead><tr><th colSpan={2} className="bg-brand py-1 text-center font-bold text-white">Categoría del proveedor</th></tr></thead>
            <tbody>
              {RANGOS_CATEGORIA.map((r) => (
                <tr key={r.categoria} className="border-t border-slate-400">
                  <td className={`px-2 py-1 text-center font-bold ${r.categoria === cat ? 'underline' : ''}`}>{r.categoria}</td>
                  <td className="w-28 border-l border-slate-400 px-2 py-1 text-center tabular-nums" style={{ background: r.fondo, color: r.texto, fontWeight: r.categoria === cat ? 700 : 400 }}>{r.rango}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mb-1 bg-brand py-1 text-center text-xs font-bold text-white">REEVALUACIÓN</div>
          <table className="mb-3 w-full border border-slate-300 text-xs">
            <thead className="bg-brand-50"><tr><th className="px-2 py-1">N°</th><th className="px-2 py-1 text-left">Criterios</th><th className="px-2 py-1">Promedio (1-3)</th><th className="px-2 py-1">Peso</th><th className="px-2 py-1">Resultado</th></tr></thead>
            <tbody>
              {CRITERIOS.map((c, i) => (
                <tr key={c.clave} className="border-t border-slate-200"><td className="px-2 py-1 text-center">{i + 1}</td><td className="px-2 py-1">{c.titulo}</td>
                  <td className="px-2 py-1 text-center tabular-nums">{puntajeTxt(datos.criterios[i])}</td><td className="px-2 py-1 text-center">{c.peso * 100} %</td>
                  <td className="px-2 py-1 text-center font-semibold tabular-nums">{puntajeTxt(ponderado(datos.criterios[i], c.peso))}</td></tr>
              ))}
              <tr className="border-t-2 border-slate-300 bg-brand-50 font-bold"><td colSpan={3} className="px-2 py-1.5">CALIFICACIÓN PROVEEDOR</td>
                <td className="px-2 py-1.5 text-center">100 %</td><td className="px-2 py-1.5 text-center text-base text-brand">{puntajeTxt(cons.puntaje)}</td></tr>
            </tbody>
          </table>
          <p className="mb-2 text-justify">{textoResultado(datos)}</p>
          <p className="mb-4">En caso de dudas o comentarios por favor contactarse a los siguientes correos electrónicos: {datos.correosContacto}</p>
          <table className="mb-4 w-full border border-slate-300 text-xs">
            <thead className="bg-brand-50"><tr><th className="px-2 py-1 text-left">CATEGORÍA DEL PROVEEDOR</th><th className="w-10" /><th className="px-2 py-1 text-left">ACCIÓN</th></tr></thead>
            <tbody>
              {(['Cumple', 'Debe mejorar', 'No cumple'] as Categoria[]).map((c) => (
                <tr key={c} className="border-t border-slate-200"><td className="px-2 py-1">{c}</td><td className="text-center font-bold text-brand">{c === cat ? 'X' : ''}</td><td className="px-2 py-1">{c === cat ? ACCION_CATEGORIA[c] : ''}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mb-1 bg-brand py-1 text-center text-xs font-bold text-white">PLAN DE MEJORA</div>
          <div className="min-h-[60px] whitespace-pre-line border border-slate-300 p-2 text-xs">{plan || (cat === 'Cumple' ? 'No aplica.' : '')}</div>
          <div className="mt-10 grid grid-cols-2 gap-8 text-xs">
            {[[datos.firma1Nombre, datos.firma1Cargo], [datos.firma2Nombre, datos.firma2Cargo]].map(([n, c]) => (
              <div key={n} className="border-t border-slate-500 pt-1"><div className="font-bold">{n}</div><div>{c}</div></div>
            ))}
          </div>
        </article>

        <aside className="space-y-3">
          <div className="rounded-2xl bg-gradient-to-br from-brand to-brand-light p-5 text-center text-white shadow-neu">
            <div className="text-xs uppercase tracking-wide text-white/70">Calificación semestral</div>
            <div className="mt-1 text-5xl font-bold tabular-nums">{puntajeTxt(cons.puntaje)}</div>
            <div className="text-xs text-white/70">{cons.n_evaluaciones} OC calificadas</div>
            <Badge className={`mt-3 ${COLOR_CATEGORIA[cat].badge}`}>{cat}</Badge>
            <div className="mt-2 text-xs text-white/85">{ACCION_CATEGORIA[cat]}</div>
          </div>
          <Campo etiqueta="Categoría de suministro">
            <input className={CLASE_CAMPO} value={catSuministro} onChange={(e) => setCatSuministro(e.target.value)} disabled={!puedeEditar} />
          </Campo>
          <Campo etiqueta="Plan de mejora" ayuda={cat === 'Cumple' ? 'Opcional cuando el proveedor cumple.' : 'Requerido para "Debe mejorar" y "No cumple".'}>
            <textarea rows={6} className={`${CLASE_CAMPO} resize-y`} value={plan} onChange={(e) => setPlan(e.target.value)} disabled={!puedeEditar}
              placeholder="Acciones acordadas con el proveedor, responsables y fechas…" />
          </Campo>
          <div className="rounded-xl border border-slate-200 p-3 text-xs text-slate-600">
            <div className="mb-1 font-semibold text-slate-700">Destinatario</div>
            {proveedor?.correo ? <>{proveedor.correo}{proveedor.correo_copia && <div className="text-slate-400">cc {proveedor.correo_copia}</div>}</>
              : <span className="text-rose-600">El proveedor no tiene correo. Regístrelo en Proveedores para habilitar el envío.</span>}
          </div>
          {envios.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-3 text-xs">
              <div className="mb-1 flex items-center gap-1 font-semibold text-slate-700"><History size={13} /> Historial de envíos</div>
              {envios.map((e) => (
                <div key={e.id} className="border-t border-slate-100 py-1">
                  <span className={e.estado === 'enviado' ? 'text-teal-700' : 'text-rose-600'}>{e.estado === 'enviado' ? '✓' : '✗'}</span> {new Date(e.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })} · {e.destinatarios}
                  {e.detalle && e.estado !== 'enviado' && <div className="text-rose-500">{e.detalle}</div>}
                </div>
              ))}
            </div>
          )}
          {!puedeEditar && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Solo el coordinador de compras o el administrador pueden guardar y enviar cartas.</p>}
        </aside>
      </div>
      <ProgresoEnvio abierto={progreso} estados={pasos} falla={falla} destino={destino} pasoFallido={pasoFallido}
        onReintentar={ejecutarEnvio}
        onCerrar={() => { const exito = !falla && pasos.registro === 'ok'; setProgreso(false); if (exito) onClose() }} />
    </Modal>
  )
}

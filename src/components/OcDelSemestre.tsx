import { useEffect, useState } from 'react'
import { FileBadge2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { COLOR_CATEGORIA, CRITERIOS, categoriaDe } from '../lib/constantes'
import { fechaCorta, moneda, puntajeTxt } from '../lib/formato'
import type { Evaluacion } from '../lib/tipos'
import type { FilaReev } from './CartaReevaluacion'
import { Badge, Boton, Modal, Spinner } from './ui'

/** OC calificadas de un proveedor en el semestre: se revisan antes de pasar a la carta */
export default function OcDelSemestre({ fila, anio, semestre, onClose, onVerCarta }: {
  fila: FilaReev | null; anio: number; semestre: 1 | 2; onClose: () => void; onVerCarta: (f: FilaReev) => void
}) {
  const [evals, setEvals] = useState<(Evaluacion & { solicitud: { proceso: string; numero_solicitud: string | null } | null })[] | null>(null)

  useEffect(() => {
    if (!fila) return
    setEvals(null)
    const desde = `${anio}-${semestre === 1 ? '01-01' : '07-01'}`
    const hasta = `${anio}-${semestre === 1 ? '06-30' : '12-31'}`
    supabase.from('evaluaciones').select('*, solicitud:solicitudes(proceso, numero_solicitud)')
      .eq('proveedor_id', fila.cons.proveedor_id).gte('fecha_recibido', desde).lte('fecha_recibido', hasta)
      .not('puntaje', 'is', null).order('fecha_recibido')
      .then(({ data }) => setEvals((data ?? []) as never))
  }, [fila, anio, semestre])

  if (!fila) return null
  const cat = fila.cons.categoria
  return (
    <Modal open onClose={onClose} ancho="max-w-6xl"
      titulo={`OC calificadas · ${fila.proveedor?.razon_social ?? ''} · ${anio}-S${semestre}`}
      pie={<>
        <Boton variante="secundario" onClick={onClose}>Cerrar</Boton>
        <Boton onClick={() => onVerCarta(fila)}><FileBadge2 size={15} /> Ver carta de reevaluación</Boton>
      </>}>
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['OC calificadas', String(fila.cons.n_evaluaciones)], ['Valor total', moneda(fila.cons.valor_total)], ['Calificación semestral', puntajeTxt(fila.cons.puntaje)]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-brand-50 px-3 py-2"><div className="text-[11px] uppercase tracking-wide text-slate-500">{k}</div><div className="text-lg font-bold tabular-nums text-brand">{v}</div></div>
        ))}
        <div className="rounded-xl bg-brand-50 px-3 py-2"><div className="text-[11px] uppercase tracking-wide text-slate-500">Categoría</div><Badge className={`mt-1 ${COLOR_CATEGORIA[cat].badge}`}>{cat}</Badge></div>
      </div>
      <div className="max-h-[55vh] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-brand text-[11px] uppercase tracking-wide text-white">
            <tr className="[&>th]:px-2.5 [&>th]:py-2 [&>th]:text-left">
              <th>OC</th><th>Proceso</th><th>F. acordada</th><th>F. recibido</th><th className="!text-right">Valor</th>
              {CRITERIOS.map((c, i) => <th key={c.clave} title={c.titulo} className="!text-center">C{i + 1}</th>)}<th className="!text-center">Puntaje</th>
            </tr>
          </thead>
          <tbody>
            {!evals && <tr><td colSpan={12} className="py-8"><div className="flex justify-center"><Spinner /></div></td></tr>}
            {evals?.map((e, i) => {
              const c = categoriaDe(e.puntaje)
              return (
                <tr key={e.id} className={`border-t border-slate-100 ${i % 2 ? 'bg-[#F4F7FC]' : ''}`}>
                  <td className="px-2.5 py-1.5 font-mono text-xs">{e.numero_oc ?? '—'}</td>
                  <td className="max-w-[200px] truncate px-2.5 py-1.5 text-xs text-slate-600" title={e.solicitud?.proceso}>{e.solicitud?.proceso ?? (e.origen === 'excel' ? 'Histórico Excel' : '—')}</td>
                  <td className="px-2.5 py-1.5 text-xs">{fechaCorta(e.fecha_acuerdo)}</td>
                  <td className="px-2.5 py-1.5 text-xs">{fechaCorta(e.fecha_recibido)}</td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-right text-xs tabular-nums">{moneda(e.valor_factura)}</td>
                  {CRITERIOS.map((k) => {
                    const v = e[k.clave]
                    return <td key={k.clave} className={`px-2 py-1.5 text-center text-xs font-semibold ${v === 3 ? 'text-emerald-600' : v === 2 ? 'text-amber-600' : 'text-rose-600'}`}>{v ?? '—'}</td>
                  })}
                  <td className="px-2.5 py-1.5 text-center">{c && <span className={`rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums ${COLOR_CATEGORIA[c].badge}`}>{puntajeTxt(e.puntaje)}</span>}</td>
                </tr>
              )
            })}
            {evals && !evals.length && <tr><td colSpan={12} className="py-8 text-center text-slate-400">Sin calificaciones en el semestre</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">La calificación semestral es el promedio de los puntajes de estas OC. C1–C6: criterios de evaluación (pase el cursor por el encabezado).</p>
    </Modal>
  )
}

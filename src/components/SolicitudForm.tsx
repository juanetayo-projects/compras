import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, ClipboardList, Truck, PackageCheck, Plus, Star, Trash2, Ban, Lock, ChevronDown, FileText, AlertCircle, type LucideIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esAdmin, esCoordinador } from '../lib/authContext'
import { MESES, PRIORIDADES } from '../lib/constantes'
import { hoyBogota, sumarDiasISO } from '../lib/fechas'
import { diasEntre, fechaCorta, moneda, textoDias } from '../lib/formato'
import { SELECT_SOLICITUD, oportunidad, type Solicitud } from '../lib/tipos'
import type { Catalogos } from '../hooks/useCatalogos'
import { Boton, Badge, CLASE_CAMPO, Calculado, Campo, Modal, SelectBuscable } from './ui'
import ProveedorRapido from './ProveedorRapido'

type Form = {
  anio: string; mes_entrega: string; empresa: string; sede: string; proceso: string; categoria: string
  numero_solicitud: string; tipo_gestion: string; tiempo_esperado_dias: string
  fecha_solicitud: string; fecha_pactada_solicitante: string; numero_oc: string; valor_compra: string; proveedor_id: string; fecha_envio_oc: string
  fecha_entrega_acordada_proveedor: string; fecha_entrega_servicio: string; oportunidad_observaciones: string; resumen_contenido: string
  observaciones: string; factura: string; prioridad: string; anulada: boolean
}
type Seccion = 1 | 2 | 3 | 4

const vacio = (): Form => {
  const hoy = hoyBogota()
  return {
    anio: hoy.slice(0, 4), mes_entrega: String(Number(hoy.slice(5, 7))), empresa: 'CAC Santa Bárbara', sede: 'Torre', proceso: '', categoria: '',
    numero_solicitud: '', tipo_gestion: 'Programada', tiempo_esperado_dias: '20',
    fecha_solicitud: hoy, fecha_pactada_solicitante: sumarDiasISO(hoy, 20), numero_oc: '', valor_compra: '', proveedor_id: '', fecha_envio_oc: '',
    fecha_entrega_acordada_proveedor: '', fecha_entrega_servicio: '', oportunidad_observaciones: '', resumen_contenido: '',
    observaciones: '', factura: '', prioridad: '', anulada: false,
  }
}

const deSolicitud = (s: Solicitud): Form => ({
  anio: String(s.anio), mes_entrega: String(s.mes_entrega), empresa: s.empresa, sede: s.sede, proceso: s.proceso, categoria: s.categoria,
  numero_solicitud: s.numero_solicitud ?? '', tipo_gestion: s.tipo_gestion, tiempo_esperado_dias: String(s.tiempo_esperado_dias),
  fecha_solicitud: s.fecha_solicitud ?? '', fecha_pactada_solicitante: s.fecha_pactada_solicitante ?? '', numero_oc: s.numero_oc ?? '',
  valor_compra: s.valor_compra === null ? '' : String(s.valor_compra), proveedor_id: s.proveedor_id ? String(s.proveedor_id) : '',
  fecha_envio_oc: s.fecha_envio_oc ?? '', fecha_entrega_acordada_proveedor: s.fecha_entrega_acordada_proveedor ?? '',
  fecha_entrega_servicio: s.fecha_entrega_servicio ?? '', oportunidad_observaciones: s.oportunidad_observaciones ?? '',
  resumen_contenido: s.resumen_contenido ?? '', observaciones: s.observaciones ?? '', factura: s.factura ?? '', prioridad: s.prioridad ?? '', anulada: s.anulada,
})

const nul = (v: string) => (v.trim() === '' ? null : v.trim())

export default function SolicitudForm({ solicitud, catalogos, onClose, onGuardado, onCalificar }: {
  solicitud: Solicitud | 'nueva' | null
  catalogos: Catalogos
  onClose: () => void
  onGuardado: (s: Solicitud) => void
  onCalificar?: (s: Solicitud) => void
}) {
  const { perfil } = useAuth()
  const { notify, confirm } = useAlert()
  const [f, setF] = useState<Form>(vacio)
  const [abierta, setAbierta] = useState<Seccion>(1)
  const [guardando, setGuardando] = useState(false)
  const [nuevoProv, setNuevoProv] = useState(false)
  const [duplicado, setDuplicado] = useState<string | null>(null)
  const existente = solicitud && solicitud !== 'nueva' ? solicitud : null

  useEffect(() => {
    if (!solicitud) return
    setDuplicado(null)
    if (solicitud === 'nueva') { setF(vacio()); setAbierta(1); return }
    setF(deSolicitud(solicitud))
    // Se abre la etapa que sigue pendiente
    setAbierta(solicitud.etapa === 3 ? 3 : ((solicitud.etapa + 1) as Seccion))
  }, [solicitud])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }))

  // El N° de solicitud no se puede repetir (también lo valida la base de datos)
  const numero = f.numero_solicitud.trim()
  useEffect(() => {
    if (!solicitud || !numero || numero === (existente?.numero_solicitud ?? '')) { setDuplicado(null); return }
    const t = setTimeout(async () => {
      let q = supabase.from('solicitudes').select('id, numero_oc').eq('numero_solicitud', numero).limit(1)
      if (existente) q = q.neq('id', existente.id)
      const { data } = await q
      setDuplicado(data?.length ? `Ya existe una solicitud con el N° ${numero}${data[0].numero_oc ? ` (OC ${data[0].numero_oc})` : ''}.` : null)
    }, 350)
    return () => clearTimeout(t)
  }, [numero, solicitud, existente])

  // Completitud por etapa (misma regla que la columna `etapa` en la BD)
  const etapa1 = !!(f.anio && f.mes_entrega && f.empresa && f.sede && f.proceso && f.categoria && f.tipo_gestion)
  const etapa2 = etapa1 && !!(f.numero_oc.trim() && f.proveedor_id && f.fecha_envio_oc)
  const etapa3 = etapa2 && !!f.fecha_entrega_servicio

  const q = diasEntre(f.fecha_solicitud, f.fecha_envio_oc)
  const t = diasEntre(f.fecha_pactada_solicitante, f.fecha_entrega_servicio)
  const retrasoProv = diasEntre(f.fecha_entrega_acordada_proveedor, f.fecha_entrega_servicio)
  const op = oportunidad(t)
  const proveedor = catalogos.proveedores.find((p) => String(p.id) === f.proveedor_id)

  const opcionesProv = useMemo(() => catalogos.proveedores.filter((p) => p.activo || String(p.id) === f.proveedor_id)
    .map((p) => ({ value: String(p.id), label: p.razon_social, detalle: `NIT ${p.nit}` })), [catalogos.proveedores, f.proveedor_id])

  function cambiarTipo(tipo: string) {
    const dias = catalogos.tiposGestion.find((x) => x.nombre === tipo)?.dias_esperados ?? 0
    setF((p) => ({
      ...p, tipo_gestion: tipo, tiempo_esperado_dias: String(dias),
      fecha_pactada_solicitante: p.fecha_solicitud ? sumarDiasISO(p.fecha_solicitud, dias) : p.fecha_pactada_solicitante,
    }))
  }
  function cambiarFechaSolicitud(v: string) {
    setF((p) => ({ ...p, fecha_solicitud: v, fecha_pactada_solicitante: v ? sumarDiasISO(v, Number(p.tiempo_esperado_dias) || 0) : p.fecha_pactada_solicitante }))
  }
  function cambiarEnvioOc(v: string) {
    setF((p) => ({
      ...p, fecha_envio_oc: v,
      fecha_entrega_acordada_proveedor: p.fecha_entrega_acordada_proveedor || (v ? sumarDiasISO(v, Number(p.tiempo_esperado_dias) || 0) : ''),
    }))
  }

  async function guardar() {
    if (!etapa1) { setAbierta(1); return notify('Complete los datos obligatorios de la Etapa 1 (proceso, categoría, tipo de gestión…).', 'warning') }
    if (duplicado) { setAbierta(1); return notify(duplicado, 'warning') }
    if ((f.numero_oc || f.proveedor_id || f.fecha_envio_oc) && !etapa2) {
      setAbierta(2)
      return notify('Para registrar la Etapa 2 indique N° de orden de compra, proveedor y fecha de envío de la OC.', 'warning')
    }
    if (f.fecha_entrega_servicio && !etapa2) return notify('No se puede registrar la entrega (Etapa 3) sin completar la Etapa 2.', 'warning')
    if (f.fecha_envio_oc && f.fecha_solicitud && f.fecha_envio_oc < f.fecha_solicitud) {
      setAbierta(2)
      return notify('La fecha de envío de la OC no puede ser anterior a la fecha de solicitud.', 'warning')
    }
    const payload = {
      anio: Number(f.anio), mes_entrega: Number(f.mes_entrega), empresa: f.empresa, sede: f.sede, proceso: f.proceso, categoria: f.categoria,
      numero_solicitud: nul(f.numero_solicitud), tipo_gestion: f.tipo_gestion, tiempo_esperado_dias: Number(f.tiempo_esperado_dias) || 0,
      fecha_solicitud: nul(f.fecha_solicitud), fecha_pactada_solicitante: nul(f.fecha_pactada_solicitante), numero_oc: nul(f.numero_oc),
      valor_compra: f.valor_compra.trim() === '' ? null : Number(f.valor_compra), proveedor_id: f.proveedor_id ? Number(f.proveedor_id) : null,
      fecha_envio_oc: nul(f.fecha_envio_oc), fecha_entrega_acordada_proveedor: nul(f.fecha_entrega_acordada_proveedor),
      fecha_entrega_servicio: nul(f.fecha_entrega_servicio), oportunidad_observaciones: nul(f.oportunidad_observaciones),
      resumen_contenido: nul(f.resumen_contenido), observaciones: nul(f.observaciones), factura: nul(f.factura),
      prioridad: nul(f.prioridad), anulada: f.anulada, actualizado_por: perfil?.id,
    }
    setGuardando(true)
    const res = existente
      ? await supabase.from('solicitudes').update(payload).eq('id', existente.id).select(SELECT_SOLICITUD).single()
      : await supabase.from('solicitudes').insert({ ...payload, creado_por: perfil?.id }).select(SELECT_SOLICITUD).single()
    setGuardando(false)
    if (res.error || !res.data) {
      if (res.error?.code === '23505') { setAbierta(1); return notify(res.error.message, 'warning') }
      return notify(`No se pudo guardar: ${res.error?.message ?? 'sin respuesta'}`, 'error')
    }
    const s = res.data as Solicitud
    notify(existente ? `Solicitud actualizada (Etapa ${s.etapa}).` : 'Solicitud registrada.', 'success')
    onGuardado(s)
  }

  async function eliminar() {
    if (!existente) return
    const ok = await confirm('¿Eliminar esta solicitud? Esta acción no se puede deshacer. (Para conservar el histórico puede marcarla como anulada.)', {
      titulo: 'Eliminar solicitud', variante: 'peligro', textoConfirmar: 'Eliminar',
    })
    if (!ok) return
    const { error } = await supabase.from('solicitudes').delete().eq('id', existente.id)
    if (error) return notify(`No se pudo eliminar: ${error.message}`, 'error')
    notify('Solicitud eliminada.', 'success')
    onClose()
    onGuardado({ ...existente, id: -existente.id })
  }

  const titulo = existente
    ? `Solicitud ${existente.numero_solicitud ?? `#${existente.id}`}${existente.numero_oc ? ` · OC ${existente.numero_oc}` : ''}`
    : 'Nueva solicitud de compra'

  const resumen1 = [f.proceso, f.categoria, `${f.tipo_gestion} ${f.tiempo_esperado_dias} d`, f.numero_solicitud && `Sol. ${f.numero_solicitud}`].filter(Boolean).join(' · ')
  const resumen2 = [f.numero_oc && `OC ${f.numero_oc}`, proveedor?.razon_social, f.valor_compra && moneda(Number(f.valor_compra)), f.fecha_envio_oc && `enviada ${fechaCorta(f.fecha_envio_oc)}`].filter(Boolean).join(' · ')
  const resumen3 = f.fecha_entrega_servicio ? `Entregada ${fechaCorta(f.fecha_entrega_servicio)}${op ? ` · ${op.texto}` : ''}` : f.fecha_entrega_acordada_proveedor ? `Acordada con el proveedor: ${fechaCorta(f.fecha_entrega_acordada_proveedor)}` : ''
  const resumen4 = [f.factura && `Factura ${f.factura}`, f.prioridad && `Prioridad ${f.prioridad}`, f.anulada && 'ANULADA', f.observaciones && 'con observaciones'].filter(Boolean).join(' · ')

  return (
    <Modal open={!!solicitud} onClose={onClose} titulo={titulo} ancho="max-w-5xl" cerrableFuera={false}
      pie={<>
        {existente && esAdmin(perfil) && <Boton variante="fantasma" className="mr-auto text-rose-600 hover:bg-rose-50" onClick={eliminar}><Trash2 size={15} /> Eliminar</Boton>}
        {existente && existente.etapa === 3 && !existente.evaluacion && esCoordinador(perfil) && onCalificar && (
          <Boton variante="acento" onClick={() => onCalificar(existente)}><Star size={15} /> Calificar proveedor</Boton>
        )}
        <Boton variante="secundario" onClick={onClose}>Cancelar</Boton>
        <Boton onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Boton>
      </>}>
      {f.anulada && <div className="mb-2 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-3 py-1.5 text-sm text-slate-600"><Ban size={15} /> Solicitud <b>anulada</b>: no cuenta en los indicadores.</div>}

      <div className="space-y-2">
        <Acordeon n={1} titulo="Solicitud" detalle="Registro de la solicitud de compra (A:I)" icono={ClipboardList} color="sky"
          completa={etapa1} abierta={abierta === 1} onAbrir={() => setAbierta(1)} resumen={resumen1}>
          <Campo etiqueta="Año" requerido><input type="number" className={CLASE_CAMPO} value={f.anio} onChange={(e) => set('anio', e.target.value)} /></Campo>
          <Campo etiqueta="Mes de entrega" requerido>
            <select className={CLASE_CAMPO} value={f.mes_entrega} onChange={(e) => set('mes_entrega', e.target.value)}>
              {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Empresa" requerido><Lista valor={f.empresa} opciones={catalogos.empresa} onChange={(v) => set('empresa', v)} /></Campo>
          <Campo etiqueta="Sede" requerido><Lista valor={f.sede} opciones={catalogos.sede} onChange={(v) => set('sede', v)} /></Campo>
          <Campo etiqueta="Proceso solicitante" requerido ancho><Lista valor={f.proceso} opciones={catalogos.proceso} onChange={(v) => set('proceso', v)} /></Campo>
          <Campo etiqueta="Categoría" requerido ancho><Lista valor={f.categoria} opciones={catalogos.categoria} onChange={(v) => set('categoria', v)} /></Campo>
          <div>
            <Campo etiqueta="N° solicitud de compra">
              <input className={`${CLASE_CAMPO} ${duplicado ? 'border-rose-400 bg-rose-50 focus:border-rose-500 focus:ring-rose-200' : ''}`} value={f.numero_solicitud} onChange={(e) => set('numero_solicitud', e.target.value)} />
            </Campo>
            {duplicado && <p className="mt-1 flex items-start gap-1 text-[11px] text-rose-600"><AlertCircle size={12} className="mt-0.5 shrink-0" />{duplicado}</p>}
          </div>
          <Campo etiqueta="Tiempo de gestión" requerido>
            <select className={CLASE_CAMPO} value={f.tipo_gestion} onChange={(e) => cambiarTipo(e.target.value)}>
              {catalogos.tiposGestion.map((tg) => <option key={tg.id} value={tg.nombre}>{tg.nombre}</option>)}
              {!catalogos.tiposGestion.some((tg) => tg.nombre === f.tipo_gestion) && <option value={f.tipo_gestion}>{f.tipo_gestion}</option>}
            </select>
          </Campo>
          <Campo etiqueta="Tiempo esperado (días)">
            <input type="number" min={0} className={CLASE_CAMPO} value={f.tiempo_esperado_dias} onChange={(e) => set('tiempo_esperado_dias', e.target.value)} />
          </Campo>
          <Campo etiqueta="Prioridad">
            <select className={CLASE_CAMPO} value={f.prioridad} onChange={(e) => set('prioridad', e.target.value)}>
              <option value="">—</option>{PRIORIDADES.map((p) => <option key={p}>{p}</option>)}
            </select>
          </Campo>
        </Acordeon>

        <Acordeon n={2} titulo="Gestión con el proveedor" detalle="Orden de compra y fechas (J:P)" icono={Truck} color="violet"
          completa={etapa2} abierta={abierta === 2} onAbrir={() => setAbierta(2)} resumen={resumen2}
          bloqueada={!etapa1 ? 'Complete la Etapa 1' : undefined}>
          <Campo etiqueta="Fecha de solicitud de la compra"><input type="date" className={CLASE_CAMPO} value={f.fecha_solicitud} onChange={(e) => cambiarFechaSolicitud(e.target.value)} /></Campo>
          <Campo etiqueta="Fecha pactada con el solicitante"><input type="date" className={CLASE_CAMPO} value={f.fecha_pactada_solicitante} onChange={(e) => set('fecha_pactada_solicitante', e.target.value)} /></Campo>
          <Campo etiqueta="N° orden de compra" requerido><input className={CLASE_CAMPO} value={f.numero_oc} onChange={(e) => set('numero_oc', e.target.value)} /></Campo>
          <Campo etiqueta="Valor de la compra ($)"><input type="number" min={0} step="any" className={CLASE_CAMPO} value={f.valor_compra} onChange={(e) => set('valor_compra', e.target.value)} /></Campo>
          <div className="sm:col-span-2">
            <span className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Proveedor (NIT · razón social) <span className="text-rose-500">*</span></span>
              <button type="button" onClick={() => setNuevoProv(true)} className="flex items-center gap-1 text-brand-light hover:underline"><Plus size={12} /> Nuevo proveedor</button>
            </span>
            <SelectBuscable value={f.proveedor_id} onChange={(v) => set('proveedor_id', v)} options={opcionesProv} placeholder="Buscar por razón social o NIT…" />
          </div>
          <Campo etiqueta="Fecha de envío de la OC" requerido><input type="date" className={CLASE_CAMPO} value={f.fecha_envio_oc} onChange={(e) => cambiarEnvioOc(e.target.value)} /></Campo>
          <Calculado etiqueta="Tiempo de trámite (Q)" valor={textoDias(q)} tono={q === null ? 'slate' : q <= 2 ? 'green' : q <= 5 ? 'amber' : 'red'} />
        </Acordeon>

        <Acordeon n={3} titulo="Entrega real" detalle="Recepción en el servicio (Q:V)" icono={PackageCheck} color="emerald"
          completa={etapa3} abierta={abierta === 3} onAbrir={() => setAbierta(3)} resumen={resumen3}
          bloqueada={!etapa2 ? 'Complete la Etapa 2' : undefined}>
          <Campo etiqueta="Fecha acordada con el proveedor"><input type="date" className={CLASE_CAMPO} value={f.fecha_entrega_acordada_proveedor} onChange={(e) => set('fecha_entrega_acordada_proveedor', e.target.value)} /></Campo>
          <Campo etiqueta="Fecha de entrega al servicio"><input type="date" className={CLASE_CAMPO} value={f.fecha_entrega_servicio} onChange={(e) => set('fecha_entrega_servicio', e.target.value)} /></Campo>
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">Tiempo de entrega al solicitante (T)</span>
            <div className="flex h-[38px] items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-sm font-semibold tabular-nums">
              {t === null ? '—' : textoDias(t)} {op && <Badge className={op.clase}>{op.texto}</Badge>}
            </div>
          </div>
          <Calculado etiqueta="Cumplimiento del proveedor" valor={retrasoProv === null ? '—' : retrasoProv <= 0 ? 'En la fecha acordada' : `${textoDias(retrasoProv)} de retraso`}
            tono={retrasoProv === null ? 'slate' : retrasoProv <= 0 ? 'green' : retrasoProv <= 2 ? 'amber' : 'red'} />
          <Campo etiqueta="Oportunidad / observaciones" ancho><input className={CLASE_CAMPO} value={f.oportunidad_observaciones} onChange={(e) => set('oportunidad_observaciones', e.target.value)} /></Campo>
          <Campo etiqueta="Resumen contenido de la solicitud" ancho><input className={CLASE_CAMPO} value={f.resumen_contenido} onChange={(e) => set('resumen_contenido', e.target.value)} /></Campo>
        </Acordeon>

        <Acordeon n={4} titulo="Seguimiento administrativo" detalle="Factura, anulación y observaciones" icono={FileText} color="slate"
          completa={false} abierta={abierta === 4} onAbrir={() => setAbierta(4)} resumen={resumen4} sinEstado>
          <Campo etiqueta="N° factura"><input className={CLASE_CAMPO} value={f.factura} onChange={(e) => set('factura', e.target.value)} /></Campo>
          <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
            <input type="checkbox" checked={f.anulada} onChange={(e) => set('anulada', e.target.checked)} /> Solicitud / OC anulada
          </label>
          <Campo etiqueta="Observaciones" ancho><input className={CLASE_CAMPO} value={f.observaciones} onChange={(e) => set('observaciones', e.target.value)} /></Campo>
        </Acordeon>
      </div>

      {existente?.origen === 'excel' && <p className="mt-2 text-[11px] text-slate-400">Registro migrado del formato Excel RED-GCS-F-006.</p>}

      <ProveedorRapido open={nuevoProv} onClose={() => setNuevoProv(false)} onCreado={async (p) => {
        await catalogos.recargar()
        set('proveedor_id', String(p.id))
        setNuevoProv(false)
      }} />
    </Modal>
  )
}

function Lista({ valor, opciones, onChange }: { valor: string; opciones: string[]; onChange: (v: string) => void }) {
  return (
    <select className={CLASE_CAMPO} value={valor} onChange={(e) => onChange(e.target.value)}>
      <option value="">— Seleccione —</option>
      {opciones.map((o) => <option key={o}>{o}</option>)}
      {valor && !opciones.includes(valor) && <option value={valor}>{valor}</option>}
    </select>
  )
}

const COLORES = {
  sky: { caja: 'border-sky-200 bg-sky-50/70', titulo: 'text-sky-800', icono: 'bg-sky-500' },
  violet: { caja: 'border-violet-200 bg-violet-50/70', titulo: 'text-violet-800', icono: 'bg-violet-500' },
  emerald: { caja: 'border-emerald-200 bg-emerald-50/70', titulo: 'text-emerald-800', icono: 'bg-emerald-500' },
  slate: { caja: 'border-slate-200 bg-slate-50/70', titulo: 'text-slate-700', icono: 'bg-slate-500' },
}

/** Una etapa del formulario: solo una abierta a la vez; cerrada muestra el resumen de lo registrado */
function Acordeon({ n, titulo, detalle, icono: Icono, color, completa, abierta, onAbrir, resumen, bloqueada, sinEstado, children }: {
  n: number; titulo: string; detalle: string; icono: LucideIcon; color: keyof typeof COLORES; completa: boolean; abierta: boolean
  onAbrir: () => void; resumen?: string; bloqueada?: string; sinEstado?: boolean; children: ReactNode
}) {
  const c = COLORES[color]
  return (
    <section className={`overflow-hidden rounded-2xl border transition ${c.caja} ${abierta ? 'shadow-neu-sm' : ''}`}>
      <button type="button" onClick={onAbrir} aria-expanded={abierta} className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-white/50">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-white ${completa ? 'bg-emerald-500' : c.icono}`}>{completa ? <Check size={16} /> : <Icono size={15} />}</span>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm font-bold ${c.titulo}`}>{n <= 3 ? `Etapa ${n} · ` : ''}{titulo} <span className="font-normal text-slate-500">— {detalle}</span></span>
          {!abierta && <span className="block truncate text-xs text-slate-600">{resumen || (bloqueada ? '' : 'Sin datos registrados')}</span>}
        </span>
        {!sinEstado && (bloqueada
          ? <span className="flex shrink-0 items-center gap-1 text-xs text-slate-500"><Lock size={12} /> {bloqueada}</span>
          : <Badge className={completa ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-white text-slate-500 border-slate-200'}>{completa ? 'Completa' : 'Pendiente'}</Badge>)}
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition ${abierta ? 'rotate-180' : ''}`} />
      </button>
      {abierta && (
        <fieldset disabled={!!bloqueada} className={`grid grid-cols-1 gap-3 border-t border-white/80 px-4 pb-4 pt-3 sm:grid-cols-2 lg:grid-cols-4 ${bloqueada ? 'opacity-60' : ''}`}>
          {children}
        </fieldset>
      )}
    </section>
  )
}

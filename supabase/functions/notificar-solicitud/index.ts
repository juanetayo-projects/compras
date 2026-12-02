import { createClient } from 'jsr:@supabase/supabase-js@2'

// Avisos por correo de las solicitudes de compra (Fase 2).
// La app la llama después de cada cambio de estado con { requerimientoId }.
// La función NO confía en el cliente: lee los eventos aún no notificados de la
// solicitud (creados hace menos de 30 min), decide los destinatarios según el
// estado y marca cada evento como notificado (un correo por evento, sin reenvíos).
// Secret: RESEND_API_KEY.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

const APP = 'https://juanetayo-projects.github.io/compras/#'
const LOGO = 'https://juanetayo-projects.github.io/compras/images/logo_cacsb_blanc.png'
const REMITENTE = 'Compras CAC Santa Bárbara <notificaciones@cacsantabarbara.co>'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const pesos = (v: number) => '$ ' + Math.round(v).toLocaleString('es-CO')
const fecha = (v?: string | null) => (v ? v.slice(0, 10).split('-').reverse().join('/') : '—')

type Plantilla = { asunto: string; titulo: string; color: string; mensaje: string; boton: string; ruta: string; para: 'aprobadores' | 'solicitante' | 'compras' | 'solicitante+compras' }

const PLANTILLAS: Record<string, (c: { comentario: string }) => Plantilla> = {
  pendiente_aprobacion: () => ({ asunto: 'Solicitud de compra pendiente de su aprobación', titulo: 'Nueva solicitud para aprobar', color: '#0284C7',
    mensaje: 'Se registró una solicitud de compra de un proceso que usted aprueba. Revísela y apruébela, devuélvala para ajustes o recházela.', boton: 'Revisar y aprobar', ruta: '/aprobaciones', para: 'aprobadores' }),
  aprobada: () => ({ asunto: 'Solicitud de compra aprobada', titulo: 'Solicitud aprobada', color: '#059669',
    mensaje: 'La solicitud fue aprobada y pasó al equipo de compras para cotizar y emitir la orden de compra.', boton: 'Ver la solicitud', ruta: '/mis-solicitudes', para: 'solicitante+compras' }),
  devuelta: (c) => ({ asunto: 'Solicitud de compra devuelta para ajustes', titulo: 'Su solicitud requiere ajustes', color: '#D97706',
    mensaje: `El aprobador devolvió la solicitud con la siguiente observación: «${esc(c.comentario)}». Corríjala y envíela de nuevo desde «Mis solicitudes».`, boton: 'Corregir la solicitud', ruta: '/mis-solicitudes', para: 'solicitante' }),
  rechazada: (c) => ({ asunto: 'Solicitud de compra rechazada', titulo: 'Solicitud rechazada', color: '#E11D48',
    mensaje: `La solicitud no fue aprobada. Motivo: «${esc(c.comentario)}».`, boton: 'Ver la solicitud', ruta: '/mis-solicitudes', para: 'solicitante' }),
  oc_emitida: (c) => ({ asunto: 'Orden de compra emitida para su solicitud', titulo: 'Orden de compra enviada al proveedor', color: '#7C3AED',
    mensaje: `${esc(c.comentario)}. Le avisaremos cuando el pedido llegue.`, boton: 'Seguir la solicitud', ruta: '/mis-solicitudes', para: 'solicitante' }),
  recibida_parcial: (c) => ({ asunto: 'Su compra llegó parcialmente', titulo: 'Recepción parcial', color: '#0D9488',
    mensaje: `Llegó una parte del pedido (${esc(c.comentario)}). El resto está pendiente con el proveedor.`, boton: 'Ver el detalle', ruta: '/mis-solicitudes', para: 'solicitante' }),
  recibida: () => ({ asunto: 'Su compra llegó: confirme la recepción', titulo: 'Su pedido está disponible', color: '#059669',
    mensaje: 'El pedido fue recibido completo en la bodega. Por favor confirme en la app si lo recibió a satisfacción o registre la no conformidad.', boton: 'Confirmar recepción', ruta: '/mis-solicitudes', para: 'solicitante' }),
  cerrada: (c) => ({ asunto: c.comentario.startsWith('Recibido NO conforme') ? 'No conformidad en una compra' : 'Compra recibida a satisfacción',
    titulo: c.comentario.startsWith('Recibido NO conforme') ? 'El solicitante reportó una no conformidad' : 'Compra cerrada a satisfacción',
    color: c.comentario.startsWith('Recibido NO conforme') ? '#E11D48' : '#059669', mensaje: esc(c.comentario), boton: 'Ver la solicitud', ruta: '/gestion-solicitudes', para: 'compras' }),
  // Acuse de recibo al solicitante (se envía junto con el aviso al aprobador)
  acuse: (c) => ({ asunto: c.comentario === 'Solicitud creada' ? 'Recibimos su solicitud de compra' : 'Su solicitud corregida fue reenviada',
    titulo: c.comentario === 'Solicitud creada' ? 'Solicitud registrada' : 'Solicitud reenviada a aprobación', color: '#0D2D6B',
    mensaje: 'Su solicitud quedó registrada y fue enviada al aprobador de su proceso. Le avisaremos por correo cada vez que cambie de estado.', boton: 'Seguir mi solicitud', ruta: '/mis-solicitudes', para: 'solicitante' }),
  anulada: (c) => ({ asunto: 'Solicitud de compra anulada', titulo: 'Solicitud anulada', color: '#64748B',
    mensaje: `La solicitud fue anulada. Motivo: «${esc(c.comentario)}».`, boton: 'Ver la solicitud', ruta: '/mis-solicitudes', para: 'solicitante' }),
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const { data: { user } } = await caller.auth.getUser()
  if (!user) return json(401, { error: 'No autenticado' })

  const { requerimientoId } = await req.json().catch(() => ({}))
  // Solo quien puede ver la solicitud dispara sus avisos
  const { data: visible } = await caller.from('requerimientos').select('id').eq('id', requerimientoId).maybeSingle()
  if (!visible) return json(404, { error: 'Solicitud no encontrada' })

  const { data: r } = await admin.from('requerimientos')
    .select('*, solicitante:perfiles!requerimientos_solicitante_id_fkey(nombre, email), items:requerimiento_items(descripcion, especificacion, cantidad, unidad, valor_unitario_estimado, valor_unitario, orden), adjuntos:requerimiento_adjuntos(nombre)')
    .eq('id', requerimientoId).single()
  const hace30 = new Date(Date.now() - 30 * 60_000).toISOString()
  const { data: eventos } = await admin.from('requerimiento_eventos').select('id, estado, comentario, created_at, usuario:perfiles(nombre)')
    .eq('requerimiento_id', requerimientoId).is('notificado_at', null).gte('created_at', hace30).order('created_at')
  if (!r || !eventos?.length) return json(200, { ok: true, enviados: 0 })

  let apiKey = Deno.env.get('RESEND_API_KEY') ?? null
  if (!apiKey) { const { data } = await admin.rpc('get_secret', { secret_name: 'RESEND_API_KEY' }); apiKey = data ?? null }
  if (!apiKey) return json(400, { error: 'Falta configurar RESEND_API_KEY' })

  // Destinatarios posibles
  const correos = async (para: Plantilla['para']) => {
    const lista: string[] = []
    if (para.startsWith('solicitante')) lista.push(r.solicitante?.email)
    if (para === 'aprobadores') {
      const { data } = await admin.from('aprobadores_procesos').select('perfil:perfiles(email, activo, puede_aprobar)').eq('proceso', r.proceso)
      for (const a of data ?? []) if (a.perfil?.activo && a.perfil?.puede_aprobar) lista.push(a.perfil.email)
    }
    if (para.endsWith('compras') || (para === 'aprobadores' && lista.length === 0)) {
      // Sin aprobador asignado al proceso: avisa a coordinación de compras para que no quede represada
      const { data } = await admin.from('perfiles').select('email').in('rol', ['administrador', 'coordinador']).eq('activo', true)
      for (const p of data ?? []) lista.push(p.email)
    }
    return [...new Set(lista.map((c) => String(c ?? '').trim().toLowerCase()).filter((c) => EMAIL_RE.test(c)))]
  }

  const items = [...(r.items ?? [])].sort((a, b) => a.orden - b.orden)
  const total = items.reduce((a, i) => a + Number(i.cantidad) * Number(i.valor_unitario ?? i.valor_unitario_estimado ?? 0), 0)
  const filas = items.slice(0, 10).map((i, n) => `<tr style="background:${n % 2 ? '#F7F9FD' : '#fff'}">
      <td style="padding:6px 10px;font-size:13px;color:#334155;border-top:1px solid #E2E8F0"><b>${esc(i.descripcion)}</b>${i.especificacion ? `<div style="font-size:12px;color:#64748B">${esc(i.especificacion)}</div>` : ''}</td>
      <td style="padding:6px 10px;font-size:13px;text-align:right;white-space:nowrap;border-top:1px solid #E2E8F0">${Number(i.cantidad)} ${esc(i.unidad)}</td></tr>`).join('')
    + (items.length > 10 ? `<tr><td colspan="2" style="padding:6px 10px;font-size:12px;color:#64748B">… y ${items.length - 10} ítems más</td></tr>` : '')

  let enviados = 0
  for (const e of eventos) {
    const fab = PLANTILLAS[e.estado]
    // Marca primero (evita duplicados si dos llamadas llegan a la vez)
    const { data: marcado } = await admin.from('requerimiento_eventos').update({ notificado_at: new Date().toISOString() }).eq('id', e.id).is('notificado_at', null).select('id')
    if (!fab || !marcado?.length) continue
    const plantillas = [fab({ comentario: e.comentario ?? '' })]
    if (e.estado === 'pendiente_aprobacion' && e.comentario !== 'Solicitud modificada') plantillas.push(PLANTILLAS.acuse({ comentario: e.comentario ?? '' }))
    let fallo = false
    for (const p of plantillas) {
    const destinos = await correos(p.para)
    if (!destinos.length) continue

    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"/></head>
<body style="margin:0;background:#E4E9F3;font-family:'Segoe UI',Arial,sans-serif;color:#1f2937">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 8px"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(13,45,107,.14)">
  <tr><td style="background:#0D2D6B;background-image:linear-gradient(135deg,#0D2D6B,#16468E);padding:22px 26px">
    <img src="${LOGO}" alt="Clínica CAC Santa Bárbara" height="40" style="display:block"/>
    <div style="color:#C7D5F0;font-size:12px;margin-top:12px">Compras y Suministros · Solicitud ${esc(r.consecutivo)}</div>
    <div style="color:#fff;font-size:19px;font-weight:600;margin-top:2px">${esc(p.titulo)}</div></td></tr>
  <tr><td style="height:5px;background:${p.color}"></td></tr>
  <tr><td style="padding:22px 26px 6px;font-size:14px;line-height:1.6">
    <p style="margin:0 0 14px">${p.mensaje}</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;font-size:13px">
      <tr><td style="padding:10px 14px;color:#64748B;width:38%">Solicitud</td><td style="padding:10px 14px;font-weight:700;color:#0D2D6B">${esc(r.consecutivo)}</td></tr>
      <tr><td style="padding:4px 14px;color:#64748B">Solicitante</td><td style="padding:4px 14px">${esc(r.solicitante?.nombre)}</td></tr>
      <tr><td style="padding:4px 14px;color:#64748B">Proceso · sede</td><td style="padding:4px 14px">${esc(r.proceso)} · ${esc(r.sede)}</td></tr>
      <tr><td style="padding:4px 14px;color:#64748B">Categoría · urgencia</td><td style="padding:4px 14px">${esc(r.categoria)} · <b>${esc(r.urgencia)}</b></td></tr>
      <tr><td style="padding:4px 14px;color:#64748B">Se requiere para</td><td style="padding:4px 14px">${fecha(r.fecha_requerida)}</td></tr>
      <tr><td style="padding:4px 14px 10px;color:#64748B">Valor ${items.some((i) => i.valor_unitario != null) ? 'cotizado' : 'estimado'}</td><td style="padding:4px 14px 10px;font-weight:700">${pesos(total)}</td></tr>
    </table>
    <div style="font-size:12px;font-weight:700;color:#0D2D6B;text-transform:uppercase;letter-spacing:.05em;margin:16px 0 6px">Ítems (${items.length})</div>
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:10px;overflow:hidden">${filas}</table>
    <div style="font-size:12px;color:#64748B;margin-top:10px">Justificación: ${esc(r.justificacion)}</div>
    ${(r.adjuntos ?? []).length ? `<div style="font-size:12px;color:#64748B;margin-top:4px">📎 ${(r.adjuntos ?? []).length} documento(s) soporte adjunto(s) en la app</div>` : ''}
  </td></tr>
  <tr><td align="center" style="padding:20px 26px 26px">
    <a href="${APP}${p.ruta}" style="display:inline-block;background:#0D2D6B;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 26px;border-radius:10px">${esc(p.boton)}</a>
    <div style="font-size:11px;color:#94A3B8;margin-top:10px">${esc((e.usuario as { nombre?: string } | null)?.nombre ?? '')} · ${new Date(e.created_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })}</div>
  </td></tr>
  <tr><td style="background:#EAF0FA;padding:12px;text-align:center;font-size:11px;color:#64748B">Clínica CAC Santa Bárbara · Proceso de Compras y Suministros · Mensaje automático</td></tr>
</table></td></tr></table></body></html>`

    const asunto = `${p.asunto} · ${r.consecutivo}`
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: REMITENTE, to: destinos, subject: asunto, html }),
    })
    const cuerpo = await resp.json().catch(() => ({}))
    await admin.from('envios_correo').insert({ requerimiento_id: r.id, destinatarios: destinos.join(', '), asunto, estado: resp.ok ? 'enviado' : 'error',
      detalle: resp.ok ? cuerpo?.id ?? null : JSON.stringify(cuerpo).slice(0, 500), enviado_por: user.id })
    if (resp.ok) enviados++
    else fallo = true
    }
    if (fallo) await admin.from('requerimiento_eventos').update({ notificado_at: null }).eq('id', e.id) // permite reintentar
  }
  return json(200, { ok: true, enviados })
})

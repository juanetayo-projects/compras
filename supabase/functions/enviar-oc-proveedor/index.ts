import { createClient } from 'jsr:@supabase/supabase-js@2'

// Envía la orden de compra al proveedor (Resend) con el PDF generado en la app.
// Solo el equipo de compras. Body: { requerimientoId, pdfBase64, archivo } o { requerimientoId, vistaPrevia: true }
// En vista previa devuelve { asunto, html, destinatarios, copia } sin enviar nada.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })
const LOGO = 'https://juanetayo-projects.github.io/compras/images/logo_cacsb_blanc.png'
const REMITENTE = 'Compras CAC Santa Bárbara <notificaciones@cacsantabarbara.co>'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const pesos = (v: number) => '$ ' + Math.round(v).toLocaleString('es-CO')
const fecha = (v?: string | null) => (v ? v.slice(0, 10).split('-').reverse().join('/') : '—')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const { data: { user } } = await caller.auth.getUser()
  if (!user) return json(401, { error: 'No autenticado' })
  const { data: perfil } = await admin.from('perfiles').select('nombre, email, rol, activo').eq('id', user.id).single()
  if (!perfil?.activo || !['administrador', 'coordinador', 'auxiliar'].includes(perfil.rol)) return json(403, { error: 'Solo el equipo de compras envía órdenes de compra' })

  const { requerimientoId, pdfBase64, archivo, vistaPrevia } = await req.json().catch(() => ({}))
  if (!vistaPrevia && (typeof pdfBase64 !== 'string' || pdfBase64.length < 1000 || pdfBase64.length > 8_000_000)) return json(400, { error: 'PDF de la orden de compra inválido' })

  const { data: r } = await admin.from('requerimientos')
    .select('*, items:requerimiento_items(descripcion, especificacion, cantidad, unidad, valor_unitario, orden), cotizacion:cotizaciones(forma_pago, valor_total, proveedor:proveedores(*)), oc:solicitudes!requerimientos_solicitud_id_fkey(numero_oc, fecha_envio_oc, fecha_entrega_acordada_proveedor)')
    .eq('id', requerimientoId).single()
  if (!r?.oc?.numero_oc) return json(400, { error: 'La solicitud no tiene una orden de compra emitida' })
  const prov = r.cotizacion?.proveedor
  const destinos = [prov?.correo, ...String(prov?.correo_copia ?? '').split(/[;,]/)].map((c) => String(c ?? '').trim().toLowerCase()).filter((c) => EMAIL_RE.test(c))
  if (!destinos.length && !vistaPrevia) return json(400, { error: 'El proveedor no tiene un correo válido registrado' })

  let apiKey = Deno.env.get('RESEND_API_KEY') ?? null
  if (!apiKey) { const { data } = await admin.rpc('get_secret', { secret_name: 'RESEND_API_KEY' }); apiKey = data ?? null }
  if (!apiKey && !vistaPrevia) return json(400, { error: 'Falta configurar RESEND_API_KEY' })
  const { data: par } = await admin.from('parametros').select('clave, valor')
  const p = Object.fromEntries((par ?? []).map((x) => [x.clave, x.valor]))
  const bcc = String(p.correo_copia ?? '').split(/[;,]/).map((c) => c.trim()).filter((c) => EMAIL_RE.test(c))

  const items = [...(r.items ?? [])].sort((a, b) => a.orden - b.orden)
  const total = items.reduce((a, i) => a + Number(i.cantidad) * Number(i.valor_unitario ?? 0), 0)
  const filas = items.slice(0, 15).map((i, n) => `<tr style="background:${n % 2 ? '#F7F9FD' : '#fff'}">
    <td style="padding:6px 10px;font-size:13px;border-top:1px solid #E2E8F0"><b>${esc(i.descripcion)}</b>${i.especificacion ? `<div style="font-size:12px;color:#64748B">${esc(i.especificacion)}</div>` : ''}</td>
    <td style="padding:6px 10px;font-size:13px;text-align:right;white-space:nowrap;border-top:1px solid #E2E8F0">${Number(i.cantidad)} ${esc(i.unidad)}</td>
    <td style="padding:6px 10px;font-size:13px;text-align:right;white-space:nowrap;border-top:1px solid #E2E8F0">${pesos(Number(i.cantidad) * Number(i.valor_unitario ?? 0))}</td></tr>`).join('')
  const oc = r.oc.numero_oc
  const asunto = `Orden de compra N° ${oc} · Clínica CAC Santa Bárbara`
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"/></head>
<body style="margin:0;background:#E4E9F3;font-family:'Segoe UI',Arial,sans-serif;color:#1f2937">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 8px"><tr><td align="center">
<table width="620" cellpadding="0" cellspacing="0" style="max-width:620px;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(13,45,107,.14)">
  <tr><td style="background:#0D2D6B;background-image:linear-gradient(135deg,#0D2D6B,#16468E);padding:22px 26px">
    <table width="100%" cellpadding="0" cellspacing="0"><tr><td><img src="${LOGO}" alt="Clínica CAC Santa Bárbara" height="42" style="display:block"/></td>
      <td align="right" style="color:#fff"><div style="font-size:11px;color:#C7D5F0">ORDEN DE COMPRA</div><div style="font-size:24px;font-weight:700">N° ${esc(oc)}</div></td></tr></table></td></tr>
  <tr><td style="padding:22px 26px 4px;font-size:14px;line-height:1.6">
    <p style="margin:0">Señores <b>${esc(prov.razon_social)}</b> (NIT ${esc(prov.nit)}):</p>
    <p style="margin:10px 0 0">Reciba un cordial saludo. La Clínica CAC Santa Bárbara le envía la <b>orden de compra N° ${esc(oc)}</b>, adjunta en PDF, según la cotización presentada. Por favor confirme el recibido y la fecha de entrega respondiendo a este correo o a ${esc(p.correos_contacto ?? 'el área de compras')}.</p>
  </td></tr>
  <tr><td style="padding:16px 26px 0">
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:12px;overflow:hidden"><tr>
      <td width="33%" style="padding:12px;text-align:center;border-right:1px solid #E2E8F0"><div style="font-size:10px;color:#64748B;text-transform:uppercase">Valor total</div><div style="font-size:20px;font-weight:700;color:#0D2D6B">${pesos(total)}</div></td>
      <td width="34%" style="padding:12px;text-align:center;border-right:1px solid #E2E8F0;background:#EAF0FA"><div style="font-size:10px;color:#64748B;text-transform:uppercase">Entregar a más tardar</div><div style="font-size:20px;font-weight:700;color:#0D2D6B">${fecha(r.oc.fecha_entrega_acordada_proveedor)}</div></td>
      <td width="33%" style="padding:12px;text-align:center"><div style="font-size:10px;color:#64748B;text-transform:uppercase">Lugar de entrega</div><div style="font-size:15px;font-weight:700;color:#0D2D6B">Sede ${esc(r.sede)}</div></td>
    </tr></table></td></tr>
  <tr><td style="padding:16px 26px 0">
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:10px;overflow:hidden">
      <tr style="background:#0D2D6B"><td style="padding:8px 10px;color:#fff;font-size:11px">PRODUCTO O SERVICIO</td><td style="padding:8px 10px;color:#fff;font-size:11px;text-align:right">CANTIDAD</td><td style="padding:8px 10px;color:#fff;font-size:11px;text-align:right">SUBTOTAL</td></tr>
      ${filas}
      <tr style="background:#EAF0FA"><td colspan="2" style="padding:9px 10px;font-weight:700;color:#0D2D6B">TOTAL</td><td style="padding:9px 10px;text-align:right;font-weight:700;color:#0D2D6B">${pesos(total)}</td></tr>
    </table>
    ${items.length > 15 ? `<div style="font-size:12px;color:#64748B;margin-top:4px">… y ${items.length - 15} ítems más en el PDF adjunto</div>` : ''}
  </td></tr>
  <tr><td style="padding:16px 26px 0;font-size:13px;line-height:1.6;color:#334155">
    <b style="color:#0D2D6B">Condiciones</b>
    <ul style="margin:6px 0 0;padding-left:18px">
      <li>Forma de pago: ${esc(r.cotizacion?.forma_pago ?? 'según cotización')}.</li>
      <li>Incluya el N° de orden de compra <b>${esc(oc)}</b> en la factura y en la remisión.</li>
      <li>Si no puede cumplir la fecha de entrega o hay desabastecimiento, avísenos con anticipación.</li>
    </ul>
  </td></tr>
  <tr><td style="padding:22px 26px 26px;font-size:13px">Cordialmente,<br/><b>${esc(perfil.nombre)}</b> · Compras y Suministros<br/><span style="color:#64748B">${esc(p.firma2_nombre ?? '')} · ${esc(p.firma2_cargo ?? '')}</span></td></tr>
  <tr><td style="background:#EAF0FA;padding:12px;text-align:center;font-size:11px;color:#64748B">Clínica CAC Santa Bárbara · Proceso de Compras y Suministros</td></tr>
</table></td></tr></table></body></html>`

  if (vistaPrevia) return json(200, { asunto, html, destinatarios: destinos.join(', '), copia: bcc.join(', ') })

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: REMITENTE, to: destinos, bcc: bcc.length ? bcc : undefined, reply_to: perfil.email, subject: asunto, html,
      attachments: [{ filename: String(archivo || `OC_${oc}.pdf`).slice(0, 120), content: pdfBase64 }] }),
  })
  const cuerpo = await resp.json().catch(() => ({}))
  await admin.from('envios_correo').insert({ requerimiento_id: r.id, destinatarios: destinos.join(', '), asunto, estado: resp.ok ? 'enviado' : 'error',
    detalle: resp.ok ? cuerpo?.id ?? null : JSON.stringify(cuerpo).slice(0, 500), enviado_por: user.id })
  if (!resp.ok) return json(502, { error: `Resend rechazó el envío: ${cuerpo?.message ?? resp.status}` })
  // Evento en la línea de tiempo (ya notificado: no genera avisos internos)
  await admin.from('requerimiento_eventos').insert({ requerimiento_id: r.id, estado: 'oc_enviada', comentario: `Orden de compra ${oc} enviada por correo al proveedor (${destinos.join(', ')})`, usuario_id: user.id, notificado_at: new Date().toISOString() })
  return json(200, { ok: true, destinatarios: destinos.join(', ') })
})

import { createClient } from 'jsr:@supabase/supabase-js@2'

// Envía al proveedor (Resend) el resultado de su reevaluación semestral
// (carta RED-GCS-F-014) con el PDF adjunto generado en el navegador.
// Solo coordinador de compras o administrador.
// Body: { reevaluacionId: number, pdfBase64: string, textoResultado: string }
// Secret: RESEND_API_KEY (secret de la función o Supabase Vault vía get_secret).

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

const LOGO_URL = 'https://juanetayo-projects.github.io/compras/images/logo_cacsb_blanc.png'
const REMITENTE = 'Compras CAC Santa Bárbara <notificaciones@cacsantabarbara.co>'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
// Colores del cuadro "Categoría del proveedor" del formato F-012 / F-014 (Excel)
const COLOR: Record<string, string> = { Cumple: '#00B050', 'Debe mejorar': '#FFFF00', 'No cumple': '#FF0000' }
const RANGOS: [string, string][] = [['Cumple', '2,50 – 3,00'], ['Debe mejorar', '2,00 – 2,49'], ['No cumple', '1,00 – 1,99']]
const ACCION: Record<string, string> = { Cumple: 'Cumple satisfactoriamente', 'Debe mejorar': 'Emitir plan de mejora', 'No cumple': 'Proveedor de riesgo: emitir plan de mejora' }
const CRITERIOS: [string, number][] = [
  ['Cantidades y referencias entregadas', 0.2], ['Tiempo de entrega o prestación del servicio', 0.3],
  ['Estado de recepción de productos y/o servicios', 0.3], ['Opciones frente a desabastecimiento', 0.1],
  ['Generación de reclamos y/o devoluciones', 0.05], ['Efectividad de reclamos y/o devoluciones', 0.05],
]

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: { user } } = await caller.auth.getUser()
  if (!user) return json(401, { error: 'No autenticado' })
  const { data: perfil } = await admin.from('perfiles').select('nombre, rol, activo').eq('id', user.id).single()
  if (!perfil || !perfil.activo || !['administrador', 'coordinador'].includes(perfil.rol)) {
    return json(403, { error: 'Solo el coordinador de compras o el administrador pueden enviar cartas' })
  }

  const { reevaluacionId, pdfBase64, textoResultado } = await req.json()
  if (typeof pdfBase64 !== 'string' || pdfBase64.length < 1000 || pdfBase64.length > 8_000_000) return json(400, { error: 'PDF de la carta inválido' })

  const { data: reev } = await admin.from('reevaluaciones').select('*, proveedor:proveedores(*)').eq('id', reevaluacionId).single()
  if (!reev) return json(404, { error: 'Reevaluación no encontrada' })
  const prov = reev.proveedor
  const destinatarios = [prov?.correo, ...(String(prov?.correo_copia ?? '').split(/[;,]/))]
    .map((c) => String(c ?? '').trim().toLowerCase()).filter((c) => EMAIL_RE.test(c))
  if (!destinatarios.length) return json(400, { error: 'El proveedor no tiene un correo válido registrado' })

  let apiKey = Deno.env.get('RESEND_API_KEY') ?? null
  if (!apiKey) {
    const { data } = await admin.rpc('get_secret', { secret_name: 'RESEND_API_KEY' })
    apiKey = data ?? null
  }
  if (!apiKey) return json(400, { error: 'Falta configurar RESEND_API_KEY en Supabase (Vault o secrets de Edge Functions) para enviar correos.' })

  const { data: params } = await admin.from('parametros').select('clave, valor')
  const p = Object.fromEntries((params ?? []).map((x) => [x.clave, x.valor]))
  const bcc = String(p.correo_copia ?? '').split(/[;,]/).map((c) => c.trim()).filter((c) => EMAIL_RE.test(c))

  const periodo = `${reev.semestre === 1 ? 'primer' : 'segundo'} semestre (${reev.semestre === 1 ? 'enero – junio' : 'julio – diciembre'}) de ${reev.anio}`
  const num = (v: unknown) => (v === null || v === undefined ? '—' : Number(v).toFixed(2).replace('.', ','))
  const puntaje = num(reev.puntaje)
  const color = COLOR[reev.categoria] ?? '#0D2D6B'
  const fondo: Record<string, string> = { Cumple: '#ECFDF5', 'Debe mejorar': '#FFFBEB', 'No cumple': '#FFF1F2' }
  const asunto = `Resultado reevaluación de proveedor ${reev.anio}-S${reev.semestre} — ${prov.razon_social}`
  const filas = CRITERIOS.map(([t, peso], i) => {
    const v = Number(reev[`c${i + 1}`] ?? 0)
    const c = v >= 2.5 ? '#059669' : v >= 2 ? '#D97706' : '#E11D48'
    return `<tr>
      <td style="padding:8px 10px;border-top:1px solid #E2E8F0;font-size:13px;color:#334155">${i + 1}. ${t}</td>
      <td style="padding:8px 10px;border-top:1px solid #E2E8F0;width:130px">
        <div style="background:#E2E8F0;border-radius:99px;height:8px;width:110px"><div style="background:${c};border-radius:99px;height:8px;width:${Math.round((v / 3) * 110)}px"></div></div></td>
      <td style="padding:8px 10px;border-top:1px solid #E2E8F0;text-align:center;font-size:13px;font-weight:700;color:${c}">${num(v)}</td>
      <td style="padding:8px 10px;border-top:1px solid #E2E8F0;text-align:center;font-size:12px;color:#64748B">${peso * 100}%</td>
      <td style="padding:8px 10px;border-top:1px solid #E2E8F0;text-align:center;font-size:13px;font-weight:700;color:#0D2D6B">${num(Math.round(v * peso * 100) / 100)}</td></tr>`
  }).join('')
  const kpi = (titulo: string, valor: string, sub: string, borde = true) => `<td width="33%" style="padding:14px 8px;text-align:center;${borde ? 'border-right:1px solid #E2E8F0' : ''}">
      <div style="font-size:10px;letter-spacing:.06em;color:#64748B;text-transform:uppercase">${titulo}</div>
      <div style="font-size:26px;font-weight:700;color:#0D2D6B;line-height:1.3">${valor}</div><div style="font-size:11px;color:#94A3B8">${sub}</div></td>`
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width"/></head>
<body style="margin:0;background:#E4E9F3;font-family:'Segoe UI',Arial,sans-serif;color:#1f2937">
<div style="display:none;max-height:0;overflow:hidden">Calificación ${puntaje} sobre 3,00 · ${esc(reev.categoria ?? '')} · ${esc(periodo)}</div>
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 8px"><tr><td align="center">
<table width="640" cellpadding="0" cellspacing="0" style="max-width:640px;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(13,45,107,.14)">
  <tr><td style="background:#0D2D6B;background-image:linear-gradient(135deg,#0D2D6B,#16468E);padding:26px 28px">
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      <td><img src="${LOGO_URL}" alt="Clínica CAC Santa Bárbara" height="44" style="display:block"/></td>
      <td align="right" style="color:#C7D5F0;font-size:11px;line-height:1.5">RED-GCS-F-014<br/>Compras y Suministros</td></tr></table>
    <div style="color:#fff;font-size:20px;font-weight:600;margin-top:18px">Resultado de la reevaluación del proveedor</div>
    <div style="color:#C7D5F0;font-size:13px;margin-top:2px">${esc(periodo)}</div></td></tr>
  <tr><td style="padding:24px 28px 4px">
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px"><tr>
      <td style="padding:12px 14px;font-size:12px;color:#64748B">PROVEEDOR<div style="font-size:15px;font-weight:700;color:#0F172A;margin-top:2px">${esc(prov.razon_social)}</div>
      <div style="font-size:12px;color:#64748B">NIT ${esc(prov.nit)}${prov.categoria ? ` · ${esc(prov.categoria)}` : ''}</div></td></tr></table>
    <p style="font-size:14px;line-height:1.65;margin:18px 0 0">Reciba un cordial saludo. Como aliados estratégicos de la Clínica CAC Santa Bárbara, le compartimos el resultado de la reevaluación de proveedores realizada en cumplimiento de la NTC ISO 9001:2015, con base en las compras efectuadas durante el ${esc(periodo)}.</p>
  </td></tr>
  <tr><td style="padding:18px 28px 0">
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:12px;overflow:hidden"><tr>
      ${kpi('Calificación', puntaje, 'sobre 3,00')}
      <td width="34%" style="padding:14px 8px;text-align:center;border-right:1px solid #E2E8F0;background:${fondo[reev.categoria] ?? '#fff'}">
        <div style="font-size:10px;letter-spacing:.06em;color:#64748B;text-transform:uppercase">Categoría</div>
        <div style="display:inline-block;margin-top:8px;padding:5px 16px;border-radius:99px;background:${color};color:#000;font-size:14px;font-weight:700;border:1px solid rgba(0,0,0,.15)">${esc(reev.categoria ?? '')}</div>
        <div style="font-size:11px;color:#64748B;margin-top:6px">${esc(ACCION[reev.categoria] ?? '')}</div></td>
      ${kpi('OC evaluadas', String(reev.n_evaluaciones), 'en el semestre', false)}
    </tr></table></td></tr>
  <tr><td style="padding:20px 28px 0">
    <div style="font-size:12px;font-weight:700;color:#0D2D6B;letter-spacing:.05em;text-transform:uppercase;margin-bottom:6px">Detalle por criterio</div>
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:12px;overflow:hidden">
      <tr style="background:#0D2D6B"><td style="padding:8px 10px;color:#fff;font-size:11px">CRITERIO</td><td></td>
        <td style="padding:8px 10px;color:#fff;font-size:11px;text-align:center">PROMEDIO</td><td style="padding:8px 10px;color:#fff;font-size:11px;text-align:center">PESO</td>
        <td style="padding:8px 10px;color:#fff;font-size:11px;text-align:center">RESULTADO</td></tr>
      ${filas}
      <tr style="background:#EAF0FA"><td colspan="3" style="padding:10px;font-size:13px;font-weight:700;color:#0D2D6B">CALIFICACIÓN DEL PROVEEDOR</td>
        <td style="padding:10px;text-align:center;font-size:12px;font-weight:700">100%</td><td style="padding:10px;text-align:center;font-size:16px;font-weight:700;color:#0D2D6B">${puntaje}</td></tr>
    </table>
    <table align="center" cellpadding="0" cellspacing="0" style="margin-top:14px;border-collapse:collapse;width:300px;font-size:12px">
      <tr><td colspan="2" style="background:#0D2D6B;color:#fff;font-weight:700;text-align:center;padding:6px;border:1px solid #475569">Categoría del proveedor</td></tr>
      ${RANGOS.map(([c, r]) => `<tr><td style="padding:5px 8px;text-align:center;font-weight:700;border:1px solid #475569;color:#0F172A${c === reev.categoria ? ';text-decoration:underline' : ''}">${c}</td>
        <td style="padding:5px 8px;text-align:center;width:110px;border:1px solid #475569;background:${COLOR[c]};color:#000;font-weight:${c === reev.categoria ? 700 : 400}">${r}</td></tr>`).join('')}
    </table></td></tr>
  <tr><td style="padding:16px 28px 0;font-size:14px;line-height:1.65">
    <p style="margin:0">${esc(String(textoResultado ?? ''))}</p>
    ${reev.plan_mejora ? `<div style="margin-top:14px;background:#FFFBEB;border:1px solid #FDE68A;border-left:4px solid #D97706;border-radius:10px;padding:12px 14px"><div style="font-size:12px;font-weight:700;color:#92400E;text-transform:uppercase">Plan de mejora</div><div style="font-size:13px;color:#78350F;margin-top:4px;white-space:pre-line">${esc(reev.plan_mejora)}</div></div>` : ''}
    <p style="margin:16px 0 0">Adjuntamos la carta <b>RED-GCS-F-014</b> en PDF con el resultado oficial. En caso de dudas o comentarios puede comunicarse a: ${esc(p.correos_contacto ?? '')}.</p>
  </td></tr>
  <tr><td style="padding:22px 28px 26px">
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      <td width="46%" style="font-size:13px;border-top:2px solid #0D2D6B;padding-top:8px"><b>${esc(p.firma1_nombre ?? '')}</b><br/><span style="font-size:11px;color:#64748B">${esc(p.firma1_cargo ?? '')}</span></td>
      <td width="8%"></td>
      <td width="46%" style="font-size:13px;border-top:2px solid #0D2D6B;padding-top:8px"><b>${esc(p.firma2_nombre ?? '')}</b><br/><span style="font-size:11px;color:#64748B">${esc(p.firma2_cargo ?? '')}</span></td>
    </tr></table></td></tr>
  <tr><td style="background:#EAF0FA;padding:14px;text-align:center;font-size:11px;color:#64748B">Clínica CAC Santa Bárbara · Proceso de Compras y Suministros<br/>Mensaje generado automáticamente desde la app de Compras.</td></tr>
</table></td></tr></table></body></html>`

  const archivo = `Reevaluacion_${String(prov.razon_social).replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40)}_${reev.anio}-S${reev.semestre}.pdf`
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: REMITENTE, to: destinatarios, bcc: bcc.length ? bcc : undefined, subject: asunto, html, attachments: [{ filename: archivo, content: pdfBase64 }] }),
  })
  const cuerpo = await resp.json().catch(() => ({}))
  const ok = resp.ok
  await admin.from('envios_correo').insert({
    reevaluacion_id: reev.id, destinatarios: destinatarios.join(', '), asunto, estado: ok ? 'enviado' : 'error',
    detalle: ok ? cuerpo?.id ?? null : JSON.stringify(cuerpo).slice(0, 500), enviado_por: user.id,
  })
  if (!ok) return json(502, { error: `Resend rechazó el envío: ${cuerpo?.message ?? resp.status}` })
  await admin.from('reevaluaciones').update({ estado: 'enviada', enviado_a: destinatarios.join(', '), enviado_at: new Date().toISOString(), enviado_por: user.id }).eq('id', reev.id)
  return json(200, { ok: true, id: cuerpo?.id })
})

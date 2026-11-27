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
const COLOR: Record<string, string> = { Cumple: '#059669', 'Debe mejorar': '#D97706', 'No cumple': '#E11D48' }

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

  const periodo = `${reev.semestre === 1 ? 'primer' : 'segundo'} semestre de ${reev.anio}`
  const puntaje = Number(reev.puntaje).toFixed(2).replace('.', ',')
  const asunto = `Resultado reevaluación de proveedor — ${periodo} — ${prov.razon_social}`
  const html = `<!doctype html><html><body style="margin:0;background:#E4E9F3;font-family:Segoe UI,Arial,sans-serif;color:#1f2937">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 0"><tr><td align="center">
  <table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(13,45,107,.12)">
    <tr><td style="background:linear-gradient(135deg,#0D2D6B,#16468E);background-color:#0D2D6B;padding:24px;text-align:center">
      <img src="${LOGO_URL}" alt="CAC Santa Bárbara" height="46" style="display:block;margin:0 auto 8px"/>
      <div style="color:#fff;font-size:17px;font-weight:600">Resultado reevaluación del proveedor</div>
      <div style="color:#cfdaf0;font-size:12px">Compras y Suministros · ${esc(periodo)}</div></td></tr>
    <tr><td style="padding:24px 28px;font-size:14px;line-height:1.6">
      <p>Señores <b>${esc(prov.razon_social)}</b> (NIT ${esc(prov.nit)}):</p>
      <p>Reciba un cordial saludo. Como aliados estratégicos de la Clínica CAC Santa Bárbara, le compartimos el resultado de la reevaluación de proveedores del ${esc(periodo)}, realizada en cumplimiento de la NTC ISO 9001:2015.</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border:1px solid #e2e8f0;border-radius:12px"><tr>
        <td style="padding:14px;text-align:center"><div style="font-size:11px;color:#64748b;text-transform:uppercase">Calificación</div><div style="font-size:30px;font-weight:700;color:#0D2D6B">${puntaje}</div><div style="font-size:11px;color:#64748b">sobre 3,00</div></td>
        <td style="padding:14px;text-align:center"><div style="font-size:11px;color:#64748b;text-transform:uppercase">Categoría</div><div style="display:inline-block;margin-top:6px;padding:4px 14px;border-radius:999px;color:#fff;font-weight:600;background:${COLOR[reev.categoria] ?? '#0D2D6B'}">${esc(reev.categoria ?? '')}</div></td>
        <td style="padding:14px;text-align:center"><div style="font-size:11px;color:#64748b;text-transform:uppercase">OC evaluadas</div><div style="font-size:30px;font-weight:700;color:#0D2D6B">${reev.n_evaluaciones}</div></td>
      </tr></table>
      <p>${esc(String(textoResultado ?? ''))}</p>
      ${reev.plan_mejora ? `<p style="background:#FEF3C7;border-radius:10px;padding:10px 12px"><b>Plan de mejora:</b> ${esc(reev.plan_mejora)}</p>` : ''}
      <p>Adjuntamos la carta RED-GCS-F-014 con el detalle por criterio. En caso de dudas o comentarios puede comunicarse a: ${esc(p.correos_contacto ?? '')}.</p>
      <p style="margin-top:20px">Cordialmente,<br/><b>${esc(p.firma2_nombre ?? '')}</b> · ${esc(p.firma2_cargo ?? '')}<br/><b>${esc(p.firma1_nombre ?? '')}</b> · ${esc(p.firma1_cargo ?? '')}</p>
    </td></tr>
    <tr><td style="background:#EAF0FA;padding:12px;text-align:center;font-size:11px;color:#64748b">Clínica CAC Santa Bárbara · Proceso de Compras y Suministros · Mensaje generado automáticamente</td></tr>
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

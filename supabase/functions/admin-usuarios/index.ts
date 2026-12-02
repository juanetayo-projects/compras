import { createClient } from 'jsr:@supabase/supabase-js@2'

// Administración de usuarios (solo administradores): crear, editar, eliminar,
// restablecer contraseña y activar/desactivar. Usa service_role.

// supabase-js envía apikey y x-client-info: deben estar permitidos en el
// preflight y todas las respuestas llevan CORS, o el navegador bloquea la
// petición ("Failed to send a request to the Edge Function").
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } })

const ROLES = ['administrador', 'coordinador', 'auxiliar', 'solicitante']

// Datos de solicitante / aprobador (Fase 2)
type Extra = { proceso?: string | null; sede?: string | null; puede_aprobar?: boolean; procesos_aprueba?: string[] }
const extra = (b: Extra) => ({ proceso: b.proceso || null, sede: b.sede || null, puede_aprobar: !!b.puede_aprobar })
// deno-lint-ignore no-explicit-any
async function guardarAprobacion(admin: any, id: string, b: Extra) {
  await admin.from('aprobadores_procesos').delete().eq('perfil_id', id)
  const procesos = b.puede_aprobar ? [...new Set((b.procesos_aprueba ?? []).filter(Boolean))] : []
  if (procesos.length) {
    const { error } = await admin.from('aprobadores_procesos').insert(procesos.map((proceso) => ({ perfil_id: id, proceso })))
    if (error) return error.message
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const authHeader = req.headers.get('Authorization') ?? ''
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user } } = await caller.auth.getUser()
  if (!user) return json(401, { error: 'No autenticado' })

  const { data: perfil } = await admin.from('perfiles').select('rol, activo').eq('id', user.id).single()
  if (perfil?.rol !== 'administrador' || perfil?.activo === false) return json(403, { error: 'Solo administradores' })

  const body = await req.json()
  const { accion } = body

  if (accion === 'crear') {
    const { email, password, nombre, rol } = body
    if (!ROLES.includes(rol)) return json(400, { error: `Rol inválido: ${rol}` })
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (error) return json(400, { error: error.message })
    const { error: perfilError } = await admin.from('perfiles').insert({
      id: data.user.id, email, nombre, rol, ...extra(body),
    })
    if (perfilError) {
      // No dejar un usuario de acceso sin perfil
      await admin.auth.admin.deleteUser(data.user.id)
      return json(400, { error: perfilError.message })
    }
    const errApr = await guardarAprobacion(admin, data.user.id, body)
    if (errApr) return json(400, { error: errApr })
    return json(200, { ok: true, id: data.user.id })
  }

  if (accion === 'editar') {
    const { id, email, nombre, rol } = body
    if (!ROLES.includes(rol)) return json(400, { error: `Rol inválido: ${rol}` })
    if (id === user.id && rol !== 'administrador') {
      return json(400, { error: 'No puede quitarse a sí mismo el rol de administrador' })
    }
    const { data: actual } = await admin.from('perfiles').select('email').eq('id', id).single()
    if (!actual) return json(404, { error: 'Usuario no encontrado' })
    // El correo es el usuario de acceso: si cambia, se actualiza también en Auth
    if (email && email !== actual.email) {
      const { error } = await admin.auth.admin.updateUserById(id, { email, email_confirm: true })
      if (error) return json(400, { error: error.message })
    }
    const { error } = await admin.from('perfiles').update({
      email, nombre, rol, ...extra(body),
    }).eq('id', id)
    if (error) return json(400, { error: error.message })
    const errApr = await guardarAprobacion(admin, id, body)
    if (errApr) return json(400, { error: errApr })
    return json(200, { ok: true })
  }

  if (accion === 'eliminar') {
    const { id } = body
    if (id === user.id) return json(400, { error: 'No puede eliminarse a sí mismo' })
    await admin.from('perfiles').delete().eq('id', id)
    const { error } = await admin.auth.admin.deleteUser(id)
    if (error) return json(400, { error: error.message })
    return json(200, { ok: true })
  }

  if (accion === 'reset') {
    const { id, password } = body
    const { error } = await admin.auth.admin.updateUserById(id, { password })
    if (error) return json(400, { error: error.message })
    return json(200, { ok: true })
  }

  if (accion === 'activar') {
    const { id, activo } = body
    if (id === user.id && activo === false) return json(400, { error: 'No puede desactivarse a sí mismo' })
    const { error } = await admin.from('perfiles').update({ activo }).eq('id', id)
    if (error) return json(400, { error: error.message })
    return json(200, { ok: true })
  }

  return json(400, { error: 'Acción inválida' })
})

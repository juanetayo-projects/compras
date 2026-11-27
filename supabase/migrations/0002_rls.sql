-- RLS por rol
--   administrador: todo
--   coordinador:   todo salvo usuarios (califica, reevalúa, envía cartas, catálogos)
--   auxiliar:      registra y actualiza solicitudes (etapas 1-3) y proveedores; consulta lo demás

create or replace function rol_actual() returns text
language sql security definer set search_path = public stable as $$
  select rol from perfiles where id = auth.uid() and activo
$$;

create or replace function is_admin() returns boolean
language sql security definer set search_path = public stable as $$
  select coalesce(rol_actual() = 'administrador', false)
$$;

create or replace function es_coordinador() returns boolean
language sql security definer set search_path = public stable as $$
  select coalesce(rol_actual() in ('administrador', 'coordinador'), false)
$$;

create or replace function es_usuario_activo() returns boolean
language sql security definer set search_path = public stable as $$
  select rol_actual() is not null
$$;

revoke execute on function rol_actual(), is_admin(), es_coordinador(), es_usuario_activo() from public, anon;
grant execute on function rol_actual(), is_admin(), es_coordinador(), es_usuario_activo() to authenticated;

-- perfiles
alter table perfiles enable row level security;
create policy "perfiles lectura" on perfiles for select to authenticated using (auth.uid() = id or es_usuario_activo());
create policy "perfiles admin" on perfiles for all to authenticated using (is_admin()) with check (is_admin());

-- catálogos y tipos de gestión: lectura usuarios activos, escritura coordinador/admin
alter table catalogos enable row level security;
create policy "cat lectura" on catalogos for select to authenticated using (es_usuario_activo());
create policy "cat escritura" on catalogos for all to authenticated using (es_coordinador()) with check (es_coordinador());

alter table tipos_gestion enable row level security;
create policy "tg lectura" on tipos_gestion for select to authenticated using (es_usuario_activo());
create policy "tg escritura" on tipos_gestion for all to authenticated using (es_coordinador()) with check (es_coordinador());

alter table parametros enable row level security;
create policy "par lectura" on parametros for select to authenticated using (es_usuario_activo());
create policy "par escritura" on parametros for all to authenticated using (es_coordinador()) with check (es_coordinador());

-- proveedores: todos los usuarios activos crean/editan (se registran al gestionar la OC); borrar solo admin
alter table proveedores enable row level security;
create policy "prov lectura" on proveedores for select to authenticated using (es_usuario_activo());
create policy "prov insertar" on proveedores for insert to authenticated with check (es_usuario_activo());
create policy "prov actualizar" on proveedores for update to authenticated using (es_usuario_activo()) with check (es_usuario_activo());
create policy "prov borrar" on proveedores for delete to authenticated using (is_admin());

-- solicitudes
alter table solicitudes enable row level security;
create policy "sol lectura" on solicitudes for select to authenticated using (es_usuario_activo());
create policy "sol insertar" on solicitudes for insert to authenticated with check (es_usuario_activo());
create policy "sol actualizar" on solicitudes for update to authenticated using (es_usuario_activo()) with check (es_usuario_activo());
create policy "sol borrar" on solicitudes for delete to authenticated using (is_admin());

-- evaluaciones: lectura todos, escritura coordinador/admin
alter table evaluaciones enable row level security;
create policy "eva lectura" on evaluaciones for select to authenticated using (es_usuario_activo());
create policy "eva escritura" on evaluaciones for all to authenticated using (es_coordinador()) with check (es_coordinador());

alter table reevaluaciones enable row level security;
create policy "ree lectura" on reevaluaciones for select to authenticated using (es_usuario_activo());
create policy "ree escritura" on reevaluaciones for all to authenticated using (es_coordinador()) with check (es_coordinador());

alter table envios_correo enable row level security;
create policy "env lectura" on envios_correo for select to authenticated using (es_coordinador());

-- Secretos (Resend) solo para Edge Functions
create or replace function get_secret(secret_name text) returns text
language plpgsql security definer set search_path = public, vault as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = secret_name limit 1;
  return v;
end $$;
revoke execute on function get_secret(text) from public, anon, authenticated;
grant execute on function get_secret(text) to service_role;

revoke execute on function categoria_proveedor(numeric) from public, anon;
grant execute on function categoria_proveedor(numeric) to authenticated;

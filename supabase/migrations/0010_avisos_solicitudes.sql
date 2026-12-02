-- Avisos por correo de la Fase 2: cada evento se notifica una sola vez
alter table requerimiento_eventos add column if not exists notificado_at timestamptz;
alter table envios_correo add column if not exists requerimiento_id bigint references requerimientos(id) on delete set null;
create index if not exists envios_req_idx on envios_correo (requerimiento_id);
drop policy if exists "env lectura" on envios_correo;
create policy "env lectura" on envios_correo for select to authenticated using (es_coordinador() or (requerimiento_id is not null and puede_ver_req(requerimiento_id)));

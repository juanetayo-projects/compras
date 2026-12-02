-- Ítems: nombre del producto/servicio + especificación (color, tamaño, referencia)
alter table requerimiento_items add column if not exists especificacion text;

-- Documentos soporte de la solicitud (cotizaciones previas, fichas técnicas, fotos…)
create table requerimiento_adjuntos (
  id bigint generated always as identity primary key,
  requerimiento_id bigint not null references requerimientos(id) on delete cascade,
  nombre text not null,
  ruta text not null unique,
  tipo text,
  tamano bigint,
  subido_por uuid references perfiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on requerimiento_adjuntos (requerimiento_id);

-- Suben: el solicitante mientras la solicitud está abierta, y compras siempre
create or replace function puede_subir_adjunto(p_id bigint) returns boolean
language sql security definer set search_path = public stable as $$
  select es_compras() or exists (select 1 from requerimientos r where r.id = p_id and r.solicitante_id = auth.uid()
    and r.estado not in ('cerrada', 'anulada', 'rechazada'))
$$;
-- Borran: el solicitante mientras está en aprobación o devuelta; compras siempre
create or replace function puede_borrar_adjunto(p_id bigint) returns boolean
language sql security definer set search_path = public stable as $$
  select es_compras() or exists (select 1 from requerimientos r where r.id = p_id and r.solicitante_id = auth.uid()
    and r.estado in ('pendiente_aprobacion', 'devuelta'))
$$;
revoke execute on function puede_subir_adjunto(bigint), puede_borrar_adjunto(bigint) from public, anon;
grant execute on function puede_subir_adjunto(bigint), puede_borrar_adjunto(bigint) to authenticated;

alter table requerimiento_adjuntos enable row level security;
create policy "adj lectura" on requerimiento_adjuntos for select to authenticated using (puede_ver_req(requerimiento_id));
create policy "adj insertar" on requerimiento_adjuntos for insert to authenticated with check (puede_subir_adjunto(requerimiento_id) and subido_por = auth.uid());
create policy "adj borrar" on requerimiento_adjuntos for delete to authenticated using (puede_borrar_adjunto(requerimiento_id));

-- Bucket privado: ruta = <id de la solicitud>/<archivo>
insert into storage.buckets (id, name, public, file_size_limit)
values ('soportes-solicitudes', 'soportes-solicitudes', false, 10485760)
on conflict (id) do nothing;

create policy "soportes lectura" on storage.objects for select to authenticated
  using (bucket_id = 'soportes-solicitudes' and puede_ver_req(((storage.foldername(name))[1])::bigint));
create policy "soportes subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'soportes-solicitudes' and puede_subir_adjunto(((storage.foldername(name))[1])::bigint));
create policy "soportes borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'soportes-solicitudes' and puede_borrar_adjunto(((storage.foldername(name))[1])::bigint));

-- req_guardar guarda también la especificación del ítem
create or replace function req_guardar(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_estado text; v_dueno uuid; it jsonb; n int := 0;
begin
  if rol_actual() is null then raise exception 'Usuario no autorizado'; end if;
  if coalesce(btrim(p->>'justificacion'), '') = '' then raise exception 'Escriba la justificación de la compra'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]')) = 0 then raise exception 'Agregue al menos un ítem'; end if;

  if p_id is null then
    insert into requerimientos (solicitante_id, empresa, sede, proceso, categoria, urgencia, fecha_requerida, justificacion)
    values (auth.uid(), coalesce(p->>'empresa', 'CAC Santa Bárbara'), p->>'sede', p->>'proceso', p->>'categoria', p->>'urgencia',
            nullif(p->>'fecha_requerida', '')::date, btrim(p->>'justificacion'))
    returning id into v_id;
    perform req_evento(v_id, 'pendiente_aprobacion', 'Solicitud creada');
  else
    select estado, solicitante_id into v_estado, v_dueno from requerimientos where id = p_id for update;
    if v_dueno is null then raise exception 'Solicitud no encontrada'; end if;
    if v_dueno <> auth.uid() then raise exception 'Solo quien creó la solicitud puede corregirla'; end if;
    if v_estado not in ('devuelta', 'pendiente_aprobacion') then raise exception 'La solicitud ya no se puede modificar (estado: %)', v_estado; end if;
    update requerimientos set sede = p->>'sede', proceso = p->>'proceso', categoria = p->>'categoria', urgencia = p->>'urgencia',
      fecha_requerida = nullif(p->>'fecha_requerida', '')::date, justificacion = btrim(p->>'justificacion'), estado = 'pendiente_aprobacion'
    where id = p_id;
    delete from requerimiento_items where requerimiento_id = p_id;
    v_id := p_id;
    perform req_evento(v_id, 'pendiente_aprobacion', case when v_estado = 'devuelta' then 'Solicitud corregida y reenviada' else 'Solicitud modificada' end);
  end if;

  for it in select * from jsonb_array_elements(p->'items') loop
    n := n + 1;
    if coalesce(btrim(it->>'descripcion'), '') = '' or coalesce((it->>'cantidad')::numeric, 0) <= 0 then
      raise exception 'El ítem % necesita el producto o servicio y una cantidad mayor que cero', n;
    end if;
    insert into requerimiento_items (requerimiento_id, producto_id, descripcion, especificacion, cantidad, unidad, valor_unitario_estimado, orden)
    values (v_id, nullif(it->>'producto_id', '')::bigint, btrim(it->>'descripcion'), nullif(btrim(it->>'especificacion'), ''), (it->>'cantidad')::numeric,
            coalesce(nullif(it->>'unidad', ''), 'UNIDAD'), nullif(it->>'valor_unitario_estimado', '')::numeric, n);
  end loop;
  return v_id;
end $$;

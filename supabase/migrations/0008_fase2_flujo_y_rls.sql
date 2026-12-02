-- Fase 2 · Reglas de acceso y funciones del flujo
-- Las transiciones de estado se hacen solo por funciones (security definer) que validan
-- rol, estado y dueño, y dejan el evento en la línea de tiempo.

-- ------------------------------------------------------------------ helpers
create or replace function es_compras() returns boolean
language sql security definer set search_path = public stable as $$
  select coalesce(rol_actual() in ('administrador', 'coordinador', 'auxiliar'), false)
$$;

create or replace function aprueba_proceso(p_proceso text) returns boolean
language sql security definer set search_path = public stable as $$
  select is_admin() or exists (
    select 1 from aprobadores_procesos a join perfiles p on p.id = a.perfil_id
    where a.perfil_id = auth.uid() and a.proceso = p_proceso and p.puede_aprobar and p.activo)
$$;

create or replace function puede_ver_req(p_id bigint) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from requerimientos r where r.id = p_id
    and (r.solicitante_id = auth.uid() or es_compras() or aprueba_proceso(r.proceso)))
$$;

revoke execute on function es_compras(), aprueba_proceso(text), puede_ver_req(bigint) from public, anon;
grant execute on function es_compras(), aprueba_proceso(text), puede_ver_req(bigint) to authenticated;

-- ----------------------------------- módulos de compras: solo el equipo de compras
drop policy "sol lectura" on solicitudes;   drop policy "sol insertar" on solicitudes;   drop policy "sol actualizar" on solicitudes;
create policy "sol lectura" on solicitudes for select to authenticated using (es_compras());
create policy "sol insertar" on solicitudes for insert to authenticated with check (es_compras());
create policy "sol actualizar" on solicitudes for update to authenticated using (es_compras()) with check (es_compras());

drop policy "prov lectura" on proveedores;  drop policy "prov insertar" on proveedores;  drop policy "prov actualizar" on proveedores;
create policy "prov lectura" on proveedores for select to authenticated using (es_compras());
create policy "prov insertar" on proveedores for insert to authenticated with check (es_compras());
create policy "prov actualizar" on proveedores for update to authenticated using (es_compras()) with check (es_compras());

drop policy "eva lectura" on evaluaciones;   create policy "eva lectura" on evaluaciones for select to authenticated using (es_compras());
drop policy "ree lectura" on reevaluaciones; create policy "ree lectura" on reevaluaciones for select to authenticated using (es_compras());

-- ------------------------------------------------------------- tablas nuevas
alter table aprobadores_procesos enable row level security;
create policy "apr lectura" on aprobadores_procesos for select to authenticated using (perfil_id = auth.uid() or es_compras());
create policy "apr admin" on aprobadores_procesos for all to authenticated using (is_admin()) with check (is_admin());

alter table bodegas enable row level security;
create policy "bod lectura" on bodegas for select to authenticated using (es_usuario_activo());
create policy "bod escritura" on bodegas for all to authenticated using (es_coordinador()) with check (es_coordinador());

alter table productos enable row level security;
create policy "prod lectura" on productos for select to authenticated using (es_usuario_activo());
create policy "prod insertar" on productos for insert to authenticated with check (es_compras());
create policy "prod actualizar" on productos for update to authenticated using (es_compras()) with check (es_compras());
create policy "prod borrar" on productos for delete to authenticated using (is_admin());

alter table requerimientos enable row level security;
create policy "req lectura" on requerimientos for select to authenticated
  using (solicitante_id = auth.uid() or es_compras() or aprueba_proceso(proceso));

alter table requerimiento_items enable row level security;
create policy "reqi lectura" on requerimiento_items for select to authenticated using (puede_ver_req(requerimiento_id));
alter table requerimiento_eventos enable row level security;
create policy "reqe lectura" on requerimiento_eventos for select to authenticated using (puede_ver_req(requerimiento_id));
alter table cotizaciones enable row level security;
create policy "cot lectura" on cotizaciones for select to authenticated using (puede_ver_req(requerimiento_id));
alter table recepciones enable row level security;
create policy "rec lectura" on recepciones for select to authenticated using (puede_ver_req(requerimiento_id));

alter table movimientos_inventario enable row level security;
create policy "mov lectura" on movimientos_inventario for select to authenticated using (es_compras());
-- Las entradas solo nacen de la recepción (función); salidas y ajustes los registra compras/almacén
create policy "mov manual" on movimientos_inventario for insert to authenticated
  with check (es_compras() and tipo in ('salida', 'ajuste') and usuario_id = auth.uid());

alter table consecutivos enable row level security;

-- --------------------------------------------------------------- funciones
create or replace function req_evento(p_id bigint, p_estado text, p_comentario text) returns void
language sql security definer set search_path = public as $$
  insert into requerimiento_eventos (requerimiento_id, estado, comentario, usuario_id) values (p_id, p_estado, nullif(btrim(p_comentario), ''), auth.uid())
$$;
revoke execute on function req_evento(bigint, text, text) from public, anon, authenticated;

-- Crear o corregir (cuando fue devuelta) una solicitud con sus ítems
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
      raise exception 'El ítem % necesita descripción y cantidad mayor que cero', n;
    end if;
    insert into requerimiento_items (requerimiento_id, producto_id, descripcion, cantidad, unidad, valor_unitario_estimado, orden)
    values (v_id, nullif(it->>'producto_id', '')::bigint, btrim(it->>'descripcion'), (it->>'cantidad')::numeric,
            coalesce(nullif(it->>'unidad', ''), 'UNIDAD'), nullif(it->>'valor_unitario_estimado', '')::numeric, n);
  end loop;
  return v_id;
end $$;

-- Aprobar, devolver o rechazar
create or replace function req_decidir(p_id bigint, p_decision text, p_comentario text) returns void
language plpgsql security definer set search_path = public as $$
declare r requerimientos;
begin
  select * into r from requerimientos where id = p_id for update;
  if r.id is null then raise exception 'Solicitud no encontrada'; end if;
  if not aprueba_proceso(r.proceso) then raise exception 'No está autorizado para aprobar solicitudes de %', r.proceso; end if;
  if r.estado <> 'pendiente_aprobacion' then raise exception 'La solicitud no está pendiente de aprobación'; end if;
  if p_decision not in ('aprobada', 'devuelta', 'rechazada') then raise exception 'Decisión inválida'; end if;
  if p_decision <> 'aprobada' and coalesce(btrim(p_comentario), '') = '' then raise exception 'Indique el motivo'; end if;
  update requerimientos set estado = p_decision,
    aprobado_por = case when p_decision = 'aprobada' then auth.uid() else aprobado_por end,
    aprobado_at = case when p_decision = 'aprobada' then now() else aprobado_at end
  where id = p_id;
  perform req_evento(p_id, p_decision, p_comentario);
end $$;

-- Anular (el solicitante mientras no esté aprobada; compras antes de emitir la OC)
create or replace function req_anular(p_id bigint, p_comentario text) returns void
language plpgsql security definer set search_path = public as $$
declare r requerimientos;
begin
  select * into r from requerimientos where id = p_id for update;
  if r.id is null then raise exception 'Solicitud no encontrada'; end if;
  if coalesce(btrim(p_comentario), '') = '' then raise exception 'Indique el motivo de la anulación'; end if;
  if not ((r.solicitante_id = auth.uid() and r.estado in ('pendiente_aprobacion', 'devuelta'))
          or (es_compras() and r.estado in ('pendiente_aprobacion', 'devuelta', 'aprobada', 'en_cotizacion'))) then
    raise exception 'La solicitud no se puede anular en su estado actual';
  end if;
  update requerimientos set estado = 'anulada' where id = p_id;
  perform req_evento(p_id, 'anulada', p_comentario);
end $$;

-- Registrar (o corregir) la cotización única con valores por ítem
create or replace function req_cotizar(p_id bigint, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r requerimientos; it jsonb; v_total numeric := 0;
begin
  if not es_compras() then raise exception 'Solo el equipo de compras registra cotizaciones'; end if;
  select * into r from requerimientos where id = p_id for update;
  if r.estado not in ('aprobada', 'en_cotizacion') then raise exception 'La solicitud debe estar aprobada para cotizar'; end if;
  if nullif(p->>'proveedor_id', '') is null then raise exception 'Seleccione el proveedor'; end if;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    update requerimiento_items set valor_unitario = nullif(it->>'valor_unitario', '')::numeric
    where id = (it->>'id')::bigint and requerimiento_id = p_id;
  end loop;
  select coalesce(sum(cantidad * coalesce(valor_unitario, 0)), 0) into v_total from requerimiento_items where requerimiento_id = p_id;
  if v_total <= 0 then raise exception 'Registre el valor unitario de los ítems'; end if;
  insert into cotizaciones (requerimiento_id, proveedor_id, fecha, valor_total, plazo_entrega_dias, forma_pago, validez_dias, observaciones, registrado_por)
  values (p_id, (p->>'proveedor_id')::bigint, coalesce(nullif(p->>'fecha', '')::date, current_date), v_total,
          nullif(p->>'plazo_entrega_dias', '')::int, nullif(p->>'forma_pago', ''), nullif(p->>'validez_dias', '')::int, nullif(p->>'observaciones', ''), auth.uid())
  on conflict (requerimiento_id) do update set proveedor_id = excluded.proveedor_id, fecha = excluded.fecha, valor_total = excluded.valor_total,
    plazo_entrega_dias = excluded.plazo_entrega_dias, forma_pago = excluded.forma_pago, validez_dias = excluded.validez_dias,
    observaciones = excluded.observaciones, registrado_por = excluded.registrado_por;
  update requerimientos set estado = 'en_cotizacion', comprador_id = coalesce(comprador_id, auth.uid()) where id = p_id;
  perform req_evento(p_id, 'en_cotizacion', 'Cotización registrada por ' || to_char(v_total, 'FM$999G999G999G990'));
end $$;

-- Emitir la OC: crea la fila del control F-006 (Etapas 1 y 2) ligada a la solicitud
create or replace function req_emitir_oc(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare r requerimientos; c cotizaciones; v_sol bigint; v_dias int; v_resumen text; v_envio date; v_acordada date;
begin
  if not es_compras() then raise exception 'Solo el equipo de compras emite órdenes de compra'; end if;
  select * into r from requerimientos where id = p_id for update;
  if r.estado <> 'en_cotizacion' then raise exception 'Registre primero la cotización'; end if;
  select * into c from cotizaciones where requerimiento_id = p_id;
  if coalesce(btrim(p->>'numero_oc'), '') = '' then raise exception 'Escriba el N° de la orden de compra'; end if;
  if exists (select 1 from solicitudes where numero_oc = btrim(p->>'numero_oc') and not anulada) then
    raise exception 'La OC % ya está registrada en el control de compras', btrim(p->>'numero_oc');
  end if;
  v_envio := coalesce(nullif(p->>'fecha_envio_oc', '')::date, (now() at time zone 'America/Bogota')::date);
  select dias_esperados into v_dias from tipos_gestion where nombre = r.urgencia;
  v_acordada := coalesce(nullif(p->>'fecha_entrega_acordada', '')::date, v_envio + coalesce(c.plazo_entrega_dias, v_dias, 0));
  select string_agg(i.cantidad::text || ' ' || i.unidad || ' ' || i.descripcion, '; ' order by i.orden) into v_resumen
  from requerimiento_items i where i.requerimiento_id = p_id;

  insert into solicitudes (anio, mes_entrega, empresa, sede, proceso, categoria, numero_solicitud, tipo_gestion, tiempo_esperado_dias,
    fecha_solicitud, fecha_pactada_solicitante, numero_oc, valor_compra, proveedor_id, fecha_envio_oc, fecha_entrega_acordada_proveedor,
    resumen_contenido, origen, creado_por, actualizado_por)
  values (extract(year from v_acordada)::int, extract(month from v_acordada)::int, r.empresa, r.sede, r.proceso, r.categoria, r.consecutivo,
    r.urgencia, coalesce(v_dias, 0), (r.fecha at time zone 'America/Bogota')::date,
    coalesce(r.fecha_requerida, (r.fecha at time zone 'America/Bogota')::date + coalesce(v_dias, 0)),
    btrim(p->>'numero_oc'), c.valor_total, c.proveedor_id, v_envio, v_acordada, left(v_resumen, 1000), 'app', auth.uid(), auth.uid())
  returning id into v_sol;

  update requerimientos set estado = 'oc_emitida', solicitud_id = v_sol where id = p_id;
  perform req_evento(p_id, 'oc_emitida', 'Orden de compra ' || btrim(p->>'numero_oc') || ' enviada al proveedor; entrega acordada ' || to_char(v_acordada, 'DD/MM/YYYY'));
  return v_sol;
end $$;

-- Recibir (total o parcial): entradas al inventario y Etapa 3 cuando se completa
create or replace function req_recibir(p_id bigint, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r requerimientos; it jsonb; i requerimiento_items; v_rec bigint; v_cant numeric; v_prod bigint; v_fecha date; v_pend numeric; v_n int := 0;
begin
  if not es_compras() then raise exception 'Solo compras / almacén registra recepciones'; end if;
  select * into r from requerimientos where id = p_id for update;
  if r.estado not in ('oc_emitida', 'recibida_parcial') then raise exception 'La solicitud no tiene una OC pendiente de recibir'; end if;
  if nullif(p->>'bodega_id', '') is null then raise exception 'Seleccione la bodega'; end if;
  v_fecha := coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Bogota')::date);

  insert into recepciones (requerimiento_id, fecha, bodega_id, factura, observaciones, recibido_por)
  values (p_id, v_fecha, (p->>'bodega_id')::bigint, nullif(p->>'factura', ''), nullif(p->>'observaciones', ''), auth.uid())
  returning id into v_rec;

  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    v_cant := coalesce(nullif(it->>'cantidad', '')::numeric, 0);
    continue when v_cant <= 0;
    select * into i from requerimiento_items where id = (it->>'id')::bigint and requerimiento_id = p_id for update;
    if i.id is null then raise exception 'Ítem inválido'; end if;
    if i.cantidad_recibida + v_cant > i.cantidad then
      raise exception 'Se reciben más unidades de las solicitadas en "%" (pendiente: %)', i.descripcion, i.cantidad - i.cantidad_recibida;
    end if;
    v_prod := coalesce(nullif(it->>'producto_id', '')::bigint, i.producto_id);
    if v_prod is null then raise exception 'Asocie el ítem "%" a un producto del inventario', i.descripcion; end if;
    update requerimiento_items set cantidad_recibida = cantidad_recibida + v_cant, producto_id = v_prod where id = i.id;
    insert into movimientos_inventario (fecha, producto_id, bodega_id, tipo, cantidad, costo_unitario, recepcion_id, referencia, usuario_id)
    values (now(), v_prod, (p->>'bodega_id')::bigint, 'entrada', v_cant, i.valor_unitario, v_rec,
            r.consecutivo || coalesce(' · factura ' || nullif(p->>'factura', ''), ''), auth.uid());
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Registre la cantidad recibida de al menos un ítem'; end if;

  select coalesce(sum(cantidad - cantidad_recibida), 0) into v_pend from requerimiento_items where requerimiento_id = p_id;
  if v_pend <= 0 then
    update requerimientos set estado = 'recibida' where id = p_id;
    update solicitudes set fecha_entrega_servicio = v_fecha, factura = coalesce(nullif(p->>'factura', ''), factura), actualizado_por = auth.uid()
    where id = r.solicitud_id;
    perform req_evento(p_id, 'recibida', 'Recepción completa en bodega · pendiente confirmación del solicitante');
  else
    update requerimientos set estado = 'recibida_parcial' where id = p_id;
    perform req_evento(p_id, 'recibida_parcial', 'Recepción parcial · faltan ' || v_pend::text || ' unidades');
  end if;
end $$;

-- El solicitante confirma (o no) que recibió a satisfacción
create or replace function req_conformidad(p_id bigint, p_conforme boolean, p_obs text) returns void
language plpgsql security definer set search_path = public as $$
declare r requerimientos;
begin
  select * into r from requerimientos where id = p_id for update;
  if r.solicitante_id <> auth.uid() and not es_compras() then raise exception 'Solo el solicitante confirma la recepción'; end if;
  if r.estado <> 'recibida' then raise exception 'La compra aún no ha sido recibida completamente'; end if;
  if not p_conforme and coalesce(btrim(p_obs), '') = '' then raise exception 'Describa la no conformidad'; end if;
  update requerimientos set estado = 'cerrada', conforme = p_conforme, conformidad_at = now(), conformidad_obs = nullif(btrim(p_obs), '') where id = p_id;
  perform req_evento(p_id, 'cerrada', case when p_conforme then 'Recibido a satisfacción' else 'Recibido NO conforme: ' || btrim(p_obs) end);
end $$;

revoke execute on function req_guardar(bigint, jsonb), req_decidir(bigint, text, text), req_anular(bigint, text), req_cotizar(bigint, jsonb),
  req_emitir_oc(bigint, jsonb), req_recibir(bigint, jsonb), req_conformidad(bigint, boolean, text) from public, anon;
grant execute on function req_guardar(bigint, jsonb), req_decidir(bigint, text, text), req_anular(bigint, text), req_cotizar(bigint, jsonb),
  req_emitir_oc(bigint, jsonb), req_recibir(bigint, jsonb), req_conformidad(bigint, boolean, text) to authenticated;

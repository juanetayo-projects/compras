-- Consecutivo de órdenes de compra: último número usado (editable en Catálogos → Parámetros)
insert into parametros (clave, valor)
select 'oc_ultimo', coalesce(max(numero_oc::bigint), 0)::text from solicitudes where numero_oc ~ '^\d{1,6}$'
on conflict (clave) do nothing;

-- La OC se numera sola con el siguiente consecutivo
create or replace function req_emitir_oc(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare r requerimientos; c cotizaciones; v_sol bigint; v_dias int; v_resumen text; v_envio date; v_acordada date; v_oc text; v_num bigint;
begin
  if not es_compras() then raise exception 'Solo el equipo de compras emite órdenes de compra'; end if;
  select * into r from requerimientos where id = p_id for update;
  if r.estado <> 'en_cotizacion' then raise exception 'Registre primero la cotización'; end if;
  select * into c from cotizaciones where requerimiento_id = p_id;

  -- Siguiente consecutivo (bloquea el parámetro para que dos usuarios no tomen el mismo número)
  select valor::bigint into v_num from parametros where clave = 'oc_ultimo' for update;
  v_num := coalesce(v_num, 0) + 1;
  while exists (select 1 from solicitudes where numero_oc = v_num::text) loop v_num := v_num + 1; end loop;
  update parametros set valor = v_num::text where clave = 'oc_ultimo';
  v_oc := v_num::text;

  v_envio := coalesce(nullif(p->>'fecha_envio_oc', '')::date, (now() at time zone 'America/Bogota')::date);
  select dias_esperados into v_dias from tipos_gestion where nombre = r.urgencia;
  v_acordada := coalesce(nullif(p->>'fecha_entrega_acordada', '')::date, v_envio + coalesce(c.plazo_entrega_dias, v_dias, 0));
  select string_agg(i.cantidad::text || ' ' || i.unidad || ' ' || i.descripcion || coalesce(' (' || i.especificacion || ')', ''), '; ' order by i.orden) into v_resumen
  from requerimiento_items i where i.requerimiento_id = p_id;

  insert into solicitudes (anio, mes_entrega, empresa, sede, proceso, categoria, numero_solicitud, tipo_gestion, tiempo_esperado_dias,
    fecha_solicitud, fecha_pactada_solicitante, numero_oc, valor_compra, proveedor_id, fecha_envio_oc, fecha_entrega_acordada_proveedor,
    resumen_contenido, origen, creado_por, actualizado_por)
  values (extract(year from v_acordada)::int, extract(month from v_acordada)::int, r.empresa, r.sede, r.proceso, r.categoria, r.consecutivo,
    r.urgencia, coalesce(v_dias, 0), (r.fecha at time zone 'America/Bogota')::date,
    coalesce(r.fecha_requerida, (r.fecha at time zone 'America/Bogota')::date + coalesce(v_dias, 0)),
    v_oc, c.valor_total, c.proveedor_id, v_envio, v_acordada, left(v_resumen, 1000), 'app', auth.uid(), auth.uid())
  returning id into v_sol;

  update requerimientos set estado = 'oc_emitida', solicitud_id = v_sol where id = p_id;
  perform req_evento(p_id, 'oc_emitida', 'Orden de compra ' || v_oc || ' emitida; entrega acordada ' || to_char(v_acordada, 'DD/MM/YYYY'));
  return v_sol;
end $$;

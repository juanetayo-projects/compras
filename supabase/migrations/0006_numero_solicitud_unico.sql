-- El N° de solicitud de compra no se puede repetir (pedido del usuario, 2026-11-28).
-- El histórico migrado del Excel trae 135 números repetidos (una misma solicitud con
-- varias OC a distintos proveedores), por eso no se usa un índice único: el disparador
-- valida solo los registros nuevos y los que cambian de número.
create or replace function validar_numero_solicitud() returns trigger
language plpgsql set search_path = public as $$
begin
  new.numero_solicitud := nullif(btrim(new.numero_solicitud), '');
  if new.numero_solicitud is not null
     and (tg_op = 'INSERT' or new.numero_solicitud is distinct from old.numero_solicitud)
     and exists (select 1 from solicitudes s where s.numero_solicitud = new.numero_solicitud and s.id <> coalesce(new.id, -1)) then
    raise exception 'El N° de solicitud de compra % ya está registrado', new.numero_solicitud using errcode = '23505';
  end if;
  return new;
end $$;

create trigger t_numero_solicitud before insert or update of numero_solicitud on solicitudes
for each row execute function validar_numero_solicitud();

create index if not exists solicitudes_numero_idx on solicitudes (numero_solicitud);

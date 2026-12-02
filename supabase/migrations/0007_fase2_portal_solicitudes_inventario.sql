-- Fase 2 · Portal de solicitudes de compra, aprobación, cotización, OC, recepción e inventario
-- Decisiones del usuario (2026-12-01):
--   * todos los colaboradores crean solicitudes (rol "solicitante")
--   * aprueban solo usuarios autorizados, para los procesos que se les asignan
--   * una cotización por solicitud; varios ítems y una sola OC
--   * la recepción alimenta el inventario (entradas, existencias, kardex)
--   * tiempos meta por urgencia configurables (tipos_gestion)

-- ------------------------------------------------------------------ perfiles
alter table perfiles drop constraint if exists perfiles_rol_check;
alter table perfiles add constraint perfiles_rol_check check (rol in ('administrador', 'coordinador', 'auxiliar', 'solicitante'));
alter table perfiles add column if not exists proceso text;
alter table perfiles add column if not exists sede text;
alter table perfiles add column if not exists puede_aprobar boolean not null default false;

create table aprobadores_procesos (
  perfil_id uuid not null references perfiles(id) on delete cascade,
  proceso text not null,
  primary key (perfil_id, proceso)
);

insert into tipos_gestion (nombre, dias_esperados, orden) values ('Emergente', 0, 4) on conflict (nombre) do nothing;

-- ------------------------------------------------------------------ inventario
create table bodegas (
  id bigint generated always as identity primary key,
  nombre text not null unique,
  sede text,
  activo boolean not null default true
);
insert into bodegas (nombre, sede) values ('Almacén general', 'Torre'), ('Farmacia', 'Torre');

create table productos (
  id bigint generated always as identity primary key,
  codigo text not null unique,
  descripcion text not null,
  unidad text not null default 'UNIDAD',
  categoria text,
  stock_minimo numeric(14,2) not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------- solicitudes del portal
create table requerimientos (
  id bigint generated always as identity primary key,
  consecutivo text unique,
  fecha timestamptz not null default now(),
  solicitante_id uuid not null references perfiles(id),
  empresa text not null default 'CAC Santa Bárbara',
  sede text not null,
  proceso text not null,
  categoria text not null,
  urgencia text not null,
  fecha_requerida date,
  justificacion text not null,
  estado text not null default 'pendiente_aprobacion' check (estado in (
    'pendiente_aprobacion', 'devuelta', 'rechazada', 'aprobada', 'en_cotizacion', 'oc_emitida',
    'recibida_parcial', 'recibida', 'cerrada', 'anulada')),
  aprobado_por uuid references perfiles(id) on delete set null,
  aprobado_at timestamptz,
  comprador_id uuid references perfiles(id) on delete set null,
  solicitud_id bigint unique references solicitudes(id) on delete set null,  -- fila del control F-006 (Etapas 1-3)
  conforme boolean,
  conformidad_at timestamptz,
  conformidad_obs text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on requerimientos (estado);
create index on requerimientos (solicitante_id);
create index on requerimientos (proceso);
create trigger t_upd before update on requerimientos for each row execute function tocar_updated_at();

create table requerimiento_items (
  id bigint generated always as identity primary key,
  requerimiento_id bigint not null references requerimientos(id) on delete cascade,
  producto_id bigint references productos(id),
  descripcion text not null,
  cantidad numeric(14,2) not null check (cantidad > 0),
  unidad text not null default 'UNIDAD',
  valor_unitario_estimado numeric(16,2),
  valor_unitario numeric(16,2),           -- valor de la cotización / OC
  cantidad_recibida numeric(14,2) not null default 0,
  orden int not null default 0
);
create index on requerimiento_items (requerimiento_id);

create table cotizaciones (
  id bigint generated always as identity primary key,
  requerimiento_id bigint not null unique references requerimientos(id) on delete cascade,
  proveedor_id bigint not null references proveedores(id),
  fecha date not null default current_date,
  valor_total numeric(16,2) not null default 0,
  plazo_entrega_dias int,
  forma_pago text,
  validez_dias int,
  observaciones text,
  registrado_por uuid references perfiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table requerimiento_eventos (
  id bigint generated always as identity primary key,
  requerimiento_id bigint not null references requerimientos(id) on delete cascade,
  estado text not null,
  comentario text,
  usuario_id uuid references perfiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on requerimiento_eventos (requerimiento_id);

create table recepciones (
  id bigint generated always as identity primary key,
  requerimiento_id bigint not null references requerimientos(id) on delete cascade,
  fecha date not null default current_date,
  bodega_id bigint not null references bodegas(id),
  factura text,
  observaciones text,
  recibido_por uuid references perfiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table movimientos_inventario (
  id bigint generated always as identity primary key,
  fecha timestamptz not null default now(),
  producto_id bigint not null references productos(id),
  bodega_id bigint not null references bodegas(id),
  tipo text not null check (tipo in ('entrada', 'salida', 'ajuste')),
  cantidad numeric(14,2) not null,        -- con signo: entrada +, salida -, ajuste +/-
  costo_unitario numeric(16,2),
  recepcion_id bigint references recepciones(id) on delete set null,
  referencia text,
  observaciones text,
  usuario_id uuid references perfiles(id) on delete set null
);
create index on movimientos_inventario (producto_id, bodega_id);

create or replace view v_existencias with (security_invoker = true) as
select p.id as producto_id, p.codigo, p.descripcion, p.unidad, p.categoria, p.stock_minimo,
       b.id as bodega_id, b.nombre as bodega,
       sum(m.cantidad) as existencia,
       max(m.fecha) as ultimo_movimiento
from movimientos_inventario m
join productos p on p.id = m.producto_id
join bodegas b on b.id = m.bodega_id
group by p.id, b.id;

-- Consecutivo SC-AAAA-0001 por año
create table consecutivos (anio int primary key, ultimo int not null default 0);
create or replace function asignar_consecutivo() returns trigger
language plpgsql security definer set search_path = public as $$
declare a int := extract(year from now() at time zone 'America/Bogota'); n int;
begin
  insert into consecutivos (anio, ultimo) values (a, 1)
  on conflict (anio) do update set ultimo = consecutivos.ultimo + 1
  returning ultimo into n;
  new.consecutivo := 'SC-' || a || '-' || lpad(n::text, 4, '0');
  return new;
end $$;
create trigger t_consecutivo before insert on requerimientos for each row execute function asignar_consecutivo();

-- Compras y Seguimiento a Proveedores — esquema inicial
-- Formato origen: RED-GCS-F-006 Control de Solicitudes de Compra y Seguimiento Proveedor V2
--   Etapa 1 (A:I)  registro de la solicitud de compra
--   Etapa 2 (J:P)  gestión con el proveedor (orden de compra y fechas)
--   Etapa 3 (Q:V)  entrega real al servicio
-- Calificación por OC: hoja "2026 CAC-SEGUIMIENTO PROVEEDORE"
-- Reevaluación semestral y carta: RED-GCS-F-012 / RED-GCS-F-014

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- perfiles
create table perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nombre text not null,
  rol text not null default 'auxiliar'
    check (rol in ('administrador', 'coordinador', 'auxiliar')),
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- -------------------------------------------------------------- catálogos
-- tipo: empresa | sede | proceso | categoria
create table catalogos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('empresa', 'sede', 'proceso', 'categoria')),
  valor text not null,
  orden int not null default 0,
  activo boolean not null default true,
  unique (tipo, valor)
);

-- Tipo de gestión (columna H) y su tiempo esperado de entrega (columna I)
create table tipos_gestion (
  id bigint generated always as identity primary key,
  nombre text not null unique,
  dias_esperados int not null default 0 check (dias_esperados >= 0),
  orden int not null default 0,
  activo boolean not null default true
);

-- ------------------------------------------------------------- proveedores
create table proveedores (
  id bigint generated always as identity primary key,
  nit text not null unique,
  razon_social text not null,
  correo text,
  correo_copia text,
  contacto text,
  telefono text,
  direccion text,
  ciudad text,
  categoria text,
  activo boolean not null default true,
  observaciones text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------- solicitudes
create table solicitudes (
  id bigint generated always as identity primary key,
  -- Etapa 1 · A:I
  anio int not null,
  mes_entrega int not null check (mes_entrega between 1 and 12),
  empresa text not null,
  sede text not null,
  proceso text not null,
  categoria text not null,
  numero_solicitud text,
  tipo_gestion text not null,
  tiempo_esperado_dias int not null default 0,
  -- Etapa 2 · J:P
  fecha_solicitud date,
  fecha_pactada_solicitante date,
  numero_oc text,
  valor_compra numeric(16,2),
  proveedor_id bigint references proveedores(id),
  fecha_envio_oc date,
  -- Etapa 3 · Q:V  (Q y T se calculan)
  fecha_entrega_acordada_proveedor date,
  fecha_entrega_servicio date,
  oportunidad_observaciones text,
  resumen_contenido text,
  -- Columnas de seguimiento adicionales del formato (W:AA)
  observaciones text,
  cierre text,
  factura text,
  prioridad text check (prioridad in ('Alta', 'Media', 'Baja')),
  anulada boolean not null default false,
  -- Calculadas (mismas fórmulas del Excel)
  tiempo_tramite_dias int generated always as (fecha_envio_oc - fecha_solicitud) stored,           -- Q
  tiempo_entrega_solicitante int generated always as (fecha_entrega_servicio - fecha_pactada_solicitante) stored, -- T
  dias_retraso_proveedor int generated always as (fecha_entrega_servicio - fecha_entrega_acordada_proveedor) stored,
  etapa smallint generated always as (
    case
      when fecha_entrega_servicio is not null then 3
      when numero_oc is not null and proveedor_id is not null and fecha_envio_oc is not null then 2
      else 1
    end) stored,
  origen text not null default 'app' check (origen in ('app', 'excel')),
  creado_por uuid references perfiles(id),
  actualizado_por uuid references perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on solicitudes (anio, mes_entrega);
create index on solicitudes (proveedor_id);
create index on solicitudes (numero_oc);
create index on solicitudes (etapa);

-- -------------------------------------------- calificación por orden de compra
-- Pesos (RED-GCS-F-012): 1) 20 % 2) 30 % 3) 30 % 4) 10 % 5) 5 % 6) 5 %
create table evaluaciones (
  id bigint generated always as identity primary key,
  solicitud_id bigint unique references solicitudes(id) on delete set null,
  proveedor_id bigint not null references proveedores(id),
  numero_oc text,
  fecha_acuerdo date,
  fecha_recibido date,
  tiempo_entrega_dias int generated always as (fecha_recibido - fecha_acuerdo) stored,
  numero_factura text,
  valor_factura numeric(16,2),
  tipo_evaluacion text not null default 'Seguimiento',
  c1_cantidades smallint check (c1_cantidades between 1 and 3),
  c2_tiempo smallint check (c2_tiempo between 1 and 3),
  c3_estado smallint check (c3_estado between 1 and 3),
  c4_desabastecimiento smallint check (c4_desabastecimiento between 1 and 3),
  c5_reclamos smallint check (c5_reclamos between 1 and 3),
  c6_efectividad smallint check (c6_efectividad between 1 and 3),
  puntaje numeric(4,2) generated always as (round(
      c1_cantidades * 0.20 + c2_tiempo * 0.30 + c3_estado * 0.30 +
      c4_desabastecimiento * 0.10 + c5_reclamos * 0.05 + c6_efectividad * 0.05, 2)) stored,
  observaciones text,
  origen text not null default 'app' check (origen in ('app', 'excel')),
  creado_por uuid references perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on evaluaciones (proveedor_id);
create index on evaluaciones (fecha_recibido);

-- --------------------------------------- reevaluación semestral (carta F-014)
create table reevaluaciones (
  id bigint generated always as identity primary key,
  proveedor_id bigint not null references proveedores(id),
  anio int not null,
  semestre smallint not null check (semestre in (1, 2)),
  n_evaluaciones int not null default 0,
  c1 numeric(4,2), c2 numeric(4,2), c3 numeric(4,2),
  c4 numeric(4,2), c5 numeric(4,2), c6 numeric(4,2),
  puntaje numeric(4,2),
  categoria text,
  plan_mejora text,
  estado text not null default 'borrador' check (estado in ('borrador', 'enviada')),
  enviado_a text,
  enviado_at timestamptz,
  enviado_por uuid references perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (proveedor_id, anio, semestre)
);

-- Registro de correos enviados
create table envios_correo (
  id bigint generated always as identity primary key,
  reevaluacion_id bigint references reevaluaciones(id) on delete set null,
  destinatarios text not null,
  asunto text not null,
  estado text not null check (estado in ('enviado', 'error')),
  detalle text,
  enviado_por uuid references perfiles(id),
  created_at timestamptz not null default now()
);

-- Firmas y textos de la carta (parametrizables)
create table parametros (
  clave text primary key,
  valor text not null
);

-- ----------------------------------------------------------- utilidades
create or replace function categoria_proveedor(p numeric) returns text
language sql immutable set search_path = public as $$
  select case when p is null then null
              when p >= 2.5 then 'Cumple'
              when p >= 2.0 then 'Debe mejorar'
              else 'No cumple' end
$$;

create or replace function tocar_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

create trigger t_upd before update on proveedores for each row execute function tocar_updated_at();
create trigger t_upd before update on solicitudes for each row execute function tocar_updated_at();
create trigger t_upd before update on evaluaciones for each row execute function tocar_updated_at();
create trigger t_upd before update on reevaluaciones for each row execute function tocar_updated_at();

create or replace function hora_servidor() returns timestamptz
language sql stable set search_path = public as $$ select now() $$;
revoke execute on function hora_servidor() from public;
grant execute on function hora_servidor() to anon, authenticated;

-- Consolidado semestral por proveedor (promedio de las OC calificadas en el semestre)
create or replace view v_consolidado_semestral with (security_invoker = true) as
select e.proveedor_id,
       extract(year from e.fecha_recibido)::int as anio,
       (case when extract(month from e.fecha_recibido) <= 6 then 1 else 2 end)::smallint as semestre,
       count(*)::int as n_evaluaciones,
       round(avg(e.c1_cantidades), 2) as c1,
       round(avg(e.c2_tiempo), 2) as c2,
       round(avg(e.c3_estado), 2) as c3,
       round(avg(e.c4_desabastecimiento), 2) as c4,
       round(avg(e.c5_reclamos), 2) as c5,
       round(avg(e.c6_efectividad), 2) as c6,
       round(avg(e.puntaje), 2) as puntaje,
       categoria_proveedor(round(avg(e.puntaje), 2)) as categoria,
       coalesce(sum(e.valor_factura), 0) as valor_total
from evaluaciones e
where e.puntaje is not null and e.fecha_recibido is not null
group by 1, 2, 3;

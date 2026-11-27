-- Al eliminar un usuario, sus registros conservan la información y la autoría queda vacía
alter table solicitudes drop constraint solicitudes_creado_por_fkey,
  add constraint solicitudes_creado_por_fkey foreign key (creado_por) references perfiles(id) on delete set null;
alter table solicitudes drop constraint solicitudes_actualizado_por_fkey,
  add constraint solicitudes_actualizado_por_fkey foreign key (actualizado_por) references perfiles(id) on delete set null;
alter table evaluaciones drop constraint evaluaciones_creado_por_fkey,
  add constraint evaluaciones_creado_por_fkey foreign key (creado_por) references perfiles(id) on delete set null;
alter table reevaluaciones drop constraint reevaluaciones_enviado_por_fkey,
  add constraint reevaluaciones_enviado_por_fkey foreign key (enviado_por) references perfiles(id) on delete set null;
alter table envios_correo drop constraint envios_correo_enviado_por_fkey,
  add constraint envios_correo_enviado_por_fkey foreign key (enviado_por) references perfiles(id) on delete set null;

create index if not exists evaluaciones_solicitud_idx on evaluaciones (solicitud_id);
create index if not exists reevaluaciones_proveedor_idx on reevaluaciones (proveedor_id);
create index if not exists envios_reev_idx on envios_correo (reevaluacion_id);

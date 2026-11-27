-- Catálogos de la hoja "Validadores" del formato RED-GCS-F-006

insert into tipos_gestion (nombre, dias_esperados, orden) values
  ('Programada', 20, 1), ('Ocasional', 8, 2), ('Urgente', 1, 3);

insert into catalogos (tipo, valor, orden)
select 'empresa', v, o from unnest(array['CAC Santa Bárbara','Gesencro IPS','GE2','Geriater','Biolab','RED Gesencro']) with ordinality t(v, o);

insert into catalogos (tipo, valor, orden)
select 'sede', v, o from unnest(array['Torre','Urgencias','Bizerta','Palmira Santa Rita','Santa Rita 2','Buga 1 La Merced','Buga 2 Ricaurte','Candelaria','Cerrito','Popayán','Buenaventura','Tuluá']) with ordinality t(v, o);

insert into catalogos (tipo, valor, orden)
select 'categoria', v, o from unnest(array['Insumos y/o medicamentos','Servicios','Aseo','Cafeteria','Papeleria','Dotación Personal','Mantenimiento y Repuestos','Adecuaciones Locativas','Dotación Equipos Medicos','Dotación Mobilirio Asistencial','Dotación Mobilirio administrativo','Otros']) with ordinality t(v, o);

insert into catalogos (tipo, valor, orden)
select 'proceso', v, o from unnest(array[
  'CACSB-Servicio farmacéutico','Gestión Mantenimiento','Gestión Administrativa','CACSB-Central de esterilización',
  'CACSB-Gestión Administrativa','Gestión Ambiental','Gestion Tics','Gestión SST','CACSB-Urgencias',
  'Gestión del Conocimiento','Gestión del Talento Humano','CACSB-Cirugía','GES-Gestión de Servicios Asistenciales',
  'CACSB-Imágenes diagnósticas','CACSB-Referencia y contrareferencia','CACSB-Egreso seguro','CACSB-Laboratorio clínico',
  'CACSB-Hospitalización/Hospital día','CACSB-UCI/UCIN','CACSB-Angiografía','CACSB-Rehabilitación','CACSB-Gestión SIAU',
  'CACSB-Comité de infecciones','CACSB-Seguridad del paciente','CACSB-Auditoría concurrencia','Gestión SIAU',
  'Gestión Financiera','Gestión integral de calidad','Control Interno y Gestión de Información',
  'Gestión del Riesgo en Salud','Gestión de Mercadeo y Excelencia Operacional']) with ordinality t(v, o);

insert into parametros (clave, valor) values
  ('firma1_nombre', 'Andrea Salazar'),
  ('firma1_cargo', 'COORDINADORA CADENA DE SUMINISTRO'),
  ('firma2_nombre', 'Erick G. León'),
  ('firma2_cargo', 'LÍDER DE COMPRAS'),
  ('correos_contacto', 'andrea.salazar@cacsantabarbara.co y erick.leon@cacsantabarbara.co'),
  ('correo_remitente', 'notificaciones@cacsantabarbara.co'),
  ('correo_copia', '');

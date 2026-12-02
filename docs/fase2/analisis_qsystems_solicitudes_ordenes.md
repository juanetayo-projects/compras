# Fase 2 · Análisis de QSystems (Solicitudes y Órdenes) y propuesta para la app Compras

Recorrido en **solo lectura** del sistema QSystems (versión 3.2.47) el 1 de diciembre de 2026, con la sesión del usuario. No se creó, modificó ni anuló ningún registro.

---

## 1. Qué hace hoy QSystems

QSystems es un sistema de **mantenimiento y servicios de apoyo** (biomédicos, infraestructura, TIC, logística, compras…). Compras es uno más de sus "tipos de servicio técnico"; el sistema no fue diseñado para el proceso de compras.

### Flujo actual
```
Solicitud (cualquier servicio) ──► "Solicitudes sin generar" ──► se genera una ORDEN ──► Orden pendiente / en trámite ──► Orden terminada ──► Recibido a satisfacción + calificación (QR)
```

### Módulo Solicitudes
| Pantalla | Qué muestra |
|---|---|
| Solicitudes abiertas | Número, estado, órdenes, descripción, equipo, fecha, solicitante, observaciones, documentos |
| Mis solicitudes | Número, tipo de servicio, total de órdenes recibidas, solicitante, entidad, tipo de solicitud |
| Solicitudes sin generar | Número, estado, órdenes, tipo de servicio, solicitante, fecha, usuario, obra encargada, entidad/sede |
| Todas las solicitudes | Número, tipo de servicio, estado (filtro por fechas) |
| Tipo de solicitudes (configuración) | 54 tipos asociados a un tipo de servicio y si requieren equipo |

**Formulario "Crear solicitud"** (imagen compartida): fecha (automática), tipo de servicio técnico, tipo de solicitud, solicitante, N° de contacto, ronda diaria, nombre del personal (automático), entidad, sede, área, equipo fuera de servicio, descripción, observaciones.

### Módulo Órdenes
| Pantalla | Qué muestra |
|---|---|
| Órdenes pendientes (2.955) | Número, prioridad (Alta, Media, Baja, Acuerdo de servicio), origen (Solicitud N° / Cronograma), extensión, descripción, solicitante/usuario, estado, equipo |
| Órdenes terminadas (244) | Número, QR de calificación, imprimir, solicitante/usuario, extensión, recibido a satisfacción, calificaciones, quién recibió |
| Acciones de la barra | Información, filtro, columnas, imprimir, actualizar, gestionar (lápiz), **anular**, Excel |

### Catálogos relacionados con Compras
- **Tipos de servicio de compras (4):** COMPRAS, COMPRAS ADMINISTRATIVAS CACSB, COMPRAS ADMINISTRATIVAS GESENCRO y COMPRAS MEDICAMENTOS E INSUMOS. Los tres últimos están deshabilitados.
- **Tipos de solicitud de COMPRAS (12)** que mezclan dos conceptos distintos:
  - *Qué se compra:* Dispositivos médicos, Dotación, Equipos, Mantenimiento y repuestos, Medicamentos, Mobiliario, Papelería, Otros.
  - *Con qué urgencia:* Programada, Ocasional, Urgente, Emergente.
- **Causas de falla de COMPRAS:** Desabastecimiento; Causas ajenas (paro nacional, clima, derrumbes).

### Cifras observadas
| Indicador (dashboard de QSystems) | Valor |
|---|---|
| Solicitudes sin orden generada (todos los servicios) | **888** |
| Órdenes pendientes (todos los servicios) | **2.955** |
| Órdenes terminadas | 244 |
| Cumplimiento de solicitudes | 28,08 % |
| Cumplimiento de órdenes | 35,83 % |
| Cumplimiento del tiempo configurado | 0,00 % (sin tiempos configurados) |

---

## 2. Diagnóstico frente al proceso de compras

| # | Hallazgo | Efecto |
|---|---|---|
| 1 | Compras comparte formulario con mantenimiento: pide *equipo fuera de servicio*, *ronda diaria* y *obra encargada*, pero no pide **qué se compra, cantidad, valor estimado ni centro de costo**. | La solicitud llega incompleta y compras debe pedir la información por otro medio. |
| 2 | El **tipo de solicitud** mezcla *categoría* y *urgencia* (un pedido "Urgente" pierde la categoría y uno de "Medicamentos" pierde la urgencia). | No se puede medir por categoría ni por oportunidad al mismo tiempo; en el Excel F-006 son dos columnas distintas. |
| 3 | No existe **aprobación** del jefe o de presupuesto antes de comprar ("Preaprobar solicitudes = NO" en todos los servicios). | Se compra sin autorización trazable. |
| 4 | La "orden" de QSystems es una **orden de trabajo**, no una **orden de compra**: no tiene proveedor, NIT, valor, fecha de envío ni fecha acordada de entrega. | Por eso la gestión de compras se lleva aparte en el Excel F-006: hay **doble digitación**. |
| 5 | Sin cotizaciones ni comparación de proveedores. | No queda evidencia de la selección del proveedor (ISO 9001). |
| 6 | La calificación de la orden (QR) la hace el **solicitante sobre el servicio**, no compras sobre el **proveedor** (los 6 criterios del F-012). | No alimenta la reevaluación de proveedores. |
| 7 | 888 solicitudes sin generar y 2.955 órdenes pendientes, sin tiempos de respuesta configurados. | Hay represamiento y el cumplimiento no se puede medir contra una meta. |
| 8 | El solicitante no ve en qué va su pedido (solo *Pendiente / Terminada*). | Hay llamadas y correos de seguimiento. |

---

## 3. Propuesta · Fase 2 en la app Compras

Llevar el **inicio del proceso** (la solicitud del servicio) a la app Compras y conectarlo con lo que ya existe (Etapas 1-3, calificación y reevaluación). La información se registra **una sola vez**.

### Flujo propuesto
```
① Solicitud del servicio ─► ② Aprobación ─► ③ Cotización ─► ④ Orden de compra (Etapa 2 actual) ─► ⑤ Entrega (Etapa 3 actual) ─► ⑥ Recibido a satisfacción ─► ⑦ Calificación del proveedor (actual)
     (solicitante)            (jefe / presupuesto)  (compras)       (compras)                         (compras)                    (solicitante)              (compras)
```

### Módulos nuevos
1. **Portal de solicitudes (para cualquier servicio de la clínica)**
   - Formulario propio de compras: proceso y sede (precargados según el usuario), categoría, **urgencia separada** (Programada, Ocasional, Urgente, Emergente), justificación y **ítems** (descripción, cantidad, unidad, valor estimado, referencia o ficha técnica), adjuntos (cotización sugerida, foto, especificaciones) y fecha requerida.
   - El N° de solicitud lo asigna la app, con consecutivo único.
   - "Mis solicitudes" con una **línea de tiempo** del estado en lenguaje sencillo y aviso por correo en cada cambio.
2. **Bandeja de aprobación** (jefe de área y, según monto, gerencia o presupuesto): aprobar, rechazar con motivo o devolver para ajustes. Topes de aprobación por monto, configurables.
3. **Gestión de compras** (equipo de compras): asignar comprador; registrar **cotizaciones** (proveedor, valor, plazo y forma de pago) y elegir la ganadora con su justificación; generar la **OC**, que crea la Etapa 2 con proveedor, valor y fechas ya diligenciados; registrar entregas parciales o totales.
4. **Recepción a satisfacción** por el solicitante (enlace o botón): conforme o no conforme con observación. Esa respuesta prellena los criterios 1 y 3 de la calificación del proveedor.
5. **Tableros y tiempos (SLA)** por urgencia: tiempo de aprobación, de cotización, de emisión de la OC y de entrega, con semáforo y alertas de vencimiento, más la bandeja de "represadas" por antigüedad.

### Qué mejora frente a QSystems
| Hoy (QSystems + Excel) | Propuesta (app Compras) |
|---|---|
| Formulario de mantenimiento | Formulario de compras con ítems, cantidades y valor estimado |
| Categoría y urgencia mezcladas | Dos campos separados |
| Sin aprobación | Aprobación por niveles y montos |
| Orden de trabajo sin datos de compra | Orden de compra con proveedor, valor y fechas |
| Doble digitación (QSystems + Excel F-006) | Registro único que llena las Etapas 1-3 |
| Calificación del servicio por QR | Recibido a satisfacción + calificación del proveedor (F-012) + carta F-014 |
| Sin tiempos configurados | SLA por urgencia con semáforo y alertas |

---

## 4. Preguntas para decidir antes de construir

1. **¿Quién crea las solicitudes?** ¿Todos los colaboradores de la clínica (con usuario propio en la app) o solo los líderes de proceso?
2. **Aprobación:** ¿quién aprueba (jefe inmediato, director administrativo, gerencia) y a partir de qué montos?
3. **Cotizaciones:** ¿cuántas se exigen y desde qué valor (por ejemplo, 1 para compras menores y 3 para mayores)?
4. **Ítems:** ¿una solicitud puede tener varios ítems y generar varias OC a distintos proveedores? (En el Excel histórico hay solicitudes con varias OC.)
5. **Convivencia con QSystems:** ¿Compras deja de usar QSystems y los otros servicios (mantenimiento, biomédicos, TIC) siguen allí? ¿Hay que migrar las solicitudes de COMPRAS que están pendientes?
6. **Tiempos meta (SLA)** por urgencia: ¿se mantienen Programada 20 días, Ocasional 8 y Urgente 1, y cuál es el de Emergente?
7. **Inventario:** ¿la recepción debe actualizar existencias en almacén o farmacia (otro sistema) o solo registrar la entrega?

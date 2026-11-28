# Prompt para generar el flyer — App «Compras y Seguimiento a Proveedores»

> **Cómo usarlo en ChatGPT:** adjunta las imágenes PNG de esta carpeta (`docs/flyer/`), luego copia y pega todo el bloque **"PROMPT"** de abajo.

---

## PROMPT

Diseña un **flyer informativo vertical (formato A4, 2480 × 3508 px, orientación vertical)** que resuma el uso de una aplicación web institucional. Usa las capturas de pantalla adjuntas como mockups dentro de marcos de laptop o pantalla con bordes redondeados y sombra suave. **No inventes pantallas: usa solo las capturas adjuntas**, y no modifiques el texto que se ve dentro de ellas.

### Identidad visual
- **Institución:** Clínica CAC Santa Bárbara — Proceso de Compras y Suministros.
- **Colores:** azul institucional `#0D2D6B` (principal), azul `#16468E` (degradados), fondo gris azulado claro `#E4E9F3`, blanco para tarjetas, turquesa `#009688` como único acento.
- **Semáforo de proveedores** (solo para la sección de calificación): verde `#00B050` Cumple, amarillo `#FFFF00` Debe mejorar, rojo `#FF0000` No cumple.
- **Estilo:** moderno, limpio, corporativo del sector salud; tarjetas blancas redondeadas con sombra suave; íconos lineales simples; tipografía sans-serif (tipo Segoe UI / Inter); mucho espacio en blanco.

### Estructura del flyer (de arriba hacia abajo)

**1. Encabezado** (franja con degradado azul `#0D2D6B` → `#16468E`)
- Título: **Compras y Seguimiento a Proveedores**
- Subtítulo: *Del pedido a la calificación del proveedor, en una sola app*
- Texto pequeño: Clínica CAC Santa Bárbara · Compras y Suministros
- Imagen: `01_login.png` pequeña a la derecha.

**2. «Una solicitud, tres etapas»** (línea de tiempo horizontal con 3 pasos numerados y flechas)
- **Etapa 1 · Solicitud** (celeste): se registra el proceso, la categoría y el tiempo de gestión (Programada, Ocasional o Urgente).
- **Etapa 2 · Gestión con el proveedor** (violeta): orden de compra, proveedor, valor y fecha de envío de la OC.
- **Etapa 3 · Entrega real** (verde): fecha de entrega al servicio; la app calcula si llegó a tiempo.
- Imágenes: `05_solicitudes.png` y `06_solicitud_formulario_etapas.png`.

**3. «Califica a tus proveedores»** (dos columnas)
- Texto: cada orden de compra entregada se califica con **6 criterios**: cantidades, tiempo de entrega, estado de recepción, desabastecimiento, reclamos y efectividad. La calificación va de 1 a 3, ponderada.
- Mini tabla semáforo: **Cumple 2,50–3,00** (verde) · **Debe mejorar 2,00–2,49** (amarillo) · **No cumple 1,00–1,99** (rojo).
- Imágenes: `11_calificacion_formulario.png` y `12_calificar_por_oc.png`.

**4. «Reevaluación semestral y carta automática»**
- Texto: la app promedia las calificaciones del semestre, genera la carta oficial **RED-GCS-F-014 en PDF** y la envía por correo al proveedor, con un indicador de progreso del envío.
- Imágenes: `14_reevaluacion_semestral.png` y `15_carta_reevaluacion.png`.

**5. «Todo bajo control»** (tablero)
- Tres viñetas cortas con ícono:
  - Indicadores en tiempo real: oportunidad de entrega, cumplimiento de proveedores y tiempo de trámite.
  - Alertas de órdenes de compra con entrega vencida.
  - Exportación a Excel y PDF.
- Imagen principal grande: `02_dashboard.png`. Opcional: `04_dashboard_mapa_calor.png`.

**6. Franja inferior** (azul oscuro `#061536`)
- Tres íconos con texto corto: **Proveedores** (directorio e importación desde Excel) · **Roles** (Administrador, Coordinador, Auxiliar) · **Seguridad** (acceso con usuario y contraseña).
- Llamado a la acción: **Ingresa en: juanetayo-projects.github.io/compras**
- Pie: Clínica CAC Santa Bárbara · Proceso de Compras y Suministros.

### Reglas de texto
- Todo el texto en **español**, con tildes correctas.
- Frases cortas: máximo 2 líneas por bloque y 25 palabras por sección.
- No agregues cifras, datos ni funciones que no estén en este prompt.
- No uses logos de terceros ni marcas de agua.

---

## Imágenes disponibles (en `docs/flyer/`)

| Archivo | Muestra |
|---|---|
| `01_login.png` | Pantalla de ingreso |
| `02_dashboard.png` | Dashboard: tarjetas por etapa e indicadores |
| `03_dashboard_graficos.png` | Tendencia mensual y desempeño de proveedores |
| `04_dashboard_mapa_calor.png` | Mapa de calor por proceso y mes, y OC vencidas |
| `05_solicitudes.png` | Tabla de solicitudes con colores por etapa |
| `06_solicitud_formulario_etapas.png` | Formulario en acordeón (Etapas 1, 2 y 3) |
| `07_solicitud_nueva.png` | Registro de una nueva solicitud |
| `08_proveedores.png` | Directorio de proveedores |
| `09_proveedor_ficha.png` | Ficha del proveedor |
| `10_calificaciones_pendientes.png` | Entregas pendientes de calificar |
| `11_calificacion_formulario.png` | Calificación con los 6 criterios |
| `12_calificar_por_oc.png` | Búsqueda por N° de OC |
| `13_calificaciones_registradas.png` | Historial de calificaciones |
| `14_reevaluacion_semestral.png` | Consolidado semestral por proveedor |
| `15_carta_reevaluacion.png` | Vista previa de la carta F-014 |
| `16_carta_reevaluacion_detalle.png` | Carta: cuadro de categorías y firmas |
| `17_catalogos.png` | Catálogos configurables |
| `18_usuarios.png` | Usuarios y roles |

> **Sugerencia:** si ChatGPT no admite tantas imágenes, adjunta solo las 7 principales: `01`, `02`, `05`, `06`, `11`, `14` y `15`.

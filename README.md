# Compras y Seguimiento a Proveedores — Clínica CAC Santa Bárbara

App web del proceso **Compras y Suministros** que reemplaza el formato Excel
`RED-GCS-F-006 Control de Solicitudes de Compra y Seguimiento Proveedor V2` y
genera la carta `RED-GCS-F-014 Resultado reevaluación del proveedor`.

- **Producción:** https://juanetayo-projects.github.io/compras/
- **Supabase:** proyecto `compras` (`unombbwtuzxgzfydcdja`, us-east-1)
- **Stack:** React 19 + Vite + TypeScript + Tailwind v4 · Supabase (Postgres, Auth, RLS, Edge Functions) · Recharts · ExcelJS + pdfmake · Resend

## Etapas

| Etapa | Columnas del Excel | Qué se registra |
|---|---|---|
| 1 · Solicitud | A:I | Año, mes, empresa, sede, proceso, categoría, N° solicitud, tiempo de gestión, tiempo esperado |
| 2 · Gestión con proveedor | J:P | Fecha de solicitud, fecha pactada con el solicitante, N° OC, valor, proveedor (NIT/razón social), envío de OC |
| 3 · Entrega real | Q:V | Tiempo de trámite (calc.), fecha acordada con el proveedor, entrega al servicio, tiempo de entrega (calc.), observaciones, resumen |
| Calificación por OC | hoja "SEGUIMIENTO PROVEEDORES" | 6 criterios (1–3) ponderados 20/30/30/10/5/5 % |
| Reevaluación semestral | F-012 / F-014 | Promedio de las OC del semestre → Cumple (≥2,50) / Debe mejorar (≥2,00) / No cumple; carta PDF y envío por correo |

La columna `solicitudes.etapa` se calcula en la base: 2 cuando hay N° OC + proveedor + fecha de envío; 3 cuando hay fecha de entrega al servicio.

## Roles

- **administrador:** todo, incluidos usuarios.
- **coordinador:** etapas 1-3, calificación, reevaluación, envío de cartas, catálogos.
- **auxiliar:** etapas 1-3 y proveedores.

## Desarrollo

```bash
npm install
npm run dev          # http://localhost:5196/compras/
npm run build
```

`.env.local` (no se versiona): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

Migraciones en `supabase/migrations/`; Edge Functions `admin-usuarios` y `enviar-reevaluacion`
(esta última requiere el secreto `RESEND_API_KEY` en Vault o en los secrets de Edge Functions).

### Carga inicial desde el Excel

`python -I scripts/migracion/generar_sql.py` genera los SQL de proveedores, solicitudes 2026
(hoja *CAC-CONTROL SOLICITUD COMPRA*) y calificaciones (hoja *2026 CAC-SEGUIMIENTO PROVEEDORE*,
enlazadas por N° de OC con la hoja de control 2026 o con el histórico 2023-2025 de la hoja *Copia*).
Los archivos generados y los Excel no se versionan (información comercial).

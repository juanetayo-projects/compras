"""Genera el SQL de carga inicial desde el formato RED-GCS-F-006 (Excel).

Uso:  python -I scripts/migracion/generar_sql.py
Salida: scripts/migracion/datos_*.sql (gitignored: información comercial de proveedores)

- Proveedores: NIT + razón social de ambas hojas (se deduplica por NIT).
- Solicitudes 2026: hoja "CAC-CONTROL SOLICITUD COMPRA" (fila 7 en adelante),
  con las fórmulas del Excel evaluadas aquí (I, K, R).
- Calificaciones históricas: hoja "2026 CAC-SEGUIMIENTO PROVEEDORE" (fila 9 en
  adelante), solo las filas con los 6 criterios calificados.
"""
import collections
import datetime as dt
import pathlib
import re
import warnings

import openpyxl

warnings.filterwarnings('ignore')
BASE = pathlib.Path(__file__).resolve().parents[2]
XLSX = BASE / 'docs' / '2026_RED-GCS-F-006 Control de Solicitudes de Compra y Seguimiento Proveedor V2.xlsx'
SALIDA = BASE / 'scripts' / 'migracion'

MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
         'septiembre', 'octubre', 'noviembre', 'diciembre']
DIAS_TIPO = {'Programada': 20, 'Ocasional': 8}


def q(v):
    """Literal SQL"""
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, (dt.date, dt.datetime)):
        return f"'{v.strftime('%Y-%m-%d')}'::date"
    s = str(v).replace("'", "''")
    return f"'{s}'"


def texto(v):
    if v is None:
        return None
    s = str(v).strip()
    if not s or s in ('#N/A', 'None'):
        return None
    return s


def fecha(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    return None


def numero(v):
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        limpio = re.sub(r'[^\d,.-]', '', v).replace('.', '').replace(',', '.')
        try:
            return float(limpio)
        except ValueError:
            return None
    return None


def nit_normalizado(v):
    if v is None:
        return None
    if isinstance(v, float):
        v = int(v)
    s = re.sub(r'\s', '', str(v))
    s = re.sub(r'-\d$', '', s)  # dígito de verificación
    s = re.sub(r'[^\dA-Za-z]', '', s)
    return s or None


def fecha_desde_formula(celda_formula, base, fila):
    """'=J7+15' → base + 15; fecha fija → la fecha"""
    f = fecha(celda_formula)
    if f:
        return f
    if isinstance(celda_formula, str) and celda_formula.startswith('='):
        m = re.search(r'\+(\d+)\s*$', celda_formula)
        if m and base:
            return base + dt.timedelta(days=int(m.group(1)))
    return None


wb = openpyxl.load_workbook(XLSX)

# ---------------------------------------------------------------- proveedores
nombres_por_nit = collections.defaultdict(collections.Counter)
ctrl = wb['CAC-CONTROL SOLICITUD COMPRA']
seg = wb['2026 CAC-SEGUIMIENTO PROVEEDORE']
ULT_CTRL = max(r for r in range(7, ctrl.max_row + 1) if ctrl[f'A{r}'].value is not None)
ULT_SEG = max(r for r in range(9, seg.max_row + 1) if seg[f'C{r}'].value is not None)

for r in range(7, ULT_CTRL + 1):
    nit, nom = nit_normalizado(ctrl[f'N{r}'].value), texto(ctrl[f'O{r}'].value)
    if nit and nom:
        nombres_por_nit[nit][nom] += 1
nit_por_nombre = {}
def es_formula(v):
    return isinstance(v, str) and v.startswith('=')


for r in range(9, ULT_SEG + 1):
    if es_formula(seg[f'B{r}'].value):
        continue  # filas con BUSCARV a la hoja de control: el proveedor sale de la solicitud
    nit, nom = nit_normalizado(seg[f'B{r}'].value), texto(seg[f'C{r}'].value)
    if nit and nom:
        nombres_por_nit[nit][nom] += 1
for nit, c in nombres_por_nit.items():
    for nom in c:
        nit_por_nombre.setdefault(nom.upper(), nit)

sin_nit = 0


def nit_de(nit_raw, nombre):
    global sin_nit
    nit = nit_normalizado(nit_raw)
    if nit:
        return nit
    if nombre and nombre.upper() in nit_por_nombre:
        return nit_por_nombre[nombre.upper()]
    if nombre:
        sin_nit += 1
        nit = 'SIN-NIT-' + re.sub(r'[^A-Z0-9]', '', nombre.upper())[:20]
        nombres_por_nit[nit][nombre] += 1
        nit_por_nombre[nombre.upper()] = nit
        return nit
    return None


# ----------------------------------------------------------------- solicitudes
solicitudes = []
for r in range(7, ULT_CTRL + 1):
    g = lambda c: ctrl[f'{c}{r}'].value  # noqa: E731
    mes_txt = (texto(g('B')) or '').lower()
    mes = MESES.index(mes_txt) + 1 if mes_txt in MESES else None
    j = fecha(g('J'))
    p = fecha(g('P'))
    if mes is None:
        mes = j.month if j else 1
    empresa = texto(g('C'))
    if empresa not in ('CAC Santa Bárbara', 'GE2', 'Gesencro IPS', 'Geriater', 'Biolab', 'RED Gesencro'):
        empresa = 'CAC Santa Bárbara'
    tipo = texto(g('H')) or 'Programada'
    i_val = g('I')
    tiempo = i_val if isinstance(i_val, int) else DIAS_TIPO.get(tipo, 0)
    nombre_prov = texto(g('O'))
    nit = nit_de(g('N'), nombre_prov)
    prioridad = texto(g('AA'))
    solicitudes.append({
        'anio': g('A') if isinstance(g('A'), int) else 2026,
        'mes_entrega': mes,
        'empresa': empresa,
        'sede': texto(g('D')) or 'Torre',
        'proceso': texto(g('E')) or 'Gestión Administrativa',
        'categoria': texto(g('F')) or 'Otros',
        'numero_solicitud': texto(g('G')),
        'tipo_gestion': tipo,
        'tiempo_esperado_dias': tiempo,
        'fecha_solicitud': j,
        'fecha_pactada_solicitante': fecha_desde_formula(g('K'), j, r),
        'numero_oc': texto(g('L')),
        'valor_compra': numero(g('M')),
        '_nit': nit,
        'fecha_envio_oc': p,
        'fecha_entrega_acordada_proveedor': fecha_desde_formula(g('R'), p, r),
        'fecha_entrega_servicio': fecha(g('S')),
        'oportunidad_observaciones': texto(g('U')),
        'resumen_contenido': texto(g('V')),
        'observaciones': texto(g('W')),
        'cierre': texto(g('Y')),
        'factura': texto(g('Z')),
        'prioridad': prioridad if prioridad in ('Alta', 'Media', 'Baja') else None,
        'origen': 'excel',
    })

# --------------------------------------------------------------- evaluaciones
evaluaciones, sin_calificar, sin_oc = [], 0, 0
# Primera solicitud por N° de OC (igual que BUSCARV en el Excel)
por_oc = {}
for s_ in solicitudes:
    if s_['numero_oc'] and s_['numero_oc'] not in por_oc:
        por_oc[s_['numero_oc']] = s_
# Histórico 2023-2025 (hoja "Copia de CAC-CONTROL SOLICITUD"), valores calculados por Excel.
# Si una OC se repite entre años se toma la del año más reciente.
wb_val = openpyxl.load_workbook(XLSX, data_only=True)
cp = wb_val['Copia de CAC-CONTROL SOLICITUD ']
por_oc_hist = {}
for r in range(7, cp.max_row + 1):
    oc = texto(cp[f'L{r}'].value)
    nom = texto(cp[f'O{r}'].value)
    nit = nit_normalizado(cp[f'N{r}'].value)
    if not oc or not nit or not nom:
        continue
    anio = cp[f'A{r}'].value if isinstance(cp[f'A{r}'].value, int) else 0
    previo = por_oc_hist.get(oc)
    if previo and previo['_anio'] > anio:
        continue
    nombres_por_nit[nit][nom] += 1
    por_oc_hist[oc] = {'_anio': anio, '_nit': nit,
                       'fecha_entrega_acordada_proveedor': fecha(cp[f'R{r}'].value),
                       'fecha_entrega_servicio': fecha(cp[f'S{r}'].value),
                       'valor_compra': numero(cp[f'M{r}'].value)}

for r in range(9, ULT_SEG + 1):
    g = lambda c: seg[f'{c}{r}'].value  # noqa: E731
    crit = [g(c) for c in 'JKLMNO']
    if not all(isinstance(x, (int, float)) and 1 <= x <= 3 for x in crit):
        sin_calificar += 1
        continue
    obs = ' · '.join(x for x in (texto(g('P')), texto(g('Q'))) if x)
    base = {
        'numero_oc': texto(g('A')),
        'numero_factura': texto(g('G')),
        'tipo_evaluacion': texto(g('I')) or 'Seguimiento',
        'c1_cantidades': int(crit[0]), 'c2_tiempo': int(crit[1]), 'c3_estado': int(crit[2]),
        'c4_desabastecimiento': int(crit[3]), 'c5_reclamos': int(crit[4]), 'c6_efectividad': int(crit[5]),
        'observaciones': obs or None,
        'origen': 'excel',
    }
    if es_formula(g('B')):
        sol = por_oc.get(base['numero_oc']) or por_oc_hist.get(base['numero_oc'])
        if not sol or not sol['_nit']:
            sin_oc += 1
            continue
        base.update({
            '_nit': sol['_nit'],
            'fecha_acuerdo': sol['fecha_entrega_acordada_proveedor'],
            'fecha_recibido': sol['fecha_entrega_servicio'] or sol['fecha_entrega_acordada_proveedor'],
            'valor_factura': sol['valor_compra'],
        })
    else:
        nit = nit_de(g('B'), texto(g('C')))
        if not nit:
            sin_calificar += 1
            continue
        base.update({
            '_nit': nit,
            'fecha_acuerdo': fecha(g('D')),
            'fecha_recibido': fecha(g('E')) or fecha(g('D')),
            'valor_factura': numero(g('H')),
        })
    # mismo orden de columnas en todas las filas
    evaluaciones.append({k: base[k] for k in (
        '_nit', 'numero_oc', 'fecha_acuerdo', 'fecha_recibido', 'numero_factura', 'valor_factura',
        'tipo_evaluacion', 'c1_cantidades', 'c2_tiempo', 'c3_estado', 'c4_desabastecimiento',
        'c5_reclamos', 'c6_efectividad', 'observaciones', 'origen')})

# ------------------------------------------------------------------ escribir
prov_sql = ['insert into proveedores (nit, razon_social) values']
filas = []
for nit, c in sorted(nombres_por_nit.items()):
    nombre = c.most_common(1)[0][0]
    filas.append(f'  ({q(nit)}, {q(nombre)})')
prov_sql.append(',\n'.join(filas) + '\non conflict (nit) do nothing;')
(SALIDA / 'datos_1_proveedores.sql').write_text('\n'.join(prov_sql), encoding='utf-8')


def escribir(nombre, tabla, registros, tam=600):
    for n, i in enumerate(range(0, len(registros), tam), 1):
        lote = registros[i:i + tam]
        cols = [k for k in lote[0] if not k.startswith('_')]
        vals = []
        for reg in lote:
            vals.append('(' + ', '.join([q(reg[k]) for k in cols] + [q(reg['_nit'])]) + ')')
        sql = (f'insert into {tabla} ({", ".join(cols)}, proveedor_id)\n'
               f'select {", ".join("v." + c for c in cols)}, p.id\n'
               f'from (values\n' + ',\n'.join(vals) + f'\n) as v({", ".join(cols)}, nit)\n'
               f'left join proveedores p on p.nit = v.nit;\n')
        # Tipos explícitos para que Postgres no infiera text en las fechas/números
        (SALIDA / f'{nombre}_{n}.sql').write_text(sql, encoding='utf-8')


escribir('datos_2_solicitudes', 'solicitudes', solicitudes)
escribir('datos_3_evaluaciones', 'evaluaciones', evaluaciones, 800)

print(f'proveedores={len(nombres_por_nit)} (sin NIT resueltos por nombre/creados={sin_nit})')
print(f'solicitudes={len(solicitudes)} evaluaciones={len(evaluaciones)} omitidas_sin_calificar={sin_calificar} oc_no_encontrada={sin_oc}')

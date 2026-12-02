import { useCallback, useEffect, useMemo, useState } from 'react'
import { Boxes, Package, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Plus, Search, FileSpreadsheet, Pencil, SlidersHorizontal } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAlert } from '../lib/alerts'
import { useAuth } from '../hooks/useAuth'
import { esAdmin } from '../lib/authContext'
import { leerTodo, useCatalogos } from '../hooks/useCatalogos'
import { numero } from '../lib/formato'
import { exportarExcel } from '../lib/exportar'
import { UNIDADES, errorRpc } from '../lib/fase2'
import {
  Badge, Boton, CLASE_CAMPO, Campo, ConLateral, ContadorCircular, FilasEstado, FilterBar, Modal, PageHeader, Paginador, PanelIndicadores, SelectBuscable, TableHead, TableShell, Tabs, filaZebra,
} from '../components/ui'

type Producto = { id: number; codigo: string; descripcion: string; unidad: string; categoria: string | null; stock_minimo: number; activo: boolean }
type Existencia = { producto_id: number; codigo: string; descripcion: string; unidad: string; categoria: string | null; stock_minimo: number; bodega_id: number; bodega: string; existencia: number; ultimo_movimiento: string }
type Movimiento = { id: number; fecha: string; tipo: 'entrada' | 'salida' | 'ajuste'; cantidad: number; costo_unitario: number | null; referencia: string | null; observaciones: string | null
  producto: { codigo: string; descripcion: string; unidad: string } | null; bodega: { nombre: string } | null; usuario: { nombre: string } | null }
type Vista = 'existencias' | 'productos' | 'movimientos'
const POR_PAGINA = 50
const fh = (v: string) => new Date(v).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })

export default function Inventario() {
  const { categoria } = useCatalogos()
  const { perfil } = useAuth()
  const { notify, confirm } = useAlert()
  const [vista, setVista] = useState<Vista>('existencias')
  const [productos, setProductos] = useState<Producto[]>([])
  const [exist, setExist] = useState<Existencia[]>([])
  const [movs, setMovs] = useState<Movimiento[]>([])
  const [bodegas, setBodegas] = useState<{ id: number; nombre: string }[]>([])
  const [cargando, setCargando] = useState(true)
  const [f, setF] = useState({ texto: '', bodega: '', alerta: false })
  const [pagina, setPagina] = useState(1)
  const [prod, setProd] = useState<Partial<Producto> | null>(null)
  const [mov, setMov] = useState<{ producto_id: string; bodega_id: string; tipo: 'salida' | 'ajuste'; cantidad: string; observaciones: string } | null>(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const [p, e, m, b] = await Promise.all([
        leerTodo<Producto>((a, z) => supabase.from('productos').select('*').order('descripcion').range(a, z)),
        leerTodo<Existencia>((a, z) => supabase.from('v_existencias').select('*').order('descripcion').range(a, z)),
        leerTodo<Movimiento>((a, z) => supabase.from('movimientos_inventario').select('*, producto:productos(codigo, descripcion, unidad), bodega:bodegas(nombre), usuario:perfiles(nombre)').order('fecha', { ascending: false }).range(a, z)),
        supabase.from('bodegas').select('id, nombre').eq('activo', true).order('nombre'),
      ])
      setProductos(p); setExist(e); setMovs(m); setBodegas(b.data ?? [])
    } catch (err) { notify(`No se pudo cargar el inventario: ${(err as Error).message}`, 'error') }
    finally { setCargando(false) }
  }, [notify])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setPagina(1) }, [vista, f])

  const t = f.texto.trim().toLowerCase()
  const coincide = (codigo?: string, desc?: string) => !t || `${codigo ?? ''} ${desc ?? ''}`.toLowerCase().includes(t)
  const bajoMinimo = (e: Existencia) => Number(e.stock_minimo) > 0 && Number(e.existencia) < Number(e.stock_minimo)
  const existV = exist.filter((e) => coincide(e.codigo, e.descripcion) && (!f.bodega || String(e.bodega_id) === f.bodega) && (!f.alerta || bajoMinimo(e)))
  const prodV = productos.filter((p) => coincide(p.codigo, p.descripcion))
  const movV = movs.filter((m) => coincide(m.producto?.codigo, m.producto?.descripcion) && (!f.bodega || m.bodega?.nombre === bodegas.find((b) => String(b.id) === f.bodega)?.nombre))
  const opcionesProd = useMemo(() => productos.filter((p) => p.activo).map((p) => ({ value: String(p.id), label: p.descripcion, detalle: p.codigo })), [productos])
  const lista = vista === 'existencias' ? existV : vista === 'productos' ? prodV : movV
  const hoy = new Date().toISOString().slice(0, 7)

  async function guardarProducto() {
    if (!prod) return
    if (!prod.codigo?.trim() || !prod.descripcion?.trim()) return notify('Código y descripción son obligatorios.', 'warning')
    const datos = { codigo: prod.codigo.trim().toUpperCase(), descripcion: prod.descripcion.trim().toUpperCase(), unidad: prod.unidad || 'UNIDAD', categoria: prod.categoria || null, stock_minimo: Number(prod.stock_minimo) || 0, activo: prod.activo ?? true }
    const res = prod.id ? await supabase.from('productos').update(datos).eq('id', prod.id) : await supabase.from('productos').insert(datos)
    if (res.error) return notify(res.error.code === '23505' ? 'Ya existe un producto con ese código.' : errorRpc(res.error), 'error')
    notify('Producto guardado.', 'success'); setProd(null); cargar()
  }
  async function eliminarProducto(p: Producto) {
    const ok = await confirm(`¿Eliminar el producto ${p.codigo}? Si tiene movimientos no se podrá eliminar; márquelo como inactivo.`, { titulo: 'Eliminar producto', variante: 'peligro', textoConfirmar: 'Eliminar' })
    if (!ok) return
    const { error } = await supabase.from('productos').delete().eq('id', p.id)
    if (error) return notify('No se pudo eliminar: el producto tiene movimientos o solicitudes. Márquelo como inactivo.', 'error')
    notify('Producto eliminado.', 'success'); setProd(null); cargar()
  }
  async function guardarMovimiento() {
    if (!mov) return
    const cant = Number(mov.cantidad)
    if (!mov.producto_id || !mov.bodega_id || !cant) return notify('Seleccione producto, bodega y cantidad.', 'warning')
    if (mov.tipo === 'salida' && cant <= 0) return notify('La salida debe ser una cantidad positiva.', 'warning')
    const actual = Number(exist.find((e) => String(e.producto_id) === mov.producto_id && String(e.bodega_id) === mov.bodega_id)?.existencia ?? 0)
    const delta = mov.tipo === 'salida' ? -Math.abs(cant) : cant
    if (actual + delta < 0) return notify(`No hay existencia suficiente: hay ${numero(actual, 2)} en esa bodega.`, 'warning')
    if (!mov.observaciones.trim()) return notify('Indique el destino o motivo del movimiento.', 'warning')
    const { error } = await supabase.from('movimientos_inventario').insert({ producto_id: Number(mov.producto_id), bodega_id: Number(mov.bodega_id), tipo: mov.tipo, cantidad: delta, observaciones: mov.observaciones.trim(), usuario_id: perfil?.id })
    if (error) return notify(errorRpc(error), 'error')
    notify(mov.tipo === 'salida' ? 'Salida registrada.' : 'Ajuste registrado.', 'success'); setMov(null); cargar()
  }

  return (
    <div>
      <PageHeader titulo="Inventario" subtitulo="Existencias por bodega alimentadas por la recepción de compras; salidas y ajustes de almacén"
        contador={<ContadorCircular valor={lista.length} etiqueta={vista === 'existencias' ? 'existencias' : vista === 'productos' ? 'productos' : 'movimientos'} />}
        acciones={<>
          <Boton variante="secundario" onClick={() => vista === 'existencias'
            ? exportarExcel(`existencias_${hoy}`, 'Existencias de inventario', f.bodega ? `Bodega ${bodegas.find((b) => String(b.id) === f.bodega)?.nombre}` : 'Todas las bodegas',
              [{ header: 'Código', key: 'codigo', width: 14 }, { header: 'Producto', key: 'descripcion', width: 44 }, { header: 'Unidad', key: 'unidad', width: 10 }, { header: 'Bodega', key: 'bodega', width: 18 },
                { header: 'Existencia', key: 'existencia', width: 12, tipo: 'numero' }, { header: 'Stock mínimo', key: 'stock_minimo', width: 12, tipo: 'numero' }], existV as unknown as Record<string, unknown>[])
            : vista === 'movimientos'
              ? exportarExcel(`kardex_${hoy}`, 'Kardex de inventario', 'Movimientos de entrada, salida y ajuste',
                [{ header: 'Fecha', key: 'f', width: 16 }, { header: 'Tipo', key: 'tipo', width: 10 }, { header: 'Código', key: 'cod', width: 14 }, { header: 'Producto', key: 'desc', width: 40 },
                  { header: 'Bodega', key: 'bod', width: 16 }, { header: 'Cantidad', key: 'cantidad', width: 11, tipo: 'numero' }, { header: 'Costo unitario', key: 'costo_unitario', width: 14, tipo: 'moneda' },
                  { header: 'Referencia', key: 'referencia', width: 26 }, { header: 'Observaciones', key: 'observaciones', width: 30 }, { header: 'Usuario', key: 'usr', width: 24 }],
                movV.map((m) => ({ ...m, f: fh(m.fecha), cod: m.producto?.codigo, desc: m.producto?.descripcion, bod: m.bodega?.nombre, usr: m.usuario?.nombre })))
              : exportarExcel('productos_inventario', 'Catálogo de productos', 'Inventario', [{ header: 'Código', key: 'codigo', width: 14 }, { header: 'Descripción', key: 'descripcion', width: 44 },
                { header: 'Unidad', key: 'unidad', width: 10 }, { header: 'Categoría', key: 'categoria', width: 24 }, { header: 'Stock mínimo', key: 'stock_minimo', width: 12, tipo: 'numero' }], prodV as unknown as Record<string, unknown>[])}>
            <FileSpreadsheet size={15} /> Excel
          </Boton>
          <Boton variante="secundario" onClick={() => setMov({ producto_id: '', bodega_id: String(bodegas[0]?.id ?? ''), tipo: 'salida', cantidad: '', observaciones: '' })}><ArrowUpFromLine size={15} /> Salida / ajuste</Boton>
          <Boton onClick={() => setProd({ unidad: 'UNIDAD', stock_minimo: 0, activo: true })}><Plus size={15} /> Nuevo producto</Boton>
        </>} />

      <Tabs value={vista} onChange={setVista} tabs={[{ value: 'existencias', label: 'Existencias' }, { value: 'productos', label: 'Productos' }, { value: 'movimientos', label: 'Kardex (movimientos)' }]} />

      <ConLateral lateral={
        <PanelIndicadores titulo="Inventario" items={[
          { label: 'Productos activos', value: productos.filter((p) => p.activo).length, tono: 'blue', icono: Package, onClick: () => setVista('productos'), activo: vista === 'productos' },
          { label: 'Con existencia', value: exist.filter((e) => Number(e.existencia) > 0).length, hint: 'Producto × bodega', tono: 'green', icono: Boxes, onClick: () => { setVista('existencias'); setF({ ...f, alerta: false }) }, activo: vista === 'existencias' && !f.alerta },
          { label: 'Bajo stock mínimo', value: exist.filter(bajoMinimo).length, tono: 'red', icono: AlertTriangle, onClick: () => { setVista('existencias'); setF({ ...f, alerta: !f.alerta }) }, activo: f.alerta },
          { label: 'Entradas del mes', value: movs.filter((m) => m.tipo === 'entrada' && m.fecha.startsWith(hoy)).length, tono: 'teal', icono: ArrowDownToLine, onClick: () => setVista('movimientos') },
          { label: 'Salidas del mes', value: movs.filter((m) => m.tipo === 'salida' && m.fecha.startsWith(hoy)).length, tono: 'amber', icono: ArrowUpFromLine, onClick: () => setVista('movimientos') },
        ]} />
      }>
        <FilterBar onLimpiar={() => setF({ texto: '', bodega: '', alerta: false })}>
          <div className="relative" style={{ flexGrow: 2 }}>
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${CLASE_CAMPO} pl-8`} placeholder="Código o descripción del producto…" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
          </div>
          {vista !== 'productos' && <select className={CLASE_CAMPO} value={f.bodega} onChange={(e) => setF({ ...f, bodega: e.target.value })}><option value="">Todas las bodegas</option>{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select>}
        </FilterBar>

        {vista === 'existencias' && (
          <TableShell>
            <TableHead><th>Código</th><th>Producto</th><th>Bodega</th><th className="text-right">Existencia</th><th className="text-right">Mínimo</th><th>Último movimiento</th></TableHead>
            <tbody><FilasEstado cargando={cargando} vacio={!existV.length} columnas={6} textoVacio="Sin existencias: se cargan al registrar la recepción de una compra">
              {existV.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((e, i) => (
                <tr key={`${e.producto_id}-${e.bodega_id}`} className={filaZebra(i)}>
                  <td className="px-3 py-2 font-mono text-xs">{e.codigo}</td><td className="px-3 py-2">{e.descripcion}</td><td className="px-3 py-2 text-xs">{e.bodega}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{numero(Number(e.existencia), Number(e.existencia) % 1 ? 2 : 0)} <span className="text-xs font-normal text-slate-400">{e.unidad}</span></td>
                  <td className="px-3 py-2 text-right tabular-nums">{bajoMinimo(e) ? <Badge className="bg-rose-50 text-rose-700 border-rose-200">{numero(Number(e.stock_minimo))}</Badge> : <span className="text-xs text-slate-400">{numero(Number(e.stock_minimo))}</span>}</td>
                  <td className="px-3 py-2 text-xs">{fh(e.ultimo_movimiento)}</td>
                </tr>
              ))}
            </FilasEstado></tbody>
          </TableShell>
        )}
        {vista === 'productos' && (
          <TableShell>
            <TableHead><th>Código</th><th>Descripción</th><th>Unidad</th><th>Categoría</th><th className="text-right">Stock mínimo</th><th>Estado</th><th /></TableHead>
            <tbody><FilasEstado cargando={cargando} vacio={!prodV.length} columnas={7} textoVacio="Sin productos: créelos aquí o desde la recepción de una compra">
              {prodV.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((p, i) => (
                <tr key={p.id} className={filaZebra(i, true)} onClick={() => setProd(p)}>
                  <td className="px-3 py-2 font-mono text-xs">{p.codigo}</td><td className="px-3 py-2">{p.descripcion}</td><td className="px-3 py-2 text-xs">{p.unidad}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{p.categoria ?? '—'}</td><td className="px-3 py-2 text-right tabular-nums">{numero(Number(p.stock_minimo))}</td>
                  <td className="px-3 py-2">{p.activo ? <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">Activo</Badge> : <Badge className="bg-slate-100 text-slate-500 border-slate-200">Inactivo</Badge>}</td>
                  <td className="px-3 py-2 text-right"><Pencil size={14} className="inline text-slate-400" /></td>
                </tr>
              ))}
            </FilasEstado></tbody>
          </TableShell>
        )}
        {vista === 'movimientos' && (
          <TableShell>
            <TableHead><th>Fecha</th><th>Tipo</th><th>Producto</th><th>Bodega</th><th className="text-right">Cantidad</th><th>Referencia · observación</th><th>Usuario</th></TableHead>
            <tbody><FilasEstado cargando={cargando} vacio={!movV.length} columnas={7}>
              {movV.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((m, i) => (
                <tr key={m.id} className={filaZebra(i)}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{fh(m.fecha)}</td>
                  <td className="px-3 py-2"><Badge className={m.tipo === 'entrada' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : m.tipo === 'salida' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-sky-50 text-sky-700 border-sky-200'}>{m.tipo}</Badge></td>
                  <td className="max-w-[260px] px-3 py-2"><div className="truncate">{m.producto?.descripcion}</div><div className="font-mono text-[11px] text-slate-400">{m.producto?.codigo}</div></td>
                  <td className="px-3 py-2 text-xs">{m.bodega?.nombre}</td>
                  <td className={`px-3 py-2 text-right font-semibold tabular-nums ${Number(m.cantidad) < 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{Number(m.cantidad) > 0 ? '+' : ''}{numero(Number(m.cantidad), Number(m.cantidad) % 1 ? 2 : 0)}</td>
                  <td className="max-w-[240px] px-3 py-2 text-xs"><div className="truncate">{m.referencia ?? ''}</div><div className="truncate text-slate-500">{m.observaciones ?? ''}</div></td>
                  <td className="px-3 py-2 text-xs text-slate-600">{m.usuario?.nombre ?? '—'}</td>
                </tr>
              ))}
            </FilasEstado></tbody>
          </TableShell>
        )}
        <Paginador pagina={pagina} total={lista.length} porPagina={POR_PAGINA} onCambiar={setPagina} />
      </ConLateral>

      <Modal open={!!prod} onClose={() => setProd(null)} titulo={prod?.id ? `Producto ${prod.codigo}` : 'Nuevo producto'} ancho="max-w-2xl"
        pie={<>
          {prod?.id && esAdmin(perfil) && <Boton variante="fantasma" className="mr-auto text-rose-600 hover:bg-rose-50" onClick={() => eliminarProducto(prod as Producto)}>Eliminar</Boton>}
          <Boton variante="secundario" onClick={() => setProd(null)}>Cancelar</Boton><Boton onClick={guardarProducto}>Guardar</Boton>
        </>}>
        {prod && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Campo etiqueta="Código" requerido><input className={CLASE_CAMPO} value={prod.codigo ?? ''} onChange={(e) => setProd({ ...prod, codigo: e.target.value })} /></Campo>
            <Campo etiqueta="Unidad"><select className={CLASE_CAMPO} value={prod.unidad ?? 'UNIDAD'} onChange={(e) => setProd({ ...prod, unidad: e.target.value })}>{[...new Set([...UNIDADES, prod.unidad ?? 'UNIDAD'])].map((u) => <option key={u}>{u}</option>)}</select></Campo>
            <Campo etiqueta="Descripción" requerido ancho><input className={CLASE_CAMPO} value={prod.descripcion ?? ''} onChange={(e) => setProd({ ...prod, descripcion: e.target.value })} /></Campo>
            <Campo etiqueta="Categoría"><select className={CLASE_CAMPO} value={prod.categoria ?? ''} onChange={(e) => setProd({ ...prod, categoria: e.target.value })}><option value="">—</option>{categoria.map((c) => <option key={c}>{c}</option>)}</select></Campo>
            <Campo etiqueta="Stock mínimo" ayuda="Alerta cuando la existencia baja de este valor"><input type="number" min={0} className={CLASE_CAMPO} value={prod.stock_minimo ?? 0} onChange={(e) => setProd({ ...prod, stock_minimo: Number(e.target.value) })} /></Campo>
            <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={prod.activo ?? true} onChange={(e) => setProd({ ...prod, activo: e.target.checked })} /> Producto activo</label>
          </div>
        )}
      </Modal>

      <Modal open={!!mov} onClose={() => setMov(null)} titulo="Registrar salida o ajuste de inventario" ancho="max-w-2xl"
        pie={<><Boton variante="secundario" onClick={() => setMov(null)}>Cancelar</Boton><Boton onClick={guardarMovimiento}><SlidersHorizontal size={15} /> Registrar</Boton></>}>
        {mov && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-600">Producto <span className="text-rose-500">*</span></span>
              <SelectBuscable value={mov.producto_id} onChange={(v) => setMov({ ...mov, producto_id: v })} options={opcionesProd} placeholder="Buscar producto…" /></div>
            <Campo etiqueta="Bodega" requerido><select className={CLASE_CAMPO} value={mov.bodega_id} onChange={(e) => setMov({ ...mov, bodega_id: e.target.value })}>{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select></Campo>
            <Campo etiqueta="Tipo"><select className={CLASE_CAMPO} value={mov.tipo} onChange={(e) => setMov({ ...mov, tipo: e.target.value as 'salida' | 'ajuste' })}><option value="salida">Salida (entrega a un servicio / consumo)</option><option value="ajuste">Ajuste (+/-) por conteo físico</option></select></Campo>
            <Campo etiqueta={mov.tipo === 'salida' ? 'Cantidad que sale' : 'Cantidad (+ suma, − resta)'} requerido
              ayuda={`Existencia actual: ${numero(Number(exist.find((e) => String(e.producto_id) === mov.producto_id && String(e.bodega_id) === mov.bodega_id)?.existencia ?? 0), 2)}`}>
              <input type="number" step="any" className={CLASE_CAMPO} value={mov.cantidad} onChange={(e) => setMov({ ...mov, cantidad: e.target.value })} /></Campo>
            <Campo etiqueta="Destino / motivo" requerido><input className={CLASE_CAMPO} placeholder="Ej. entrega a UCI, conteo físico…" value={mov.observaciones} onChange={(e) => setMov({ ...mov, observaciones: e.target.value })} /></Campo>
          </div>
        )}
      </Modal>
    </div>
  )
}

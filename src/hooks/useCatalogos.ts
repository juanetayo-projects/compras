import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export type TipoCatalogo = 'empresa' | 'sede' | 'proceso' | 'categoria'
export type ItemCatalogo = { id: number; tipo: TipoCatalogo; valor: string; orden: number; activo: boolean }
export type TipoGestion = { id: number; nombre: string; dias_esperados: number; orden: number; activo: boolean }
export type Proveedor = {
  id: number; nit: string; razon_social: string; correo: string | null; correo_copia: string | null; contacto: string | null
  telefono: string | null; direccion: string | null; ciudad: string | null; categoria: string | null; activo: boolean; observaciones: string | null
}

export type Catalogos = {
  empresa: string[]; sede: string[]; proceso: string[]; categoria: string[]
  tiposGestion: TipoGestion[]
  proveedores: Proveedor[]
  cargando: boolean
  recargar: () => Promise<void>
}

/** Catálogos activos + proveedores (una sola carga por página) */
export function useCatalogos(): Catalogos {
  const [estado, setEstado] = useState<Omit<Catalogos, 'recargar'>>({
    empresa: [], sede: [], proceso: [], categoria: [], tiposGestion: [], proveedores: [], cargando: true,
  })
  const recargar = useCallback(async () => {
    const [cat, tg, prov] = await Promise.all([
      supabase.from('catalogos').select('*').eq('activo', true).order('orden').order('valor'),
      supabase.from('tipos_gestion').select('*').eq('activo', true).order('orden'),
      leerTodo<Proveedor>((a, b) => supabase.from('proveedores').select('*').order('razon_social').range(a, b)).then((data) => ({ data })),
    ])
    const items = (cat.data ?? []) as ItemCatalogo[]
    const de = (t: TipoCatalogo) => items.filter((i) => i.tipo === t).map((i) => i.valor)
    setEstado({
      empresa: de('empresa'), sede: de('sede'), proceso: de('proceso'), categoria: de('categoria'),
      tiposGestion: (tg.data ?? []) as TipoGestion[], proveedores: (prov.data ?? []) as Proveedor[], cargando: false,
    })
  }, [])
  useEffect(() => { recargar() }, [recargar])
  return { ...estado, recargar }
}

/** Lee todos los registros de una consulta en bloques de 1000 (límite de PostgREST) */
export async function leerTodo<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const todos: T[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data: crudo, error } = await consulta(desde, desde + 999)
    if (error) throw new Error(error.message)
    const data = crudo as T[] | null
    todos.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return todos
}

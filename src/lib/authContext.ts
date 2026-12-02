import { createContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Rol } from './constantes'

export type Perfil = {
  id: string
  email: string
  nombre: string
  rol: Rol
  activo: boolean
  proceso: string | null
  sede: string | null
  puede_aprobar: boolean
}

export type AuthCtx = {
  session: Session | null
  perfil: Perfil | null
  loading: boolean
  /** Motivo por el que no se pudo cargar el perfil (la app no se queda "cargando") */
  errorPerfil: string | null
  /** Minutos de diferencia entre el reloj del equipo y el del servidor (null si es normal) */
  desfaseReloj: number | null
  recargarPerfil: () => Promise<void>
}

export const Ctx = createContext<AuthCtx>({
  session: null, perfil: null, loading: true, errorPerfil: null, desfaseReloj: null, recargarPerfil: async () => {},
})

export const esCoordinador = (p: Perfil | null) => p?.rol === 'administrador' || p?.rol === 'coordinador'
export const esAdmin = (p: Perfil | null) => p?.rol === 'administrador'
/** Equipo de compras: administrador, coordinador y auxiliar */
export const esCompras = (p: Perfil | null) => !!p && p.rol !== 'solicitante'
/** Puede aprobar solicitudes (de los procesos asignados) */
export const esAprobador = (p: Perfil | null) => esAdmin(p) || !!p?.puede_aprobar

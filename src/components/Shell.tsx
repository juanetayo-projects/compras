import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, ClipboardList, Star, FileBadge2, Building2, Users, Settings2, ChevronDown, LogOut, User, KeyRound, FilePlus2, ShieldCheck, ShoppingCart, Boxes,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { ROLES_LABEL } from '../lib/constantes'
import { esAdmin, esAprobador, esCompras, esCoordinador } from '../lib/authContext'
import { useTablasAlAlto } from '../lib/tablasAlAlto'
import CambiarPassword from './CambiarPassword'

type ItemNav = { to: string; label: string; icon: typeof LayoutDashboard; visible?: 'compras' | 'coordinador' | 'admin' | 'aprobador' }

const GRUPOS: { titulo: string; items: ItemNav[] }[] = [
  {
    titulo: 'Mis compras',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, visible: 'compras' },
      { to: '/mis-solicitudes', label: 'Mis solicitudes', icon: FilePlus2 },
      { to: '/aprobaciones', label: 'Aprobaciones', icon: ShieldCheck, visible: 'aprobador' },
    ],
  },
  {
    titulo: 'Gestión de compras',
    items: [
      { to: '/gestion-solicitudes', label: 'Gestión de solicitudes', icon: ShoppingCart, visible: 'compras' },
      { to: '/solicitudes', label: 'Control de OC (CS-F-006)', icon: ClipboardList, visible: 'compras' },
      { to: '/inventario', label: 'Inventario', icon: Boxes, visible: 'compras' },
      { to: '/proveedores', label: 'Proveedores', icon: Building2, visible: 'compras' },
    ],
  },
  {
    titulo: 'Seguimiento a proveedores',
    items: [
      { to: '/calificaciones', label: 'Calificación por OC', icon: Star, visible: 'compras' },
      { to: '/reevaluacion', label: 'Reevaluación semestral', icon: FileBadge2, visible: 'compras' },
    ],
  },
  {
    titulo: 'Administración',
    items: [
      { to: '/admin/catalogos', label: 'Catálogos', icon: Settings2, visible: 'coordinador' },
      { to: '/admin/usuarios', label: 'Usuarios', icon: Users, visible: 'admin' },
    ],
  },
]

export default function Shell({ children }: { children: ReactNode }) {
  const { perfil, desfaseReloj } = useAuth()
  const [menu, setMenu] = useState(false)
  const [cambiarPass, setCambiarPass] = useState(false)
  const location = useLocation()
  useTablasAlAlto(location.pathname)

  const visible = (i: ItemNav) => !i.visible || { admin: esAdmin, coordinador: esCoordinador, compras: esCompras, aprobador: esAprobador }[i.visible](perfil)
  const linkClase = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${isActive ? 'bg-white font-medium text-brand shadow' : 'text-white/85 hover:bg-white/10'}`

  return (
    <div className="flex h-screen overflow-hidden bg-fondo-app">
      <aside className="scroll-oscuro flex w-64 shrink-0 flex-col overflow-y-auto bg-gradient-to-b from-brand to-brand-dark2 text-white">
        <div className="flex flex-col items-center gap-2 px-5 py-6 text-center">
          <img src={`${import.meta.env.BASE_URL}images/logo_cacsb_blanc.png`} alt="CAC Santa Bárbara" className="h-10" />
          <div className="text-sm font-semibold leading-tight">Compras y Seguimiento<br />a Proveedores</div>
        </div>
        <nav className="flex-1 space-y-4 px-3">
          {GRUPOS.map((g) => {
            const items = g.items.filter(visible)
            if (!items.length) return null
            return (
              <div key={g.titulo}>
                <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-white/50">{g.titulo}</div>
                <div className="space-y-1">
                  {items.map((i) => (
                    <NavLink key={i.to} to={i.to} end={i.to === '/'} className={linkClase}>
                      <i.icon size={17} /> {i.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            )
          })}
        </nav>
        <div className="m-3 rounded-xl bg-white/10 p-3 text-[11px] leading-snug text-white/70">
          <div className="font-semibold text-white/90">Formato CS-F-006 · V02</div>
          Proceso Compras y Suministros · Clínica CAC Santa Bárbara
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 bg-gradient-to-r from-brand to-brand-light px-6">
          <div className="truncate text-sm text-white/70">Compras y Suministros <span className="text-white/40">›</span> <span className="text-white">{tituloRuta(location.pathname)}</span></div>
          <div className="relative shrink-0">
            <button onClick={() => setMenu((v) => !v)} className="flex items-center gap-2 rounded-lg px-2 py-1 text-right hover:bg-white/10">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-white">{perfil?.nombre ?? '—'}</div>
                <div className="truncate text-[11px] text-white/60">{perfil ? ROLES_LABEL[perfil.rol] : ''}</div>
              </div>
              <div className="grid h-8 w-8 place-items-center rounded-full bg-white/15 text-white"><User size={16} /></div>
              <ChevronDown size={14} className={`text-white/70 transition ${menu ? 'rotate-180' : ''}`} />
            </button>
            {menu && (
              <div className="absolute right-0 top-full z-30 mt-1 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg" onMouseLeave={() => setMenu(false)}>
                <button onClick={() => { setMenu(false); setCambiarPass(true) }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-600 hover:bg-brand-50">
                  <KeyRound size={14} /> Cambiar contraseña
                </button>
                <button onClick={() => supabase.auth.signOut()} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-600 hover:bg-brand-50">
                  <LogOut size={14} /> Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </header>
        {desfaseReloj !== null && (
          <div className="shrink-0 border-b border-amber-300 bg-amber-50 px-6 py-1.5 text-xs text-amber-900">
            <b>La hora de este equipo está desfasada {Math.abs(desfaseReloj)} min</b> respecto al servidor ({desfaseReloj > 0 ? 'adelantada' : 'atrasada'}).
            Ajuste la fecha y hora automáticas de Windows (zona horaria Bogotá, UTC-5).
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <CambiarPassword open={cambiarPass} onClose={() => setCambiarPass(false)} />
    </div>
  )
}

function tituloRuta(p: string) {
  for (const g of GRUPOS) for (const i of g.items) if (i.to === p) return i.label
  return 'Dashboard'
}

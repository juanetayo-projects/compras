import { lazy, Suspense, useState, type ReactElement } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { AuthProvider } from './lib/auth'
import { AlertProvider } from './lib/alerts'
import { useAuth } from './hooks/useAuth'
import { esAdmin, esAprobador, esCompras, esCoordinador } from './lib/authContext'
import Shell from './components/Shell'
import { Spinner } from './components/ui'
import Login from './pages/Login'
import Reset from './pages/Reset'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Solicitudes = lazy(() => import('./pages/Solicitudes'))
const Proveedores = lazy(() => import('./pages/Proveedores'))
const Calificaciones = lazy(() => import('./pages/Calificaciones'))
const Reevaluacion = lazy(() => import('./pages/Reevaluacion'))
const Catalogos = lazy(() => import('./pages/admin/Catalogos'))
const Usuarios = lazy(() => import('./pages/admin/Usuarios'))
const BandejaSolicitudes = lazy(() => import('./pages/BandejaSolicitudes'))
const Inventario = lazy(() => import('./pages/Inventario'))

const Cargando = () => <div className="flex min-h-screen items-center justify-center bg-fondo-app"><Spinner className="h-8 w-8" /></div>

function Guard({ nivel, children }: { nivel?: 'compras' | 'coordinador' | 'admin' | 'aprobador'; children: ReactElement }) {
  const { session, perfil, loading, errorPerfil, recargarPerfil } = useAuth()
  if (loading) return <Cargando />
  if (!session) return <Navigate to="/login" replace />
  if (!perfil && errorPerfil) return <ErrorPerfil mensaje={errorPerfil} onReintentar={recargarPerfil} />
  if (!perfil) return <Cargando />
  if (nivel === 'admin' && !esAdmin(perfil)) return <Navigate to="/" replace />
  if (nivel === 'coordinador' && !esCoordinador(perfil)) return <Navigate to="/" replace />
  // Los solicitantes solo ven el portal de solicitudes (y aprobaciones si están autorizados)
  if (nivel === 'compras' && !esCompras(perfil)) return <Navigate to="/mis-solicitudes" replace />
  if (nivel === 'aprobador' && !esAprobador(perfil)) return <Navigate to="/mis-solicitudes" replace />
  return <Shell><Suspense fallback={<div className="flex justify-center py-20"><Spinner className="h-7 w-7" /></div>}>{children}</Suspense></Shell>
}

/** El perfil no cargó (sesión vencida, red caída…): explica el motivo en vez de un spinner eterno */
function ErrorPerfil({ mensaje, onReintentar }: { mensaje: string; onReintentar: () => Promise<void> }) {
  const [reintentando, setReintentando] = useState(false)
  return (
    <div className="flex min-h-screen items-center justify-center bg-fondo-app p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="bg-gradient-to-r from-brand to-brand-light px-5 py-3 font-medium text-white">No fue posible cargar su sesión</div>
        <div className="space-y-4 p-5 text-sm text-slate-600">
          <p>{mensaje}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => supabase.auth.signOut({ scope: 'local' })} className="rounded-lg border border-brand/30 px-4 py-2 font-medium text-brand hover:bg-brand-50">Ingresar de nuevo</button>
            <button disabled={reintentando} onClick={async () => { setReintentando(true); await onReintentar(); setReintentando(false) }}
              className="rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand-light disabled:opacity-60">{reintentando ? 'Reintentando…' : 'Reintentar'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}

function SoloInvitados({ children }: { children: ReactElement }) {
  const { session, loading } = useAuth()
  if (!loading && session) return <Navigate to="/" replace />
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <AlertProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<SoloInvitados><Login /></SoloInvitados>} />
            <Route path="/reset" element={<Reset />} />
            <Route path="/" element={<Guard nivel="compras"><Dashboard /></Guard>} />
            <Route path="/mis-solicitudes" element={<Guard><BandejaSolicitudes key="mias" modo="mias" /></Guard>} />
            <Route path="/aprobaciones" element={<Guard nivel="aprobador"><BandejaSolicitudes key="aprobar" modo="aprobar" /></Guard>} />
            <Route path="/gestion-solicitudes" element={<Guard nivel="compras"><BandejaSolicitudes key="compras" modo="compras" /></Guard>} />
            <Route path="/inventario" element={<Guard nivel="compras"><Inventario /></Guard>} />
            <Route path="/solicitudes" element={<Guard nivel="compras"><Solicitudes /></Guard>} />
            <Route path="/proveedores" element={<Guard nivel="compras"><Proveedores /></Guard>} />
            <Route path="/calificaciones" element={<Guard nivel="compras"><Calificaciones /></Guard>} />
            <Route path="/reevaluacion" element={<Guard nivel="compras"><Reevaluacion /></Guard>} />
            <Route path="/admin/catalogos" element={<Guard nivel="coordinador"><Catalogos /></Guard>} />
            <Route path="/admin/usuarios" element={<Guard nivel="admin"><Usuarios /></Guard>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </HashRouter>
      </AlertProvider>
    </AuthProvider>
  )
}

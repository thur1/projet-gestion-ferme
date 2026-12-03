import { LoaderCircle } from 'lucide-react'
import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { LogoMark } from './components/logo'
import { useAuth } from './context/auth'
import { FarmProvider } from './context/farm'
import { AppShell } from './layouts/AppShell'
import LoginPage from './pages/auth/Login'
import RegisterPage from './pages/auth/Register'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const QuickEntry = lazy(() => import('./pages/QuickEntry'))
const Batches = lazy(() => import('./pages/Batches'))
const BatchDetail = lazy(() => import('./pages/BatchDetail'))
const Buildings = lazy(() => import('./pages/Buildings'))
const Health = lazy(() => import('./pages/Health'))
const Reproduction = lazy(() => import('./pages/Reproduction'))
const Stock = lazy(() => import('./pages/Stock'))
const Finance = lazy(() => import('./pages/Finance'))
const Staff = lazy(() => import('./pages/Staff'))
const Activity = lazy(() => import('./pages/Activity'))
const SettingsPage = lazy(() => import('./pages/Settings'))
const NotFound = lazy(() => import('./pages/NotFound'))

export function FullScreenLoader() {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <LogoMark className="size-11 animate-pulse" />
        <LoaderCircle className="size-5 animate-spin text-subtle" />
      </div>
    </div>
  )
}

function PageLoader() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <LoaderCircle className="size-6 animate-spin text-subtle" />
    </div>
  )
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'anonymous') return <Navigate to="/connexion" replace state={{ from: location.pathname }} />
  return <FarmProvider>{children}</FarmProvider>
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'authenticated') return <Navigate to="/" replace />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/connexion" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/inscription" element={<PublicOnly><RegisterPage /></PublicOnly>} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        {[
          ['/', Dashboard],
          ['/saisie', QuickEntry],
          ['/lots', Batches],
          ['/lots/:id', BatchDetail],
          ['/batiments', Buildings],
          ['/sante', Health],
          ['/reproduction', Reproduction],
          ['/stocks', Stock],
          ['/finances', Finance],
          ['/personnel', Staff],
          ['/activite', Activity],
          ['/parametres', SettingsPage],
          ['*', NotFound],
        ].map(([path, Page]) => {
          const Component = Page as React.ComponentType
          return (
            <Route
              key={path as string}
              path={path as string}
              element={
                <Suspense fallback={<PageLoader />}>
                  <Component />
                </Suspense>
              }
            />
          )
        })}
      </Route>
    </Routes>
  )
}

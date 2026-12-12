import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.jsx'

// The admin analytics page lives at /admin (or /#admin). It is loaded only when
// opened, so regular visitors never download it.
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard.jsx'))
const isAdminRoute = () =>
  window.location.pathname.replace(/\/+$/, '') === '/admin' ||
  window.location.hash === '#admin' ||
  window.location.hash === '#/admin'

window.addEventListener('hashchange', () => window.location.reload())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isAdminRoute() ? (
      <Suspense fallback={null}>
        <AdminDashboard />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
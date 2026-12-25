import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bell,
  LayoutDashboard,
  ListFilter,
  LogOut,
  Menu,
  Shield,
  ShieldCheck,
  UserCircle,
  Users,
  X,
  Info,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import api from '../services/api'

export default function Layout() {
  const { user, isAdmin, logout } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [modelVersion, setModelVersion] = useState('v1.0.0')

  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  useEffect(() => {
    let active = true
    api
      .get('/health')
      .then((res) => {
        if (active && res.data?.active_model_version) {
          setModelVersion(res.data.active_model_version)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [location.pathname])

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/analyze', label: 'Analyze Transaction', icon: Activity },
    { to: '/transactions', label: 'Transactions', icon: ListFilter },
    { to: '/alerts', label: 'Fraud Alerts', icon: Bell },
    { to: '/analytics', label: 'Analytics & ML', icon: BarChart3 },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin Panel', icon: Users }] : []),
    { to: '/profile', label: 'Profile', icon: UserCircle },
  ]

  const handleLogout = async () => {
    await logout()
    toast.info('You have been signed out.')
    navigate('/login')
  }

  return (
    <div className="min-h-screen flex bg-navy-950 text-slate-100">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-navy-900/95 backdrop-blur-xl border-r border-slate-800/80 flex flex-col transition-transform duration-300 ease-out lg:translate-x-0 lg:static lg:z-auto ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 flex items-center justify-center shadow-glow">
              <Shield className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-white block leading-none">
                Sentinel<span className="text-indigo-400">AI</span>
              </span>
              <span className="text-[10px] text-slate-400 uppercase tracking-widest">
                Fraud Monitor
              </span>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1">
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600/20 via-indigo-600/20 to-purple-600/15 text-white border border-indigo-500/35 shadow-glow-blue'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Bottom user card */}
        <div className="p-3 border-t border-slate-800/80 space-y-2">
          <div className="rounded-xl bg-navy-950/70 border border-slate-800/80 p-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-sm font-bold text-white shrink-0">
                {(user?.full_name || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">{user?.full_name}</p>
                <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between">
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                  isAdmin
                    ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                    : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                }`}
              >
                {isAdmin ? 'Admin' : 'Analyst'}
              </span>
              <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" /> Active
              </span>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-all"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-16 bg-navy-950/80 backdrop-blur-xl border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/80"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 bg-navy-900/90 border border-slate-800 rounded-full px-3 py-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>ML Engine Online</span>
              <span className="text-slate-600">•</span>
              <span className="text-indigo-300 font-medium">{modelVersion}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <NavLink
              to="/analyze"
              className="hidden sm:inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 transition-all shadow-lg shadow-indigo-900/30"
            >
              <Activity className="h-3.5 w-3.5" />
              Analyze Transaction
            </NavLink>
            <NavLink
              to="/alerts"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 border border-slate-800/80 transition-colors"
              title="Fraud Alerts"
            >
              <Bell className="h-4 w-4" />
            </NavLink>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1480px] w-full mx-auto animate-fade-in">
          <Outlet />
        </main>

        {/* Educational disclaimer footer */}
        <footer className="border-t border-slate-800/60 px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="max-w-[1480px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500">
            <p className="flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 text-indigo-400/80 shrink-0" />
              Educational Demo: Predictions use an ML ensemble trained on synthetic labeled transaction data and are not real-world financial fraud decisions.
            </p>
            <p>SentinelAI v1.0.0 • FastAPI + Scikit-learn + React</p>
          </div>
        </footer>
      </div>
    </div>
  )
}

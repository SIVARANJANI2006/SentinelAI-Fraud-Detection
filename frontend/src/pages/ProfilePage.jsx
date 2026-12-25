import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  Calendar,
  KeyRound,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react'
import api, { extractErrorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Spinner, formatCurrency, formatDateTime } from '../components/UI'

export default function ProfilePage() {
  const { user, logout, setUser } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [savingName, setSavingName] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPwd, setChangingPwd] = useState(false)

  const loadProfile = async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/auth/profile')
      setProfile(data)
      setFullName(data.user.full_name)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load profile.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProfile()
  }, [])

  const handleSaveName = async (e) => {
    e.preventDefault()
    setSavingName(true)
    try {
      const { data } = await api.put('/auth/profile', { full_name: fullName.trim() })
      setUser(data)
      localStorage.setItem('sentinelai_user', JSON.stringify(data))
      toast.success('Profile updated.')
      loadProfile()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update profile.'))
    } finally {
      setSavingName(false)
    }
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.')
      return
    }
    setChangingPwd(true)
    try {
      await api.post('/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      toast.success('Password changed successfully!')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      loadProfile()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to change password.'))
    } finally {
      setChangingPwd(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    toast.info('Signed out successfully.')
    navigate('/login')
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-400">Loading profile...</p>
      </div>
    )
  }

  const u = profile?.user || user
  const stats = profile?.stats || {}

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">User Profile</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage account details, password security, and review recent activity
          </p>
        </div>
        <button onClick={handleLogout} className="btn-danger text-xs py-2.5 self-start sm:self-auto">
          <LogOut className="h-4 w-4" /> Sign Out
        </button>
      </div>

      {/* Identity Card + Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card p-6 lg:col-span-1 flex flex-col items-center text-center">
          <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 flex items-center justify-center text-3xl font-extrabold text-white shadow-glow">
            {(u?.full_name || 'U').charAt(0).toUpperCase()}
          </div>
          <h2 className="mt-4 text-xl font-bold text-white">{u?.full_name}</h2>
          <p className="text-sm text-slate-400 flex items-center gap-1.5 mt-1">
            <Mail className="h-3.5 w-3.5" /> {u?.email}
          </p>
          <span
            className={`mt-3 badge uppercase text-[10px] ${
              u?.role === 'admin'
                ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
            }`}
          >
            <ShieldCheck className="h-3 w-3" /> {u?.role}
          </span>
          <div className="mt-5 w-full pt-4 border-t border-slate-800 space-y-2 text-xs text-slate-400">
            <div className="flex justify-between">
              <span className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" /> Created
              </span>
              <span className="text-slate-200">{formatDateTime(u?.created_at)}</span>
            </div>
            <div className="flex justify-between">
              <span>Last Login</span>
              <span className="text-slate-200">{formatDateTime(u?.last_login_at)}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="glass-card p-5 flex flex-col justify-between">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Total Analyzed</p>
            <p className="text-3xl font-bold text-white tabular-nums mt-2">
              {stats.total_transactions ?? 0}
            </p>
          </div>
          <div className="glass-card p-5 flex flex-col justify-between">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Normal</p>
            <p className="text-3xl font-bold text-emerald-400 tabular-nums mt-2">
              {stats.normal_transactions ?? 0}
            </p>
          </div>
          <div className="glass-card p-5 flex flex-col justify-between">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Suspicious</p>
            <p className="text-3xl font-bold text-rose-400 tabular-nums mt-2">
              {stats.suspicious_transactions ?? 0}
            </p>
          </div>
          <div className="glass-card p-5 flex flex-col justify-between">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Volume</p>
            <p className="text-xl font-bold text-indigo-300 tabular-nums mt-2">
              {formatCurrency(stats.total_amount_analyzed ?? 0)}
            </p>
          </div>

          {/* Edit Display Name */}
          <form onSubmit={handleSaveName} className="glass-card p-5 col-span-2 sm:col-span-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <User className="h-4 w-4 text-indigo-400" /> Update Profile Name
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="input-field flex-1"
              />
              <button type="submit" disabled={savingName} className="btn-primary text-xs px-5">
                {savingName ? <Spinner size="sm" /> : <><Save className="h-3.5 w-3.5" /> Save</>}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Password & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleChangePassword} className="glass-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-white pb-3 border-b border-slate-800">
            <KeyRound className="h-5 w-5 text-indigo-400" /> Change Password
          </div>
          <div>
            <label className="label-text">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="input-field"
              placeholder="Enter current password"
            />
          </div>
          <div>
            <label className="label-text">New Password</label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input-field"
              placeholder="Min 8 chars, upper, lower & digit"
            />
          </div>
          <div>
            <label className="label-text">Confirm New Password</label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="input-field"
              placeholder="Re-enter new password"
            />
          </div>
          <button type="submit" disabled={changingPwd} className="btn-primary w-full">
            {changingPwd ? <Spinner size="sm" /> : 'Update Password'}
          </button>
        </form>

        <div className="glass-card p-6">
          <div className="flex items-center gap-2 text-base font-semibold text-white pb-3 border-b border-slate-800 mb-4">
            <Activity className="h-5 w-5 text-purple-400" /> Recent Account Activity
          </div>
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {(profile?.recent_activity || []).length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">No recent activity logged.</p>
            ) : (
              profile.recent_activity.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-navy-950/70 border border-slate-800/80 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-indigo-300 font-semibold">
                      {item.action}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {formatDateTime(item.created_at)}
                    </span>
                  </div>
                  {item.details && <p className="text-xs text-slate-400 mt-1">{item.details}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

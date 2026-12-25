import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  User,
  Zap,
  Copy,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import api, { extractErrorMessage } from '../services/api'
import { Spinner } from '../components/UI'

export default function LoginPage() {
  const [mode, setMode] = useState('login') // login | register | forgot | reset
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [demoResetInfo, setDemoResetInfo] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const { login, register } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from?.pathname || '/dashboard'

  const resetFormError = () => setError('')

  const handleLogin = async (e) => {
    e.preventDefault()
    resetFormError()
    setSubmitting(true)
    try {
      const user = await login(email.trim(), password)
      toast.success(`Welcome back, ${user.full_name}!`)
      navigate(from, { replace: true })
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    resetFormError()
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.')
      return
    }
    setSubmitting(true)
    try {
      const user = await register(fullName.trim(), email.trim(), password)
      toast.success(`Account created! Welcome, ${user.full_name}.`)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleForgot = async (e) => {
    e.preventDefault()
    resetFormError()
    setDemoResetInfo(null)
    setSubmitting(true)
    try {
      const { data } = await api.post('/auth/forgot-password', { email: email.trim() })
      toast.success('Reset workflow initiated.')
      setDemoResetInfo(data)
      if (data.demo_reset_token) {
        setResetToken(data.demo_reset_token)
        setMode('reset')
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not process reset request.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleReset = async (e) => {
    e.preventDefault()
    resetFormError()
    setSubmitting(true)
    try {
      await api.post('/auth/reset-password', {
        token: resetToken.trim(),
        new_password: newPassword,
      })
      toast.success('Password reset successfully! Please sign in.')
      setPassword('')
      setNewPassword('')
      setResetToken('')
      setDemoResetInfo(null)
      setMode('login')
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not reset password.'))
    } finally {
      setSubmitting(false)
    }
  }

  const fillDemo = async (role) => {
    resetFormError()
    setMode('login')
    const demoEmail = role === 'admin' ? 'admin@sentinelai.demo' : 'analyst@sentinelai.demo'
    const demoPassword = role === 'admin' ? 'Admin@12345' : 'User@12345'
    setEmail(demoEmail)
    setPassword(demoPassword)
    setSubmitting(true)
    try {
      const user = await login(demoEmail, demoPassword)
      toast.success(`Welcome back, ${user.full_name}!`)
      navigate(from, { replace: true })
    } catch (err) {
      setError(extractErrorMessage(err, 'Demo login failed. Please check that the backend is running on port 8000.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex bg-navy-950 relative overflow-hidden">
      {/* Ambient background glow orbs */}
      <div className="pointer-events-none absolute -top-40 -left-40 h-96 w-96 rounded-full bg-blue-600/20 blur-[120px] animate-pulse-slow" />
      <div className="pointer-events-none absolute -bottom-40 right-0 h-[440px] w-[440px] rounded-full bg-purple-600/20 blur-[130px] animate-pulse-slow" />

      {/* Left Showcase Panel */}
      <div className="hidden lg:flex lg:w-[52%] relative flex-col justify-between p-12 border-r border-slate-800/70 bg-gradient-to-br from-navy-900/90 via-navy-950/95 to-navy-900/90">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 flex items-center justify-center shadow-glow">
            <Shield className="h-6 w-6 text-white" />
          </div>
          <div>
            <span className="text-xl font-bold tracking-tight text-white">
              Sentinel<span className="text-indigo-400">AI</span>
            </span>
            <p className="text-[11px] text-slate-400 uppercase tracking-widest">
              Fraud Intelligence Platform
            </p>
          </div>
        </div>

        <div className="max-w-lg my-auto">
          <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300 mb-6">
            <Zap className="h-3.5 w-3.5" />
            Dual-Engine ML: Random Forest + Isolation Forest
          </span>
          <h1 className="text-4xl font-extrabold text-white leading-tight tracking-tight">
            Detect financial anomalies{' '}
            <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
              before they escalate.
            </span>
          </h1>
          <p className="mt-4 text-slate-400 text-base leading-relaxed">
            Real-time transaction scoring, explainable AI risk factors, configurable alert
            thresholds, batch CSV forensics, and role-based governance—built with FastAPI,
            Scikit-learn, SQLAlchemy, and React.
          </p>

          <div className="mt-10 grid grid-cols-1 gap-4">
            {[
              {
                icon: Activity,
                title: 'Explainable Ensemble Scoring',
                desc: 'Combines supervised Random Forest probability with unsupervised Isolation Forest anomaly detection.',
              },
              {
                icon: ShieldCheck,
                title: 'Enterprise-Style Security',
                desc: 'Bcrypt password hashing, revocable JWT sessions, RBAC enforcement, rate limiting, and user data isolation.',
              },
              {
                icon: KeyRound,
                title: 'Model Versioning & Monitoring',
                desc: 'Track Precision, Recall, F1, ROC-AUC, confusion matrices, and retrain versioned models directly in the admin console.',
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="flex items-start gap-3.5 rounded-xl border border-slate-800/80 bg-navy-900/60 p-4"
              >
                <div className="h-9 w-9 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-400 shrink-0">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">{title}</h3>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Educational project trained on synthetic labeled transaction data. Do not use for real
          financial fraud decisions.
        </p>
      </div>

      {/* Right Auth Card Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 relative z-10">
        <div className="w-full max-w-md">
          {/* Mobile Brand */}
          <div className="flex items-center justify-center gap-2.5 mb-8 lg:hidden">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 flex items-center justify-center shadow-glow">
              <Shield className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-bold text-white">
              Sentinel<span className="text-indigo-400">AI</span>
            </span>
          </div>

          <div className="glass-card p-7 sm:p-8 border-slate-800/90">
            {/* Mode Switcher */}
            {(mode === 'login' || mode === 'register') && (
              <div className="grid grid-cols-2 p-1 rounded-xl bg-navy-950/90 border border-slate-800 mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login')
                    resetFormError()
                  }}
                  className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                    mode === 'login'
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register')
                    resetFormError()
                  }}
                  className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                    mode === 'register'
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            <div className="mb-5">
              <h2 className="text-2xl font-bold text-white">
                {mode === 'login' && 'Welcome back'}
                {mode === 'register' && 'Create your account'}
                {mode === 'forgot' && 'Forgot password'}
                {mode === 'reset' && 'Reset your password'}
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                {mode === 'login' && 'Sign in to access the fraud monitoring console.'}
                {mode === 'register' && 'Register as an analyst to analyze and monitor transactions.'}
                {mode === 'forgot' && 'Enter your email to generate a single-use reset token.'}
                {mode === 'reset' && 'Enter your reset token and choose a strong new password.'}
              </p>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
                {error}
              </div>
            )}

            {demoResetInfo?.demo_reset_token && mode === 'reset' && (
              <div className="mb-4 rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3 text-xs text-indigo-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    Dev Mode Reset Token Generated
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(demoResetInfo.demo_reset_token)
                      toast.info('Reset token copied.')
                    }}
                    className="inline-flex items-center gap-1 text-indigo-300 hover:text-white"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                </div>
                <p className="text-slate-400 leading-relaxed">{demoResetInfo.demo_notice}</p>
              </div>
            )}

            {/* LOGIN FORM */}
            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="label-text">Email Address</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="input-field pl-10"
                      autoComplete="email"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="label-text mb-0">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot')
                        resetFormError()
                      }}
                      className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="input-field pl-10 pr-10"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={submitting} className="btn-primary w-full mt-2">
                  {submitting ? <Spinner size="sm" /> : <>Sign In <ArrowRight className="h-4 w-4" /></>}
                </button>

                {/* Demo credential helpers */}
                <div className="pt-4 mt-4 border-t border-slate-800/80">
                  <p className="text-[11px] uppercase tracking-wider text-slate-500 text-center mb-2.5">
                    One-Click Demo Sign In (Live JWT Auth)
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => fillDemo('admin')}
                      className="btn-secondary text-xs py-2"
                    >
                      Admin Demo
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => fillDemo('user')}
                      className="btn-secondary text-xs py-2"
                    >
                      Analyst Demo
                    </button>
                  </div>
                  <p className="mt-2.5 text-[11px] text-slate-500 text-center leading-relaxed">
                    Admin: <code className="text-slate-400">admin@sentinelai.demo</code> / <code className="text-slate-400">Admin@12345</code>
                    <br />
                    User: <code className="text-slate-400">analyst@sentinelai.demo</code> / <code className="text-slate-400">User@12345</code>
                  </p>
                </div>
              </form>
            )}

            {/* REGISTER FORM */}
            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label className="label-text">Full Name</label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Verma"
                      className="input-field pl-10"
                    />
                  </div>
                </div>
                <div>
                  <label className="label-text">Email Address</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@example.com"
                      className="input-field pl-10"
                    />
                  </div>
                </div>
                <div>
                  <label className="label-text">Password</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars, upper, lower & number"
                      className="input-field pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Must contain 8+ characters, uppercase, lowercase, and a digit.
                  </p>
                </div>

                <button type="submit" disabled={submitting} className="btn-primary w-full mt-2">
                  {submitting ? (
                    <Spinner size="sm" />
                  ) : (
                    <>Create Account <ArrowRight className="h-4 w-4" /></>
                  )}
                </button>
              </form>
            )}

            {/* FORGOT FORM */}
            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div>
                  <label className="label-text">Registered Email</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="input-field pl-10"
                    />
                  </div>
                </div>
                <button type="submit" disabled={submitting} className="btn-primary w-full">
                  {submitting ? <Spinner size="sm" /> : 'Request Reset Token'}
                </button>
                <div className="flex items-center justify-between text-xs pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login')
                      resetFormError()
                    }}
                    className="text-slate-400 hover:text-white"
                  >
                    ← Back to Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset')
                      resetFormError()
                    }}
                    className="text-indigo-400 hover:text-indigo-300"
                  >
                    I have a token →
                  </button>
                </div>
              </form>
            )}

            {/* RESET FORM */}
            {mode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className="label-text">Reset Token</label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste your single-use reset token"
                    className="input-field font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="label-text">New Password</label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, upper, lower & number"
                    className="input-field"
                  />
                </div>
                <button type="submit" disabled={submitting} className="btn-primary w-full">
                  {submitting ? <Spinner size="sm" /> : 'Reset Password'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login')
                    resetFormError()
                  }}
                  className="w-full text-center text-xs text-slate-400 hover:text-white pt-1"
                >
                  ← Back to Sign In
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

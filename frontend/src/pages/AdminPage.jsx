import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Cpu,
  History,
  Settings,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react'
import api, { extractErrorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  PredictionBadge,
  RiskBar,
  Spinner,
  StatCard,
  TransactionModal,
  formatCurrency,
  formatDateTime,
} from '../components/UI'

export default function AdminPage() {
  const { user: currentUser } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState('overview') // overview | users | suspicious | models | logs
  const [loading, setLoading] = useState(true)
  const [overview, setOverview] = useState(null)
  const [users, setUsers] = useState([])
  const [suspiciousTxs, setSuspiciousTxs] = useState([])
  const [models, setModels] = useState([])
  const [logs, setLogs] = useState([])
  const [selectedTx, setSelectedTx] = useState(null)

  // Threshold form
  const [suspThreshold, setSuspThreshold] = useState(50)
  const [highThreshold, setHighThreshold] = useState(75)
  const [savingThresholds, setSavingThresholds] = useState(false)

  // Retrain form
  const [trainForm, setTrainForm] = useState({
    version: '',
    n_estimators: 220,
    max_depth: 14,
    contamination: 0.08,
    notes: '',
    set_active: true,
  })
  const [training, setTraining] = useState(false)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [ovRes, uRes, sRes, mRes, lRes] = await Promise.all([
        api.get('/admin/overview'),
        api.get('/admin/users'),
        api.get('/admin/suspicious-transactions'),
        api.get('/admin/models'),
        api.get('/admin/audit-logs'),
      ])
      setOverview(ovRes.data)
      setSuspThreshold(ovRes.data.thresholds.suspicious_threshold)
      setHighThreshold(ovRes.data.thresholds.high_risk_threshold)
      setUsers(uRes.data.items)
      setSuspiciousTxs(sRes.data.items)
      setModels(mRes.data.items)
      setLogs(lRes.data.items)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load admin console data.'))
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const handleSaveThresholds = async (e) => {
    e.preventDefault()
    setSavingThresholds(true)
    try {
      const { data } = await api.put('/admin/settings/thresholds', {
        suspicious_threshold: Number(suspThreshold),
        high_risk_threshold: Number(highThreshold),
      })
      toast.success(
        `Thresholds updated: Suspicious ≥ ${data.suspicious_threshold}%, High ≥ ${data.high_risk_threshold}%`
      )
      loadAll()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update thresholds.'))
    } finally {
      setSavingThresholds(false)
    }
  }

  const handleToggleActive = async (u) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { is_active: !u.is_active })
      toast.success(`${u.email} ${!u.is_active ? 'activated' : 'deactivated'}.`)
      loadAll()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update user status.'))
    }
  }

  const handleToggleRole = async (u) => {
    const newRole = u.role === 'admin' ? 'user' : 'admin'
    try {
      await api.patch(`/admin/users/${u.id}`, { role: newRole })
      toast.success(`${u.email} role changed to ${newRole}.`)
      loadAll()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update user role.'))
    }
  }

  const handleTrainModel = async (e) => {
    e.preventDefault()
    setTraining(true)
    try {
      const payload = {
        version: trainForm.version.trim() || null,
        n_estimators: Number(trainForm.n_estimators),
        max_depth: Number(trainForm.max_depth),
        contamination: Number(trainForm.contamination),
        notes: trainForm.notes.trim() || null,
        set_active: trainForm.set_active,
      }
      const { data } = await api.post('/admin/models/train', payload)
      toast.success(`Trained model ${data.version} (F1: ${(data.f1_score * 100).toFixed(2)}%)!`)
      setTrainForm({ ...trainForm, version: '', notes: '' })
      loadAll()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Model training failed.'))
    } finally {
      setTraining(false)
    }
  }

  const handleActivateModel = async (version) => {
    try {
      await api.post(`/admin/models/${version}/activate`)
      toast.success(`Model ${version} activated.`)
      loadAll()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to activate model version.'))
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-400">Loading admin console...</p>
      </div>
    )
  }

  const tabs = [
    { id: 'overview', label: 'Overview & Thresholds', icon: Settings },
    { id: 'users', label: `Users (${users.length})`, icon: Users },
    { id: 'suspicious', label: `Suspicious (${suspiciousTxs.length})`, icon: ShieldAlert },
    { id: 'models', label: `Models (${models.length})`, icon: Cpu },
    { id: 'logs', label: 'Audit Logs', icon: History },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Admin Console</h1>
        <p className="text-sm text-slate-400 mt-1">
          Backend-enforced RBAC administration for accounts, risk thresholds, ML versions, and audit
          trails
        </p>
      </div>

      {/* Tab Nav */}
      <div className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              tab === id
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                : 'bg-navy-900 text-slate-400 border border-slate-800 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Registered Users"
              value={overview.total_users}
              subtitle={`${overview.active_users} active • ${overview.admin_count} admins`}
              icon={Users}
              accent="blue"
            />
            <StatCard
              title="Total Transactions"
              value={overview.total_transactions}
              subtitle={formatCurrency(overview.total_volume)}
              icon={Activity}
              accent="purple"
            />
            <StatCard
              title="Suspicious Flagged"
              value={overview.suspicious_transactions}
              subtitle={`${overview.open_alerts} open alerts`}
              icon={ShieldAlert}
              accent="rose"
            />
            <StatCard
              title="Active ML Model"
              value={overview.active_model_version}
              subtitle={`${overview.model_versions_count} saved version(s)`}
              icon={Cpu}
              accent="emerald"
            />
          </div>

          <form onSubmit={handleSaveThresholds} className="glass-card p-6 max-w-2xl space-y-5">
            <div>
              <h2 className="text-base font-semibold text-white">Configurable Risk Thresholds</h2>
              <p className="text-xs text-slate-400 mt-1">
                Persisted in SQLite and applied immediately to all new single and batch CSV
                analyses.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="label-text">
                  Suspicious Threshold ({suspThreshold}%)
                </label>
                <input
                  type="range"
                  min="15"
                  max="90"
                  step="1"
                  value={suspThreshold}
                  onChange={(e) => setSuspThreshold(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
                <input
                  type="number"
                  min="10"
                  max="95"
                  step="0.5"
                  value={suspThreshold}
                  onChange={(e) => setSuspThreshold(Number(e.target.value))}
                  className="input-field mt-2 tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">High-Risk Threshold ({highThreshold}%)</label>
                <input
                  type="range"
                  min="25"
                  max="98"
                  step="1"
                  value={highThreshold}
                  onChange={(e) => setHighThreshold(Number(e.target.value))}
                  className="w-full accent-rose-500"
                />
                <input
                  type="number"
                  min="20"
                  max="99"
                  step="0.5"
                  value={highThreshold}
                  onChange={(e) => setHighThreshold(Number(e.target.value))}
                  className="input-field mt-2 tabular-nums"
                />
              </div>
            </div>
            <button type="submit" disabled={savingThresholds} className="btn-primary text-sm">
              {savingThresholds ? <Spinner size="sm" /> : 'Save Threshold Settings'}
            </button>
          </form>
        </div>
      )}

      {/* USERS */}
      {tab === 'users' && (
        <div className="glass-card p-5 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Transactions</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => {
                const isSelf = u.id === currentUser?.id
                return (
                  <tr key={u.id} className="hover:bg-slate-800/30">
                    <td className="py-3.5 pr-4">
                      <p className="font-semibold text-white">{u.full_name}</p>
                      <p className="text-xs text-slate-400">{u.email}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`badge uppercase text-[10px] ${
                          u.role === 'admin'
                            ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                            : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`badge text-[10px] ${
                          u.is_active
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-xs text-slate-300">
                      {u.transaction_count} total •{' '}
                      <span className="text-rose-400">{u.suspicious_count} flagged</span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400">
                      {formatDateTime(u.last_login_at)}
                    </td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap space-x-2">
                      {!isSelf ? (
                        <>
                          <button
                            onClick={() => handleToggleRole(u)}
                            className="btn-secondary text-xs py-1.5 px-2.5"
                          >
                            Make {u.role === 'admin' ? 'User' : 'Admin'}
                          </button>
                          <button
                            onClick={() => handleToggleActive(u)}
                            className={
                              u.is_active
                                ? 'btn-danger text-xs py-1.5 px-2.5'
                                : 'btn-secondary text-xs py-1.5 px-2.5 text-emerald-300'
                            }
                          >
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-500">Current Admin</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* SUSPICIOUS MONITOR */}
      {tab === 'suspicious' && (
        <div className="glass-card p-5 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">ID</th>
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Risk Score</th>
                <th className="py-3 pl-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {suspiciousTxs.map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() => setSelectedTx(tx)}
                  className="hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="py-3 pr-4 font-mono text-xs text-indigo-300">
                    {tx.transaction_uid}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-400">{tx.user_email || '—'}</td>
                  <td className="py-3 px-4 text-slate-300">
                    {tx.transaction_type} •{' '}
                    <span className="text-slate-500 text-xs">{tx.merchant_category}</span>
                  </td>
                  <td className="py-3 px-4 font-semibold text-white tabular-nums">
                    {formatCurrency(tx.amount)}
                  </td>
                  <td className="py-3 px-4">
                    <RiskBar score={tx.risk_score} />
                  </td>
                  <td className="py-3 pl-4">
                    <PredictionBadge prediction={tx.prediction} riskLevel={tx.risk_level} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* MODELS */}
      {tab === 'models' && (
        <div className="space-y-6">
          {/* Train New Version Form */}
          <form onSubmit={handleTrainModel} className="glass-card p-6 space-y-4">
            <div className="flex items-center gap-2 text-base font-semibold text-white">
              <Sparkles className="h-5 w-5 text-indigo-400" />
              Train New Versioned Ensemble Model
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="label-text">Version Name (optional)</label>
                <input
                  type="text"
                  value={trainForm.version}
                  onChange={(e) => setTrainForm({ ...trainForm, version: e.target.value })}
                  placeholder="e.g. v1.1.0"
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text">RF Estimators (Trees)</label>
                <input
                  type="number"
                  min="50"
                  max="600"
                  value={trainForm.n_estimators}
                  onChange={(e) => setTrainForm({ ...trainForm, n_estimators: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">RF Max Depth</label>
                <input
                  type="number"
                  min="4"
                  max="40"
                  value={trainForm.max_depth}
                  onChange={(e) => setTrainForm({ ...trainForm, max_depth: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">IF Contamination</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="0.30"
                  value={trainForm.contamination}
                  onChange={(e) => setTrainForm({ ...trainForm, contamination: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
              <input
                type="text"
                value={trainForm.notes}
                onChange={(e) => setTrainForm({ ...trainForm, notes: e.target.value })}
                placeholder="Training notes (optional)..."
                className="input-field flex-1"
              />
              <label className="flex items-center gap-2 text-xs text-slate-300 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trainForm.set_active}
                  onChange={(e) => setTrainForm({ ...trainForm, set_active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-600 bg-navy-950 text-indigo-600"
                />
                Activate immediately
              </label>
              <button type="submit" disabled={training} className="btn-primary text-xs py-2.5 shrink-0">
                {training ? (
                  <>
                    <Spinner size="sm" /> Training...
                  </>
                ) : (
                  'Train Model Version'
                )}
              </button>
            </div>
          </form>

          {/* Saved Models Registry */}
          <div className="glass-card p-5 overflow-x-auto">
            <h3 className="text-base font-semibold text-white mb-4">Registered Model Versions</h3>
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-4">Version</th>
                  <th className="py-2.5 px-4">Precision</th>
                  <th className="py-2.5 px-4">Recall</th>
                  <th className="py-2.5 px-4">F1-Score</th>
                  <th className="py-2.5 px-4">ROC-AUC</th>
                  <th className="py-2.5 px-4">Trained</th>
                  <th className="py-2.5 pl-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {models.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4">
                      <p className="font-mono font-semibold text-white">{m.version}</p>
                      <p className="text-[11px] text-slate-500 max-w-xs truncate">{m.notes}</p>
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-200">
                      {(m.precision * 100).toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-200">
                      {(m.recall * 100).toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 tabular-nums font-semibold text-indigo-300">
                      {(m.f1_score * 100).toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 tabular-nums text-blue-300">
                      {(m.roc_auc * 100).toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400">
                      {formatDateTime(m.trained_at)}
                    </td>
                    <td className="py-3 pl-4 text-right">
                      {m.is_active ? (
                        <span className="badge bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Active
                        </span>
                      ) : (
                        <button
                          onClick={() => handleActivateModel(m.version)}
                          className="btn-secondary text-xs py-1.5 px-3"
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AUDIT LOGS */}
      {tab === 'logs' && (
        <div className="glass-card p-5 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5 px-4">User</th>
                <th className="py-2.5 px-4">Details</th>
                <th className="py-2.5 pl-4 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-4 font-mono text-xs text-indigo-300 whitespace-nowrap">
                    {l.action}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                    {l.user_email || 'system'}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-300">{l.details || '—'}</td>
                  <td className="py-2.5 pl-4 text-right text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(l.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <TransactionModal tx={selectedTx} onClose={() => setSelectedTx(null)} />
    </div>
  )
}

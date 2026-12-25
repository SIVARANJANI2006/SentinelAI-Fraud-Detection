import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Bell, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react'
import api, { extractErrorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  EmptyState,
  Spinner,
  StatusBadge,
  formatCurrency,
  formatDateTime,
} from '../components/UI'

export default function AlertsPage() {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const [alerts, setAlerts] = useState([])
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('All')
  const [severityFilter, setSeverityFilter] = useState('All')
  const [editingId, setEditingId] = useState(null)
  const [editStatus, setEditStatus] = useState('Reviewing')
  const [editNotes, setEditNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const loadAlerts = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/alerts', {
        params: {
          status: statusFilter,
          severity: severityFilter,
        },
      })
      setAlerts(data.items)
      setSummary(data.summary)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load alerts.'))
    } finally {
      setLoading(false)
    }
  }, [statusFilter, severityFilter, toast])

  useEffect(() => {
    loadAlerts()
  }, [loadAlerts])

  const startEdit = (alert) => {
    setEditingId(alert.id)
    setEditStatus(alert.status)
    setEditNotes(alert.admin_notes || '')
  }

  const saveAlertUpdate = async (alertId) => {
    setSaving(true)
    try {
      await api.patch(`/alerts/${alertId}`, {
        status: editStatus,
        admin_notes: editNotes,
      })
      toast.success(`Alert #${alertId} updated to ${editStatus}.`)
      setEditingId(null)
      loadAlerts()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update alert status.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Fraud Alert Center
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {summary?.thresholds
              ? `Triggered when risk ≥ ${summary.thresholds.suspicious_threshold}% (High ≥ ${summary.thresholds.high_risk_threshold}%)`
              : 'Explainable high-risk notifications and investigation workflow'}
          </p>
        </div>
        <button onClick={loadAlerts} className="btn-secondary text-xs py-2">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Alerts
        </button>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="glass-card p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">Open Alerts</p>
            <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{summary.open}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">{summary.critical} Critical</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">Reviewing</p>
            <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">
              {summary.reviewing}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Under investigation</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">Resolved</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
              {summary.resolved}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Closed verified</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">False Positives</p>
            <p className="text-2xl font-bold text-slate-300 mt-1 tabular-nums">
              {summary.false_positive}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Total alerts: {summary.total}</p>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="glass-card p-4 flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {['All', 'Open', 'Reviewing', 'Resolved', 'False Positive'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                statusFilter === st
                  ? 'bg-indigo-600 text-white shadow'
                  : 'bg-navy-950/70 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="input-field w-auto py-1.5 text-xs"
        >
          <option value="All">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
        </select>
      </div>

      {/* Alert List */}
      {loading ? (
        <div className="glass-card py-16 flex flex-col items-center gap-3">
          <Spinner />
          <p className="text-xs text-slate-400">Loading fraud alerts...</p>
        </div>
      ) : alerts.length === 0 ? (
        <div className="glass-card">
          <EmptyState
            icon={Bell}
            title="No alerts match these filters"
            description="Everything looks calm under your selected severity and status criteria."
          />
        </div>
      ) : (
        <div className="space-y-4">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className="glass-card p-5 border-slate-800/90 hover:border-indigo-500/35 transition-all"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div
                    className={`h-11 w-11 rounded-xl border flex items-center justify-center shrink-0 ${
                      alert.severity === 'Critical'
                        ? 'bg-rose-500/20 border-rose-500/35 text-rose-300'
                        : alert.severity === 'High'
                        ? 'bg-orange-500/15 border-orange-500/30 text-orange-300'
                        : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    }`}
                  >
                    {alert.severity === 'Critical' ? (
                      <ShieldAlert className="h-5 w-5" />
                    ) : (
                      <AlertTriangle className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-white">{alert.title}</h3>
                      <StatusBadge status={alert.severity} />
                      <StatusBadge status={alert.status} />
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      <span className="font-mono text-indigo-300">{alert.transaction_uid}</span> •{' '}
                      {formatCurrency(alert.amount)} • {alert.location || 'Unknown location'} •{' '}
                      {formatDateTime(alert.created_at)}
                      {isAdmin && alert.user_email && (
                        <>
                          {' '}
                          • Account: <span className="text-slate-300">{alert.user_email}</span>
                        </>
                      )}
                    </p>

                    <div className="mt-3 rounded-xl bg-navy-950/70 border border-slate-800/80 p-3">
                      <p className="text-[11px] uppercase tracking-wider text-indigo-300 font-semibold mb-1.5">
                        Why This Transaction Was Flagged
                      </p>
                      <ul className="space-y-1 text-xs text-slate-300">
                        {(alert.reasons || []).map((r, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-rose-400 mt-0.5">•</span>
                            <span>{r}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {alert.admin_notes && editingId !== alert.id && (
                      <p className="mt-2.5 text-xs text-emerald-300/90 flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        Reviewer note: {alert.admin_notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* Score & Admin controls */}
                <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Risk Score</p>
                    <p className="text-2xl font-bold text-rose-400 tabular-nums">
                      {Number(alert.risk_score).toFixed(1)}%
                    </p>
                  </div>
                  {isAdmin && editingId !== alert.id && (
                    <button
                      onClick={() => startEdit(alert)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      Manage Alert
                    </button>
                  )}
                </div>
              </div>

              {/* Admin Inline Editor */}
              {isAdmin && editingId === alert.id && (
                <div className="mt-4 pt-4 border-t border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-3 animate-fade-in">
                  <div>
                    <label className="label-text">Alert Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="input-field py-2 text-xs"
                    >
                      <option value="Open">Open</option>
                      <option value="Reviewing">Reviewing</option>
                      <option value="Resolved">Resolved</option>
                      <option value="False Positive">False Positive</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="label-text">Investigation Notes</label>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Add verification notes..."
                      className="input-field py-2 text-xs"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <button
                      onClick={() => saveAlertUpdate(alert.id)}
                      disabled={saving}
                      className="btn-primary text-xs py-2 flex-1"
                    >
                      {saving ? <Spinner size="sm" /> : 'Save'}
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="btn-secondary text-xs py-2"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

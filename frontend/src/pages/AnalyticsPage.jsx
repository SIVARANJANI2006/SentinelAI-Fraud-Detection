import { useEffect, useState } from 'react'
import { Brain, Download, Info, RefreshCw } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import api, { extractErrorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import { Spinner, formatCurrency } from '../components/UI'

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-slate-700 bg-navy-900/95 px-3 py-2 text-xs shadow-2xl">
      <p className="font-semibold text-white mb-1">{label}</p>
      {payload.map((entry) => (
        <div key={entry.name} className="flex items-center justify-between gap-4">
          <span style={{ color: entry.color }}>{entry.name}</span>
          <span className="font-semibold text-white tabular-nums">{entry.value}</span>
        </div>
      ))}
    </div>
  )
}

function MetricRow({ label, ensemble, rf, iso }) {
  const fmt = (v) => (v !== undefined ? `${(Number(v) * 100).toFixed(2)}%` : '—')
  return (
    <tr className="border-b border-slate-800/60 text-sm">
      <td className="py-3 pr-4 text-slate-300 font-medium">{label}</td>
      <td className="py-3 px-4 font-bold text-indigo-300 tabular-nums">{fmt(ensemble)}</td>
      <td className="py-3 px-4 text-blue-300 tabular-nums">{fmt(rf)}</td>
      <td className="py-3 pl-4 text-purple-300 tabular-nums">{fmt(iso)}</td>
    </tr>
  )
}

export default function AnalyticsPage() {
  const [days, setDays] = useState(180)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const toast = useToast()

  const loadAnalytics = async (winDays = days) => {
    setLoading(true)
    try {
      const res = await api.get('/analytics/reports', { params: { days: winDays } })
      setData(res.data)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load analytics reports.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAnalytics(days)
  }, [days])

  const exportCsv = async () => {
    try {
      const res = await api.get('/transactions/export/csv', { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `sentinelai_analytics_report_${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
      toast.success('Analytics CSV report exported.')
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Export failed.'))
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-400">Computing analytics & model reports...</p>
      </div>
    )
  }

  if (!data) return null
  const mr = data.model_report || {}
  const ensM = mr.metrics || {}
  const rfM = mr.random_forest_metrics || {}
  const isoM = mr.isolation_forest_metrics || {}
  const cm = ensM.confusion_matrix || { tn: 0, fp: 0, fn: 0, tp: 0 }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Analytics & ML Performance
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Deep behavioral trends across {data.total_transactions.toLocaleString()} transactions
            and live evaluation metrics
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="input-field w-auto py-2 text-xs"
          >
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
            <option value={180}>Last 180 Days</option>
            <option value={365}>Last 365 Days</option>
          </select>
          <button onClick={() => loadAnalytics(days)} className="btn-secondary text-xs py-2">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button onClick={exportCsv} className="btn-primary text-xs py-2">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Weekly & Monthly Trends */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="glass-card p-5">
          <h2 className="text-base font-semibold text-white">Weekly Fraud Trends</h2>
          <p className="text-xs text-slate-400 mb-4">Last 12 ISO weeks</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weekly_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="week" stroke="#64748B" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748B" tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="normal" name="Normal" stackId="a" fill="#3B82F6" radius={[0, 0, 0, 0]} />
                <Bar
                  dataKey="suspicious"
                  name="Suspicious"
                  stackId="a"
                  fill="#F43F5E"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-5">
          <h2 className="text-base font-semibold text-white">Monthly Transaction Volume</h2>
          <p className="text-xs text-slate-400 mb-4">Dollar volume analyzed per month</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.monthly_trends}>
                <defs>
                  <linearGradient id="gradVol" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748B" tick={{ fontSize: 11 }} />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="volume"
                  name="Volume ($)"
                  stroke="#8B5CF6"
                  strokeWidth={2}
                  fill="url(#gradVol)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Risk Distribution & Hourly Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="glass-card p-5">
          <h2 className="text-base font-semibold text-white">Risk Score Distribution</h2>
          <p className="text-xs text-slate-400 mb-4">Histogram of ML ensemble risk scores</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.risk_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="range" stroke="#64748B" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748B" tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="count" name="Transactions" fill="#6366F1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-5">
          <h2 className="text-base font-semibold text-white">Hourly Fraud Pattern (UTC)</h2>
          <p className="text-xs text-slate-400 mb-4">Highlights late-night anomaly spikes</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.hourly_activity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="hour" stroke="#64748B" tick={{ fontSize: 10 }} interval={2} />
                <YAxis stroke="#64748B" tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="normal"
                  name="Normal"
                  stroke="#06B6D4"
                  fill="#06B6D4"
                  fillOpacity={0.15}
                />
                <Area
                  type="monotone"
                  dataKey="suspicious"
                  name="Suspicious"
                  stroke="#F43F5E"
                  fill="#F43F5E"
                  fillOpacity={0.3}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Analysis */}
      <div className="glass-card p-5 overflow-x-auto">
        <h2 className="text-base font-semibold text-white mb-1">Merchant Category Analysis</h2>
        <p className="text-xs text-slate-400 mb-4">Fraud rate and risk exposure by category</p>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2.5 pr-4">Category</th>
              <th className="py-2.5 px-4">Transactions</th>
              <th className="py-2.5 px-4">Suspicious</th>
              <th className="py-2.5 px-4">Fraud Rate</th>
              <th className="py-2.5 px-4">Avg Risk</th>
              <th className="py-2.5 pl-4 text-right">Volume</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {data.category_analysis.map((cat) => (
              <tr key={cat.category} className="hover:bg-slate-800/30">
                <td className="py-3 pr-4 font-medium text-white">{cat.category}</td>
                <td className="py-3 px-4 text-slate-300 tabular-nums">{cat.count}</td>
                <td className="py-3 px-4 text-rose-400 font-semibold tabular-nums">
                  {cat.suspicious}
                </td>
                <td className="py-3 px-4 text-slate-300 tabular-nums">
                  {cat.fraud_rate.toFixed(1)}%
                </td>
                <td className="py-3 px-4 text-indigo-300 tabular-nums">
                  {cat.avg_risk_score.toFixed(1)}%
                </td>
                <td className="py-3 pl-4 text-right text-slate-200 font-medium tabular-nums">
                  {formatCurrency(cat.volume)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ML MODEL PERFORMANCE REPORT */}
      <div className="glass-card p-6 space-y-6 border-indigo-500/25">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-500/20 to-purple-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                Active Model Evaluation Report ({mr.version || 'v1.0.0'})
              </h2>
              <p className="text-xs text-slate-400">
                {mr.algorithm || 'RandomForest + IsolationForest Ensemble'} •{' '}
                {mr.total_samples?.toLocaleString() || 0} samples (train: {mr.train_samples}, test:{' '}
                {mr.test_samples})
              </p>
            </div>
          </div>
          <span className="badge bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
            Synthetic Labeled Dataset
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Metrics Table */}
          <div className="xl:col-span-2 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-4">Metric</th>
                  <th className="py-2 px-4 text-indigo-300">Ensemble (Active)</th>
                  <th className="py-2 px-4 text-blue-300">Random Forest</th>
                  <th className="py-2 pl-4 text-purple-300">Isolation Forest</th>
                </tr>
              </thead>
              <tbody>
                <MetricRow
                  label="Accuracy"
                  ensemble={ensM.accuracy}
                  rf={rfM.accuracy}
                  iso={isoM.accuracy}
                />
                <MetricRow
                  label="Precision"
                  ensemble={ensM.precision}
                  rf={rfM.precision}
                  iso={isoM.precision}
                />
                <MetricRow
                  label="Recall (Sensitivity)"
                  ensemble={ensM.recall}
                  rf={rfM.recall}
                  iso={isoM.recall}
                />
                <MetricRow
                  label="F1-Score"
                  ensemble={ensM.f1_score}
                  rf={rfM.f1_score}
                  iso={isoM.f1_score}
                />
                <MetricRow
                  label="ROC-AUC"
                  ensemble={ensM.roc_auc}
                  rf={rfM.roc_auc}
                  iso={isoM.roc_auc}
                />
              </tbody>
            </table>
          </div>

          {/* Confusion Matrix */}
          <div className="rounded-xl bg-navy-950/70 border border-slate-800 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
              Ensemble Confusion Matrix
            </p>
            <div className="grid grid-cols-2 gap-2.5 text-center">
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-3">
                <p className="text-[10px] uppercase text-emerald-300">True Negative</p>
                <p className="text-2xl font-bold text-white tabular-nums mt-1">{cm.tn}</p>
              </div>
              <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 p-3">
                <p className="text-[10px] uppercase text-amber-300">False Positive</p>
                <p className="text-2xl font-bold text-white tabular-nums mt-1">{cm.fp}</p>
              </div>
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3">
                <p className="text-[10px] uppercase text-rose-300">False Negative</p>
                <p className="text-2xl font-bold text-white tabular-nums mt-1">{cm.fn}</p>
              </div>
              <div className="rounded-xl bg-blue-500/15 border border-blue-500/30 p-3">
                <p className="text-[10px] uppercase text-blue-300">True Positive</p>
                <p className="text-2xl font-bold text-white tabular-nums mt-1">{cm.tp}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Feature Importances */}
        {mr.feature_importances?.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-white mb-3">
              Top Random Forest Feature Importances
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={mr.feature_importances.slice(0, 10)}
                  layout="vertical"
                  margin={{ left: 40, right: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                  <XAxis type="number" stroke="#64748B" tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="feature"
                    stroke="#94A3B8"
                    tick={{ fontSize: 11 }}
                    width={150}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="importance" name="Importance" fill="#3B82F6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="flex items-start gap-2 text-xs text-slate-400 bg-navy-950/70 border border-slate-800 rounded-xl p-3.5">
          <Info className="h-4 w-4 text-indigo-400 shrink-0 mt-0.5" />
          <p>
            {mr.disclaimer ||
              'Evaluation metrics are computed on a held-out split of a synthetic labeled transaction dataset. They do not guarantee real-world banking performance.'}
          </p>
        </div>
      </div>
    </div>
  )
}

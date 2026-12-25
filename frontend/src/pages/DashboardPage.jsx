import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  DollarSign,
  Percent,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import api, { extractErrorMessage } from '../services/api'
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

const PIE_COLORS = ['#3B82F6', '#8B5CF6', '#06B6D4', '#6366F1', '#10B981', '#F59E0B']

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-slate-700/80 bg-navy-900/95 px-3.5 py-2.5 shadow-2xl text-xs">
      <p className="font-semibold text-white mb-1.5">{label}</p>
      {payload.map((entry) => (
        <div key={entry.name} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
          <span className="font-semibold text-white tabular-nums">{entry.value}</span>
        </div>
      ))}
    </div>
  )
}

export default function DashboardPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [trendMode, setTrendMode] = useState('monthly')
  const [selectedTx, setSelectedTx] = useState(null)
  const toast = useToast()

  const loadDashboard = async (showSpinner = true) => {
    if (showSpinner) setLoading(true)
    try {
      const res = await api.get('/analytics/dashboard')
      setData(res.data)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load dashboard data.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboard()
  }, [])

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-400">Loading real-time monitoring metrics...</p>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="glass-card p-8 text-center">
        <p className="text-slate-300">Could not load dashboard metrics.</p>
        <button onClick={() => loadDashboard()} className="btn-primary mt-4">
          Retry
        </button>
      </div>
    )
  }

  const { kpis, daily_trend, monthly_trend, type_distribution, recent_transactions, thresholds } =
    data
  const trendData = trendMode === 'daily' ? daily_trend : monthly_trend
  const xKey = trendMode === 'daily' ? 'date' : 'month'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Monitoring Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {data.scope === 'all' ? 'System-wide' : 'Your account'} live transaction intelligence •
            Flagged ≥ {thresholds.suspicious_threshold}% risk
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button onClick={() => loadDashboard(false)} className="btn-secondary text-xs py-2">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <Link to="/analyze" className="btn-primary text-xs py-2">
            <Activity className="h-3.5 w-3.5" /> Analyze New
          </Link>
        </div>
      </div>

      {/* Alert Banner if critical alerts open */}
      {kpis.critical_alerts > 0 && (
        <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-r from-rose-500/15 via-rose-500/10 to-transparent p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-300 shrink-0">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                {kpis.critical_alerts} Critical Risk Alert{kpis.critical_alerts > 1 ? 's' : ''}{' '}
                Require Review
              </p>
              <p className="text-xs text-rose-200/80">
                Total open alerts: {kpis.open_alerts} • Flagged exposure:{' '}
                {formatCurrency(kpis.flagged_amount)}
              </p>
            </div>
          </div>
          <Link to="/alerts" className="btn-danger text-xs py-2 shrink-0">
            Review Alerts <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard
          title="Total Transactions"
          value={kpis.total_transactions.toLocaleString()}
          subtitle={`Avg risk score: ${kpis.average_risk_score}%`}
          icon={Activity}
          accent="blue"
        />
        <StatCard
          title="Normal Transactions"
          value={kpis.normal_transactions.toLocaleString()}
          subtitle="Cleared below threshold"
          icon={ShieldCheck}
          accent="emerald"
        />
        <StatCard
          title="Suspicious Flagged"
          value={kpis.suspicious_transactions.toLocaleString()}
          subtitle={`${kpis.open_alerts} open alerts`}
          icon={ShieldAlert}
          accent="rose"
        />
        <StatCard
          title="Fraud Detection Rate"
          value={`${kpis.fraud_detection_rate.toFixed(2)}%`}
          subtitle="Flagged / Total records"
          icon={Percent}
          accent="amber"
        />
        <StatCard
          title="Total Amount Analyzed"
          value={formatCurrency(kpis.total_amount_analyzed)}
          subtitle={`Flagged: ${formatCurrency(kpis.flagged_amount)}`}
          icon={DollarSign}
          accent="purple"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Fraud Trend Area Chart */}
        <div className="glass-card p-5 xl:col-span-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-white">Fraud & Transaction Trend</h2>
              <p className="text-xs text-slate-400">
                Normal vs suspicious volume over {trendMode === 'daily' ? 'the last 30 days' : 'all months'}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-navy-950/90 border border-slate-800 p-1">
              {['daily', 'monthly'].map((m) => (
                <button
                  key={m}
                  onClick={() => setTrendMode(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-all ${
                    trendMode === m
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradNormal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradSusp" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey={xKey} stroke="#64748B" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748B" tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#94A3B8' }} />
                <Area
                  type="monotone"
                  dataKey="normal"
                  name="Normal"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  fill="url(#gradNormal)"
                />
                <Area
                  type="monotone"
                  dataKey="suspicious"
                  name="Suspicious"
                  stroke="#F43F5E"
                  strokeWidth={2}
                  fill="url(#gradSusp)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Transaction Type Distribution */}
        <div className="glass-card p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-white">Type Distribution</h2>
            <p className="text-xs text-slate-400">Breakdown by payment channel</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={type_distribution}
                  dataKey="count"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                  strokeWidth={0}
                >
                  {type_distribution.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-2 flex-1">
            {type_distribution.slice(0, 6).map((item, idx) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-300">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  {item.name}
                </span>
                <span className="text-slate-400 tabular-nums">
                  <strong className="text-white">{item.count}</strong> tx •{' '}
                  <span className="text-rose-400">{item.suspicious} flagged</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Volume Bar Chart + Recent Transactions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="glass-card p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-white">Channel Risk Exposure</h2>
            <p className="text-xs text-slate-400">Suspicious count per payment channel</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={type_distribution}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                <XAxis type="number" stroke="#64748B" tick={{ fontSize: 11 }} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  stroke="#94A3B8"
                  tick={{ fontSize: 11 }}
                  width={95}
                />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="suspicious" name="Suspicious" fill="#8B5CF6" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Transactions */}
        <div className="glass-card p-5 xl:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Recent Transactions</h2>
              <p className="text-xs text-slate-400">Click any row to inspect AI explainability</p>
            </div>
            <Link
              to="/transactions"
              className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">ID</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Risk Score</th>
                  <th className="py-2.5 px-3">Prediction</th>
                  <th className="py-2.5 pl-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recent_transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => setSelectedTx(tx)}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 pr-3 font-mono text-xs text-indigo-300 font-medium whitespace-nowrap">
                      {tx.transaction_uid}
                    </td>
                    <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                      <div>{tx.transaction_type}</div>
                      <div className="text-[11px] text-slate-500">{tx.merchant_category}</div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-white tabular-nums whitespace-nowrap">
                      {formatCurrency(tx.amount)}
                    </td>
                    <td className="py-3 px-3">
                      <RiskBar score={tx.risk_score} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <PredictionBadge prediction={tx.prediction} riskLevel={tx.risk_level} />
                    </td>
                    <td className="py-3 pl-3 text-right text-xs text-slate-400 whitespace-nowrap">
                      {formatDateTime(tx.transaction_timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {recent_transactions.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-400 flex flex-col items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-slate-500" />
              No transactions analyzed yet. Submit your first transaction!
            </div>
          )}
        </div>
      </div>

      <TransactionModal tx={selectedTx} onClose={() => setSelectedTx(null)} />
    </div>
  )
}

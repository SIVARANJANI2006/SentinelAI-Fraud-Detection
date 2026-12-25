import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  X,
  Globe,
  Smartphone,
  Clock,
  MapPin,
  Cpu,
} from 'lucide-react'

export function Spinner({ size = 'md' }) {
  const sizes = { sm: 'h-4 w-4', md: 'h-6 w-6', lg: 'h-9 w-9' }
  return <Loader2 className={`${sizes[size]} animate-spin text-indigo-400`} />
}

export function formatCurrency(value) {
  const num = Number(value || 0)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: num >= 10000 ? 0 : 2,
  }).format(num)
}

export function formatDateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function StatCard({ title, value, subtitle, icon: Icon, trend, accent = 'blue' }) {
  const accents = {
    blue: 'from-blue-500/20 to-indigo-500/5 border-blue-500/25 text-blue-400',
    purple: 'from-purple-500/20 to-indigo-500/5 border-purple-500/25 text-purple-400',
    emerald: 'from-emerald-500/20 to-teal-500/5 border-emerald-500/25 text-emerald-400',
    rose: 'from-rose-500/20 to-orange-500/5 border-rose-500/25 text-rose-400',
    amber: 'from-amber-500/20 to-yellow-500/5 border-amber-500/25 text-amber-400',
  }

  return (
    <div className="glass-card-hover p-5 relative overflow-hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <p className="mt-2 text-2xl sm:text-[26px] font-bold text-white tabular-nums tracking-tight truncate">
            {value}
          </p>
          {subtitle && <p className="mt-1.5 text-xs text-slate-400">{subtitle}</p>}
          {trend && <div className="mt-2 text-xs font-medium">{trend}</div>}
        </div>
        {Icon && (
          <div
            className={`shrink-0 h-11 w-11 rounded-xl border bg-gradient-to-br flex items-center justify-center ${accents[accent]}`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  )
}

export function PredictionBadge({ prediction, riskLevel }) {
  if (prediction === 'Suspicious') {
    const isHigh = riskLevel === 'High'
    return (
      <span
        className={`badge ${
          isHigh
            ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
        }`}
      >
        {isHigh ? <ShieldAlert className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
        Suspicious
      </span>
    )
  }
  return (
    <span className="badge bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
      <ShieldCheck className="h-3.5 w-3.5" />
      Normal
    </span>
  )
}

export function StatusBadge({ status }) {
  const styles = {
    Open: 'bg-rose-500/15 text-rose-300 border border-rose-500/30',
    Reviewing: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
    Resolved: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30',
    'False Positive': 'bg-slate-700/60 text-slate-300 border border-slate-600/50',
    Critical: 'bg-rose-600/25 text-rose-200 border border-rose-500/40',
    High: 'bg-orange-500/20 text-orange-300 border border-orange-500/35',
    Medium: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
    Low: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30',
  }
  return (
    <span className={`badge ${styles[status] || 'bg-slate-700 text-slate-200'}`}>{status}</span>
  )
}

export function RiskBar({ score }) {
  const val = Math.max(0, Math.min(100, Number(score || 0)))
  const color =
    val >= 75
      ? 'from-rose-500 to-red-400'
      : val >= 50
      ? 'from-amber-500 to-orange-400'
      : 'from-emerald-500 to-teal-400'
  return (
    <div className="flex items-center gap-2.5 min-w-[110px]">
      <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${color} transition-all duration-500`}
          style={{ width: `${val}%` }}
        />
      </div>
      <span className="text-xs font-semibold text-slate-200 tabular-nums w-11 text-right">
        {val.toFixed(1)}%
      </span>
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
      {Icon && (
        <div className="h-14 w-14 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-center justify-center text-slate-400 mb-4">
          <Icon className="h-7 w-7" />
        </div>
      )}
      <h3 className="text-base font-semibold text-white">{title}</h3>
      <p className="mt-1 text-sm text-slate-400 max-w-md">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function TransactionModal({ tx, onClose }) {
  if (!tx) return null
  const isSusp = tx.prediction === 'Suspicious'
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="glass-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 border-slate-700/80"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-bold text-white">{tx.transaction_uid}</h2>
              <PredictionBadge prediction={tx.prediction} riskLevel={tx.risk_level} />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {formatDateTime(tx.transaction_timestamp)} • Model {tx.model_version} • Source:{' '}
              <span className="uppercase">{tx.source}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scores */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <div
            className={`rounded-xl border p-4 ${
              isSusp
                ? 'bg-rose-500/10 border-rose-500/30'
                : 'bg-emerald-500/10 border-emerald-500/30'
            }`}
          >
            <p className="text-xs text-slate-400 uppercase tracking-wider">Ensemble Risk</p>
            <p className="mt-1 text-2xl font-bold text-white tabular-nums">
              {Number(tx.risk_score).toFixed(1)}%
            </p>
            <p className="text-xs text-slate-300 mt-0.5">{tx.risk_level} Risk</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-950/60 p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wider">Random Forest</p>
            <p className="mt-1 text-2xl font-bold text-blue-400 tabular-nums">
              {Number(tx.rf_score).toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 mt-0.5">70% weight</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-navy-950/60 p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wider">Isolation Forest</p>
            <p className="mt-1 text-2xl font-bold text-purple-400 tabular-nums">
              {Number(tx.iso_score).toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 mt-0.5">30% weight</p>
          </div>
        </div>

        {/* Details grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-5 text-sm">
          <DetailItem label="Amount" value={formatCurrency(tx.amount)} highlight />
          <DetailItem label="Type" value={tx.transaction_type} />
          <DetailItem label="Merchant" value={tx.merchant_category} />
          <DetailItem icon={MapPin} label="Location" value={tx.location || '—'} />
          <DetailItem icon={Smartphone} label="Device" value={`${tx.device_type}${tx.is_new_device ? ' (New)' : ''}`} />
          <DetailItem icon={Globe} label="Cross-Border" value={tx.is_international ? 'International' : 'Domestic'} />
          <DetailItem label="24h Velocity" value={`${tx.tx_count_last_24h} txns`} />
          <DetailItem label="30d Avg Spend" value={formatCurrency(tx.avg_amount_last_30d)} />
          <DetailItem icon={Clock} label="Account Age" value={`${tx.account_age_days} days`} />
        </div>

        {/* Explainability */}
        <div className="mt-6 rounded-xl border border-slate-800 bg-navy-950/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300 mb-3">
            <Cpu className="h-4 w-4" />
            AI Explanation & Risk Factors
          </div>
          <ul className="space-y-2">
            {(tx.risk_reasons || []).map((reason, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-200">
                {isSusp ? (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

function DetailItem({ label, value, icon: Icon, highlight }) {
  return (
    <div className="rounded-lg bg-slate-900/60 border border-slate-800/70 p-3">
      <p className="text-[11px] uppercase tracking-wider text-slate-500 flex items-center gap-1">
        {Icon && <Icon className="h-3 w-3" />}
        {label}
      </p>
      <p className={`mt-1 font-semibold truncate ${highlight ? 'text-white text-base tabular-nums' : 'text-slate-200'}`}>
        {value}
      </p>
    </div>
  )
}

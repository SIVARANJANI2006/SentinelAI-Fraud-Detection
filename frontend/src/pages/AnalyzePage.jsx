import { useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react'
import api, { extractErrorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import {
  PredictionBadge,
  RiskBar,
  Spinner,
  TransactionModal,
  formatCurrency,
} from '../components/UI'

const TX_TYPES = [
  'UPI',
  'Card',
  'Bank Transfer',
  'Online Payment',
  'Wire Transfer',
  'ATM Withdrawal',
]

const MERCHANTS = [
  'Grocery',
  'Electronics',
  'Travel',
  'Crypto',
  'Gambling',
  'Utilities',
  'Retail',
  'Healthcare',
  'Food & Dining',
  'P2P Transfer',
]

const DEVICES = ['Mobile', 'Web', 'POS', 'ATM', 'Unknown']

const INITIAL_FORM = {
  amount: '245.50',
  transaction_type: 'UPI',
  merchant_category: 'Grocery',
  location: 'Mumbai, IN',
  device_type: 'Mobile',
  is_international: false,
  is_new_device: false,
  transaction_hour: new Date().getUTCHours(),
  account_age_days: '480',
  tx_count_last_24h: '2',
  avg_amount_last_30d: '190',
  distance_from_home_km: '8',
}

export default function AnalyzePage() {
  const [tab, setTab] = useState('single') // single | csv
  const [form, setForm] = useState(INITIAL_FORM)
  const [analyzing, setAnalyzing] = useState(false)
  const [result, setResult] = useState(null)

  const [csvFile, setCsvFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [batchSummary, setBatchSummary] = useState(null)
  const [dragOver, setDragOver] = useState(false)
  const [selectedTx, setSelectedTx] = useState(null)
  const fileInputRef = useRef(null)

  const toast = useToast()

  const applyPreset = (preset) => {
    setResult(null)
    if (preset === 'normal') {
      setForm({
        amount: '92.40',
        transaction_type: 'UPI',
        merchant_category: 'Grocery',
        location: 'Mumbai, IN',
        device_type: 'Mobile',
        is_international: false,
        is_new_device: false,
        transaction_hour: 14,
        account_age_days: '720',
        tx_count_last_24h: '2',
        avg_amount_last_30d: '120',
        distance_from_home_km: '4',
      })
    } else if (preset === 'suspicious') {
      setForm({
        amount: '8750.00',
        transaction_type: 'Wire Transfer',
        merchant_category: 'Crypto',
        location: 'Lagos, NG',
        device_type: 'Unknown',
        is_international: true,
        is_new_device: true,
        transaction_hour: 2,
        account_age_days: '18',
        tx_count_last_24h: '12',
        avg_amount_last_30d: '160',
        distance_from_home_km: '7400',
      })
    } else if (preset === 'borderline') {
      setForm({
        amount: '1850.00',
        transaction_type: 'Card',
        merchant_category: 'Travel',
        location: 'Dubai, AE',
        device_type: 'Web',
        is_international: true,
        is_new_device: false,
        transaction_hour: 22,
        account_age_days: '310',
        tx_count_last_24h: '5',
        avg_amount_last_30d: '420',
        distance_from_home_km: '1930',
      })
    }
  }

  const handleAnalyzeSingle = async (e) => {
    e.preventDefault()
    setAnalyzing(true)
    try {
      const payload = {
        amount: parseFloat(form.amount),
        transaction_type: form.transaction_type,
        merchant_category: form.merchant_category,
        location: form.location,
        device_type: form.device_type,
        is_international: form.is_international,
        is_new_device: form.is_new_device,
        transaction_hour: parseInt(form.transaction_hour, 10),
        account_age_days: parseInt(form.account_age_days, 10) || 0,
        tx_count_last_24h: parseInt(form.tx_count_last_24h, 10) || 0,
        avg_amount_last_30d: parseFloat(form.avg_amount_last_30d) || 0,
        distance_from_home_km: parseFloat(form.distance_from_home_km) || 0,
      }
      const { data } = await api.post('/transactions/analyze', payload)
      setResult(data)
      if (data.prediction === 'Suspicious') {
        toast.warning(`Suspicious transaction flagged (${data.risk_score}% risk). Alert created.`)
      } else {
        toast.success(`Transaction cleared as Normal (${data.risk_score}% risk).`)
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to analyze transaction.'))
    } finally {
      setAnalyzing(false)
    }
  }

  const handleFileSelect = (file) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.csv')) {
      toast.error('Please select a valid .csv file.')
      return
    }
    setCsvFile(file)
    setBatchSummary(null)
  }

  const handleUploadCsv = async () => {
    if (!csvFile) {
      toast.error('Please choose a CSV file first.')
      return
    }
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', csvFile)
      const { data } = await api.post('/transactions/upload-csv', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setBatchSummary(data)
      toast.success(
        `Processed ${data.processed_rows} rows — ${data.suspicious_count} suspicious flagged.`
      )
    } catch (err) {
      toast.error(extractErrorMessage(err, 'CSV batch analysis failed.'))
    } finally {
      setUploading(false)
    }
  }

  const downloadSampleCsv = async () => {
    try {
      const res = await api.get('/transactions/sample-csv', { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', 'sample_transactions.csv')
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to download sample CSV.'))
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Transaction Analysis
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Score individual transactions or batch-process CSV datasets using the active ML ensemble
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-navy-900 border border-slate-800 p-1">
          <button
            onClick={() => setTab('single')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              tab === 'single'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Activity className="h-3.5 w-3.5" /> Single Analysis
          </button>
          <button
            onClick={() => setTab('csv')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              tab === 'csv'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Batch CSV Upload
          </button>
        </div>
      </div>

      {/* SINGLE TRANSACTION TAB */}
      {tab === 'single' && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <form onSubmit={handleAnalyzeSingle} className="glass-card p-6 xl:col-span-3 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <h2 className="text-base font-semibold text-white">Transaction Details</h2>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] uppercase tracking-wider text-slate-500">Presets:</span>
                <button
                  type="button"
                  onClick={() => applyPreset('normal')}
                  className="text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20"
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('borderline')}
                  className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-300 border border-amber-500/25 hover:bg-amber-500/20"
                >
                  Borderline
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('suspicious')}
                  className="text-xs px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-300 border border-rose-500/25 hover:bg-rose-500/20"
                >
                  High Risk
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label-text">Amount (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">Transaction Type</label>
                <select
                  value={form.transaction_type}
                  onChange={(e) => setForm({ ...form, transaction_type: e.target.value })}
                  className="input-field"
                >
                  {TX_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text">Merchant Category</label>
                <select
                  value={form.merchant_category}
                  onChange={(e) => setForm({ ...form, merchant_category: e.target.value })}
                  className="input-field"
                >
                  {MERCHANTS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text">Location</label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="input-field"
                  placeholder="Mumbai, IN"
                />
              </div>
              <div>
                <label className="label-text">Device Type</label>
                <select
                  value={form.device_type}
                  onChange={(e) => setForm({ ...form, device_type: e.target.value })}
                  className="input-field"
                >
                  {DEVICES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text">Transaction Hour (UTC 0–23)</label>
                <input
                  type="number"
                  min="0"
                  max="23"
                  value={form.transaction_hour}
                  onChange={(e) => setForm({ ...form, transaction_hour: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">30-Day Average Spend (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.avg_amount_last_30d}
                  onChange={(e) => setForm({ ...form, avg_amount_last_30d: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">Transactions in Last 24h</label>
                <input
                  type="number"
                  min="0"
                  value={form.tx_count_last_24h}
                  onChange={(e) => setForm({ ...form, tx_count_last_24h: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">Account Age (Days)</label>
                <input
                  type="number"
                  min="0"
                  value={form.account_age_days}
                  onChange={(e) => setForm({ ...form, account_age_days: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="label-text">Distance From Home (km)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.distance_from_home_km}
                  onChange={(e) => setForm({ ...form, distance_from_home_km: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.is_international}
                  onChange={(e) => setForm({ ...form, is_international: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-600 bg-navy-950 text-indigo-600 focus:ring-indigo-500"
                />
                International / Cross-Border
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.is_new_device}
                  onChange={(e) => setForm({ ...form, is_new_device: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-600 bg-navy-950 text-indigo-600 focus:ring-indigo-500"
                />
                Unrecognized / New Device
              </label>
            </div>

            <button type="submit" disabled={analyzing} className="btn-primary w-full py-3">
              {analyzing ? (
                <>
                  <Spinner size="sm" /> Running ML Ensemble...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Analyze Transaction
                </>
              )}
            </button>
          </form>

          {/* Prediction Result Panel */}
          <div className="glass-card p-6 xl:col-span-2 flex flex-col">
            <h2 className="text-base font-semibold text-white pb-4 border-b border-slate-800">
              AI Risk Assessment
            </h2>

            {!result ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
                <div className="h-16 w-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center text-indigo-400 mb-4">
                  <Cpu className="h-8 w-8" />
                </div>
                <p className="text-sm font-medium text-slate-200">Awaiting Transaction</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Submit transaction details or try a quick preset to inspect the ensemble score,
                  model breakdown, and risk explanation.
                </p>
              </div>
            ) : (
              <div className="space-y-5 mt-5 animate-fade-in">
                <div
                  className={`rounded-2xl border p-5 text-center ${
                    result.prediction === 'Suspicious'
                      ? 'bg-gradient-to-br from-rose-500/15 to-orange-500/5 border-rose-500/35 shadow-glow-red'
                      : 'bg-gradient-to-br from-emerald-500/15 to-teal-500/5 border-emerald-500/35'
                  }`}
                >
                  <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-navy-950/60 border border-white/10 mb-2">
                    {result.prediction === 'Suspicious' ? (
                      <ShieldAlert className="h-6 w-6 text-rose-400" />
                    ) : (
                      <ShieldCheck className="h-6 w-6 text-emerald-400" />
                    )}
                  </div>
                  <p className="text-4xl font-extrabold text-white tabular-nums">
                    {Number(result.risk_score).toFixed(1)}%
                  </p>
                  <div className="mt-2 flex items-center justify-center gap-2">
                    <PredictionBadge prediction={result.prediction} riskLevel={result.risk_level} />
                    <span className="text-xs text-slate-400">{result.risk_level} Risk</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 mt-2">
                    {result.transaction_uid} • Model {result.model_version}
                  </p>
                </div>

                {/* Model Breakdown */}
                <div className="space-y-3 rounded-xl bg-navy-950/70 border border-slate-800 p-4">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    Ensemble Model Breakdown
                  </p>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300">Random Forest Classifier (70%)</span>
                      <span className="text-blue-400 font-semibold tabular-nums">
                        {Number(result.rf_score).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-blue-600 to-indigo-400 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, result.rf_score)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-300">Isolation Forest Anomaly (30%)</span>
                      <span className="text-purple-400 font-semibold tabular-nums">
                        {Number(result.iso_score).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-purple-600 to-fuchsia-400 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, result.iso_score)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Explanations */}
                <div className="rounded-xl bg-navy-950/70 border border-slate-800 p-4">
                  <p className="text-[11px] uppercase tracking-wider text-indigo-300 font-semibold mb-2.5">
                    Why This Score Was Assigned
                  </p>
                  <ul className="space-y-2">
                    {(result.risk_reasons || []).map((reason, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-slate-200">
                        {result.prediction === 'Suspicious' ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BATCH CSV TAB */}
      {tab === 'csv' && (
        <div className="space-y-6">
          <div className="glass-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Batch CSV Dataset Upload</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Required column: <code className="text-indigo-300">amount</code>. Optional:
                  transaction_id, transaction_type, merchant_category, location, is_international,
                  device_type, is_new_device, account_age_days, tx_count_last_24h,
                  avg_amount_last_30d, distance_from_home_km, timestamp.
                </p>
              </div>
              <button onClick={downloadSampleCsv} className="btn-secondary text-xs py-2 shrink-0">
                <Download className="h-3.5 w-3.5" /> Download Sample CSV
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                handleFileSelect(e.dataTransfer.files?.[0])
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all ${
                dragOver
                  ? 'border-indigo-400 bg-indigo-500/10'
                  : 'border-slate-700/80 hover:border-indigo-500/50 bg-navy-950/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
              />
              <div className="h-14 w-14 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-400 mb-3">
                <Upload className="h-6 w-6" />
              </div>
              {csvFile ? (
                <>
                  <p className="text-sm font-semibold text-white">{csvFile.name}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {(csvFile.size / 1024).toFixed(1)} KB • Ready to analyze
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-white">
                    Drop your CSV file here or click to browse
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Max 10 MB • Up to 5,000 rows</p>
                </>
              )}
            </div>

            <div className="flex justify-end gap-3">
              {csvFile && (
                <button
                  onClick={() => {
                    setCsvFile(null)
                    setBatchSummary(null)
                  }}
                  className="btn-secondary text-sm"
                >
                  Clear
                </button>
              )}
              <button
                onClick={handleUploadCsv}
                disabled={!csvFile || uploading}
                className="btn-primary text-sm"
              >
                {uploading ? (
                  <>
                    <Spinner size="sm" /> Analyzing Batch...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> Upload & Analyze CSV
                  </>
                )}
              </button>
            </div>
          </div>

          {batchSummary && (
            <div className="space-y-4 animate-fade-in">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="glass-card p-4">
                  <p className="text-[11px] uppercase text-slate-400">Processed</p>
                  <p className="text-2xl font-bold text-white mt-1 tabular-nums">
                    {batchSummary.processed_rows}
                  </p>
                </div>
                <div className="glass-card p-4">
                  <p className="text-[11px] uppercase text-slate-400">Normal</p>
                  <p className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
                    {batchSummary.normal_count}
                  </p>
                </div>
                <div className="glass-card p-4">
                  <p className="text-[11px] uppercase text-slate-400">Suspicious</p>
                  <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">
                    {batchSummary.suspicious_count}
                  </p>
                </div>
                <div className="glass-card p-4">
                  <p className="text-[11px] uppercase text-slate-400">Alerts Created</p>
                  <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">
                    {batchSummary.alerts_created}
                  </p>
                </div>
                <div className="glass-card p-4">
                  <p className="text-[11px] uppercase text-slate-400">Skipped Rows</p>
                  <p className="text-2xl font-bold text-slate-300 mt-1 tabular-nums">
                    {batchSummary.skipped_rows}
                  </p>
                </div>
              </div>

              {batchSummary.sample_errors?.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                  <p className="font-semibold mb-1">Validation warnings:</p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {batchSummary.sample_errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="glass-card p-5 overflow-x-auto">
                <h3 className="text-sm font-semibold text-white mb-3">
                  Batch Results Preview ({batchSummary.filename})
                </h3>
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3">Merchant</th>
                      <th className="py-2 px-3">Amount</th>
                      <th className="py-2 px-3">Risk Score</th>
                      <th className="py-2 pl-3">Prediction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {batchSummary.results.map((tx) => (
                      <tr
                        key={tx.id}
                        onClick={() => setSelectedTx(tx)}
                        className="hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-2.5 pr-3 font-mono text-xs text-indigo-300">
                          {tx.transaction_uid}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{tx.transaction_type}</td>
                        <td className="py-2.5 px-3 text-slate-400">{tx.merchant_category}</td>
                        <td className="py-2.5 px-3 font-semibold text-white tabular-nums">
                          {formatCurrency(tx.amount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <RiskBar score={tx.risk_score} />
                        </td>
                        <td className="py-2.5 pl-3">
                          <PredictionBadge prediction={tx.prediction} riskLevel={tx.risk_level} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <TransactionModal tx={selectedTx} onClose={() => setSelectedTx(null)} />
    </div>
  )
}

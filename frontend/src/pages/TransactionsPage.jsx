import { useCallback, useEffect, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ListFilter,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import api, { extractErrorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import {
  EmptyState,
  PredictionBadge,
  RiskBar,
  Spinner,
  TransactionModal,
  formatCurrency,
  formatDateTime,
} from '../components/UI'

export default function TransactionsPage() {
  const [data, setData] = useState({ items: [], total: 0, page: 1, total_pages: 1 })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [prediction, setPrediction] = useState('All')
  const [riskLevel, setRiskLevel] = useState('All')
  const [txType, setTxType] = useState('All')
  const [sortBy, setSortBy] = useState('transaction_timestamp')
  const [sortDir, setSortDir] = useState('desc')
  const [page, setPage] = useState(1)
  const [exporting, setExporting] = useState(false)
  const [selectedTx, setSelectedTx] = useState(null)

  const toast = useToast()

  const fetchTransactions = useCallback(async () => {
    setLoading(true)
    try {
      const { data: res } = await api.get('/transactions', {
        params: {
          search: search || undefined,
          prediction,
          risk_level: riskLevel,
          transaction_type: txType,
          sort_by: sortBy,
          sort_dir: sortDir,
          page,
          page_size: 15,
        },
      })
      setData(res)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load transactions.'))
    } finally {
      setLoading(false)
    }
  }, [search, prediction, riskLevel, txType, sortBy, sortDir, page, toast])

  useEffect(() => {
    const timer = setTimeout(fetchTransactions, 180)
    return () => clearTimeout(timer)
  }, [fetchTransactions])

  const handleExportCsv = async () => {
    setExporting(true)
    try {
      const res = await api.get('/transactions/export/csv', {
        params: {
          search: search || undefined,
          prediction,
          risk_level: riskLevel,
          transaction_type: txType,
        },
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `fraud_transactions_${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
      toast.success('CSV report downloaded.')
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to export CSV.'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Transactions Ledger
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {data.total.toLocaleString()} scored records • Click any row for model breakdown and risk
            explanation
          </p>
        </div>
        <button onClick={handleExportCsv} disabled={exporting} className="btn-secondary text-xs py-2.5">
          {exporting ? <Spinner size="sm" /> : <Download className="h-4 w-4" />} Export CSV Report
        </button>
      </div>

      {/* Filters */}
      <div className="glass-card p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1)
              setSearch(e.target.value)
            }}
            placeholder="Search ID, merchant, location, type..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={prediction}
          onChange={(e) => {
            setPage(1)
            setPrediction(e.target.value)
          }}
          className="input-field"
        >
          <option value="All">All Predictions</option>
          <option value="Normal">Normal</option>
          <option value="Suspicious">Suspicious</option>
        </select>
        <select
          value={riskLevel}
          onChange={(e) => {
            setPage(1)
            setRiskLevel(e.target.value)
          }}
          className="input-field"
        >
          <option value="All">All Risk Levels</option>
          <option value="High">High Risk</option>
          <option value="Medium">Medium Risk</option>
          <option value="Low">Low Risk</option>
        </select>
        <select
          value={txType}
          onChange={(e) => {
            setPage(1)
            setTxType(e.target.value)
          }}
          className="input-field"
        >
          <option value="All">All Channels</option>
          <option value="UPI">UPI</option>
          <option value="Card">Card</option>
          <option value="Bank Transfer">Bank Transfer</option>
          <option value="Online Payment">Online Payment</option>
          <option value="Wire Transfer">Wire Transfer</option>
          <option value="ATM Withdrawal">ATM Withdrawal</option>
        </select>
      </div>

      {/* Sort Row */}
      <div className="flex items-center justify-between text-xs text-slate-400 px-1">
        <span className="flex items-center gap-1.5">
          <SlidersHorizontal className="h-3.5 w-3.5" /> Sort by:
        </span>
        <div className="flex items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-navy-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none"
          >
            <option value="transaction_timestamp">Timestamp</option>
            <option value="risk_score">Risk Score</option>
            <option value="amount">Amount</option>
          </select>
          <button
            onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
            className="bg-navy-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 hover:border-indigo-500/40"
          >
            {sortDir === 'desc' ? '↓ Desc' : '↑ Asc'}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center gap-3">
            <Spinner />
            <p className="text-xs text-slate-400">Loading transactions...</p>
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={ListFilter}
            title="No matching transactions"
            description="Try adjusting your search query or filters to see more results."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-navy-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Transaction ID</th>
                  <th className="py-3 px-4">Channel & Merchant</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Risk Score</th>
                  <th className="py-3 px-4">Prediction</th>
                  <th className="py-3 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => setSelectedTx(tx)}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs text-indigo-300 font-medium whitespace-nowrap">
                      {tx.transaction_uid}
                      <span className="block text-[10px] text-slate-500 font-sans uppercase mt-0.5">
                        {tx.source} • {tx.model_version}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="text-slate-200 font-medium">{tx.transaction_type}</p>
                      <p className="text-xs text-slate-500">{tx.merchant_category}</p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                      {tx.location || '—'}
                      {tx.is_international && (
                        <span className="ml-1.5 text-[10px] text-purple-300 bg-purple-500/15 px-1.5 py-0.5 rounded">
                          INTL
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-white tabular-nums whitespace-nowrap">
                      {formatCurrency(tx.amount)}
                    </td>
                    <td className="py-3.5 px-4">
                      <RiskBar score={tx.risk_score} />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <PredictionBadge prediction={tx.prediction} riskLevel={tx.risk_level} />
                    </td>
                    <td className="py-3.5 px-4 text-right text-xs text-slate-400 whitespace-nowrap">
                      {formatDateTime(tx.transaction_timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3.5 border-t border-slate-800 text-xs text-slate-400">
            <span>
              Page <strong className="text-white">{data.page}</strong> of{' '}
              <strong className="text-white">{data.total_pages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                disabled={page >= data.total_pages}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <TransactionModal tx={selectedTx} onClose={() => setSelectedTx(null)} />
    </div>
  )
}

import { ChevronDown, ChevronUp, History, Search, Trash2 } from 'lucide-react';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { RiskIndicator } from '../components/RiskBadge';
import { clearAllHistory, deleteHistoryRecord, fetchHistory } from '../lib/api';
import type { PageId, PredictionRecord } from '../types/api';

interface HistoryPageProps {
  onNavigate: (page: PageId) => void;
}

export function HistoryPage({ onNavigate }: HistoryPageProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [prediction, setPrediction] = useState('');
  const [riskStatus, setRiskStatus] = useState('');

  const [records, setRecords] = useState<PredictionRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({
    total: 0,
    genuine: 0,
    counterfeit: 0,
    manual_review: 0,
    anomalies: 0,
  });
  const [filters, setFilters] = useState<{ categories: string[]; brands: string[] }>({
    categories: [],
    brands: [],
  });

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchHistory({
        q: search,
        category,
        brand,
        prediction,
        risk_status: riskStatus,
        limit: 150,
        offset: 0,
      });
      setRecords(data.records);
      setTotal(data.total);
      setSummary(data.summary);
      setFilters(data.filters);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load verification history.');
    } finally {
      setLoading(false);
    }
  }, [search, category, brand, prediction, riskStatus]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleDelete = async (id: number) => {
    try {
      await deleteHistoryRecord(id);
      await loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleClearAll = async () => {
    try {
      await clearAllHistory();
      setConfirmClear(false);
      await loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clear history.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            SQLite Verification History
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Persistent audit log of manual product screenings and batch CSV predictions.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {summary.total > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear History</span>
            </button>
          )}
          {confirmClear && (
            <div className="inline-flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5 text-xs">
              <span className="text-red-800 font-medium">Delete all records?</span>
              <button
                type="button"
                onClick={handleClearAll}
                className="px-2.5 py-1 font-semibold text-white bg-red-700 hover:bg-red-800 rounded"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 text-slate-700 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Stored Records</div>
          <div className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.total.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">GENUINE</div>
          <div className="font-mono text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {summary.genuine.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">COUNTERFEIT</div>
          <div className="font-mono text-xl font-bold text-red-700 mt-1 tabular-nums">
            {summary.counterfeit.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Manual Review</div>
          <div className="font-mono text-xl font-bold text-amber-700 mt-1 tabular-nums">
            {summary.manual_review.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Anomalies (-1)</div>
          <div className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.anomalies.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, brand, batch..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter history by category"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Categories</option>
          {filters.categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          aria-label="Filter history by brand"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Brands</option>
          {filters.brands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          value={prediction}
          onChange={(e) => setPrediction(e.target.value)}
          aria-label="Filter history by prediction"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Predictions</option>
          <option value="Genuine">Genuine</option>
          <option value="Counterfeit">Counterfeit</option>
        </select>

        <select
          value={riskStatus}
          onChange={(e) => setRiskStatus(e.target.value)}
          aria-label="Filter history by risk status"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Risk Statuses</option>
          <option value="GENUINE">GENUINE</option>
          <option value="COUNTERFEIT">COUNTERFEIT</option>
          <option value="REQUIRES MANUAL REVIEW">REQUIRES MANUAL REVIEW</option>
        </select>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Records Table */}
      {!loading && records.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-xl mx-auto">
          <History className="w-10 h-10 text-slate-400 mx-auto mb-3" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No Verification History Found
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            Verify an individual product or run a bulk prediction CSV to record verification audits
            in SQLite.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('verify')}
            className="mt-5 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            Go to Product Verification
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Audit Log ({total.toLocaleString()} matching records)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-3">Product ID</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">RF Prediction</th>
                  <th className="py-2.5 px-3 text-right">Prob.</th>
                  <th className="py-2.5 px-3">Anomaly Status</th>
                  <th className="py-2.5 px-3">Risk Status</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((rec) => {
                  const id = rec.id ?? 0;
                  const isOpen = expandedId === id;
                  const evList = rec.evidence_list || [];
                  const dateLabel = rec.created_at
                    ? new Date(rec.created_at).toLocaleString()
                    : '—';

                  return (
                    <Fragment key={id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                          {dateLabel}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                          {rec.product_id}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {rec.brand} · {rec.product_category}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                          {rec.rf_prediction}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {(rec.rf_probability * 100).toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {rec.iso_anomaly_status}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <RiskIndicator status={rec.risk_status} size="sm" />
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                          {rec.source_type === 'batch_csv'
                            ? rec.batch_filename || 'Batch CSV'
                            : 'Manual'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isOpen ? null : id)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                              aria-label="Toggle evidence details"
                            >
                              {isOpen ? (
                                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(id)}
                              className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                              aria-label="Delete history record"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={9} className="px-6 py-4 text-xs">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div>
                                <div className="font-semibold text-slate-800 mb-1">
                                  Stored Attributes
                                </div>
                                <div className="font-mono text-slate-600">
                                  Price: ${rec.listed_price ?? '—'} · Seller Rating:{' '}
                                  {rec.seller_rating ?? '—'} · Pkg Quality:{' '}
                                  {rec.packaging_quality_score ?? '—'} · QR: {rec.qr_code_valid ?? '—'} ·
                                  Barcode: {rec.barcode_valid ?? '—'} · Mfg Match:{' '}
                                  {rec.manufacturer_details_match ?? '—'}
                                </div>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-800 mb-1">
                                  Evidence Summary
                                </div>
                                <ul className="space-y-0.5 text-slate-600">
                                  {evList.map((e, i) => (
                                    <li key={i}>• {e}</li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

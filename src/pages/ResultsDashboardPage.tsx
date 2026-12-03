import {
  ChevronDown,
  ChevronUp,
  Download,
  LayoutDashboard,
  Search,
  Upload,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import { CHART_COLORS } from '../components/ChartSetup';
import { RiskIndicator } from '../components/RiskBadge';
import { fetchDashboard, fetchLatestPredictions } from '../lib/api';
import type { DashboardPayload, PageId, PredictionRecord } from '../types/api';

interface ResultsDashboardPageProps {
  onNavigate: (page: PageId) => void;
}

export function ResultsDashboardPage({ onNavigate }: ResultsDashboardPageProps) {
  const [source, setSource] = useState<'auto' | 'latest' | 'history'>('auto');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [prediction, setPrediction] = useState('');
  const [riskStatus, setRiskStatus] = useState('');
  const [search, setSearch] = useState('');

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [rows, setRows] = useState<PredictionRecord[]>([]);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [dashRes, predRes] = await Promise.all([
        fetchDashboard({
          category,
          brand,
          prediction,
          risk_status: riskStatus,
          source,
        }),
        fetchLatestPredictions({
          category,
          brand,
          prediction,
          risk_status: riskStatus,
          q: search,
          limit: 150,
          offset: 0,
        }),
      ]);
      setDashboard(dashRes);
      setRows(predRes.results);
      setTotalFiltered(predRes.total_filtered);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load results dashboard.');
    } finally {
      setLoading(false);
    }
  }, [category, brand, prediction, riskStatus, search, source]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (loading && !dashboard) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {errorMsg}
      </div>
    );
  }

  if (!dashboard || !dashboard.has_data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-xl mx-auto">
        <LayoutDashboard className="w-10 h-10 text-slate-400 mx-auto mb-3" aria-hidden="true" />
        <h2 className="font-display text-lg font-semibold text-slate-900">
          No Prediction Results Available Yet
        </h2>
        <p className="text-sm text-slate-600 mt-1.5">
          Train models on a labeled CSV or run single/batch product verification to populate the
          interactive Results Dashboard.
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Upload CSV</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('verify')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <span>Verify Products</span>
          </button>
        </div>
      </div>
    );
  }

  const { stats, evaluation } = dashboard;

  return (
    <div className="space-y-8">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Prediction Results Dashboard
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Source: {dashboard.source_label}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stats.total.toLocaleString()} records matching filters</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setSource('auto')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                source === 'auto' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Active Screening
            </button>
            <button
              type="button"
              onClick={() => setSource('history')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                source === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              SQLite History
            </button>
          </div>

          <a
            href="/api/download/results"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Results CSV</span>
          </a>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Product ID, brand..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Categories</option>
          {dashboard.filters.categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          aria-label="Filter by brand"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Brands</option>
          {dashboard.filters.brands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          value={prediction}
          onChange={(e) => setPrediction(e.target.value)}
          aria-label="Filter by authenticity prediction"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Predictions</option>
          <option value="Genuine">Genuine (RF)</option>
          <option value="Counterfeit">Counterfeit (RF)</option>
        </select>

        <select
          value={riskStatus}
          onChange={(e) => setRiskStatus(e.target.value)}
          aria-label="Filter by risk status"
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
        >
          <option value="">All Risk Statuses</option>
          <option value="GENUINE">GENUINE</option>
          <option value="COUNTERFEIT">COUNTERFEIT</option>
          <option value="REQUIRES MANUAL REVIEW">REQUIRES MANUAL REVIEW</option>
        </select>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Analysed</div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {stats.total.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {stats.genuine_pct}% Genuine · {stats.counterfeit_pct}% Counterfeit
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">GENUINE Detected</div>
          <div className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {stats.genuine_detected.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Clear screening</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">COUNTERFEIT Detected</div>
          <div className="font-mono text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {stats.counterfeit_detected.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">High counterfeit risk</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Manual Review</div>
          <div className="font-mono text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {stats.manual_review.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Conflicting signals</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Isolation Anomalies</div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {stats.anomalies.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {stats.anomaly_pct}% flagged (-1)
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Risk Outcome Distribution
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Breakdown across Genuine, Counterfeit, and Manual Review
          </p>
          <div className="flex-1 flex items-center justify-center min-h-[230px]">
            <div className="w-56 h-56">
              <Doughnut
                data={{
                  labels: stats.risk_status_breakdown.labels,
                  datasets: [
                    {
                      data: stats.risk_status_breakdown.counts,
                      backgroundColor: [
                        CHART_COLORS.genuineSoft,
                        CHART_COLORS.counterfeitSoft,
                        CHART_COLORS.reviewSoft,
                      ],
                      borderColor: ['#ffffff', '#ffffff', '#ffffff'],
                      borderWidth: 2,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '62%',
                  plugins: { legend: { position: 'bottom' } },
                }}
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Category-wise Counterfeit & Manual Review Distribution
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Predicted outcomes segmented by product category
          </p>
          <div className="h-[250px]">
            <Bar
              data={{
                labels: stats.category_breakdown.labels,
                datasets: [
                  {
                    label: 'Genuine (RF)',
                    data: stats.category_breakdown.genuine,
                    backgroundColor: CHART_COLORS.genuineSoft,
                    borderRadius: 3,
                  },
                  {
                    label: 'Counterfeit (RF)',
                    data: stats.category_breakdown.counterfeit,
                    backgroundColor: CHART_COLORS.counterfeitSoft,
                    borderRadius: 3,
                  },
                  {
                    label: 'Manual Review',
                    data: stats.category_breakdown.manual_review,
                    backgroundColor: CHART_COLORS.reviewSoft,
                    borderRadius: 3,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                  x: { grid: { display: false } },
                  y: { beginAtZero: true, grid: { color: CHART_COLORS.grid } },
                },
                plugins: { legend: { position: 'top' } },
              }}
            />
          </div>
        </div>
      </div>

      {/* Brand-wise Suspicious Products + Model Performance Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Brand-wise Suspicious Product Distribution
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Top brands ranked by Counterfeit predictions, Manual Review flags, and Isolation Forest anomalies
          </p>
          <div className="h-[260px]">
            <Bar
              data={{
                labels: stats.brand_suspicious_breakdown.labels,
                datasets: [
                  {
                    label: 'Counterfeit',
                    data: stats.brand_suspicious_breakdown.counterfeit,
                    backgroundColor: CHART_COLORS.counterfeitSoft,
                    borderRadius: 3,
                  },
                  {
                    label: 'Manual Review',
                    data: stats.brand_suspicious_breakdown.manual_review,
                    backgroundColor: CHART_COLORS.reviewSoft,
                    borderRadius: 3,
                  },
                  {
                    label: 'Anomalies (-1)',
                    data: stats.brand_suspicious_breakdown.anomalies,
                    backgroundColor: CHART_COLORS.navySoft,
                    borderRadius: 3,
                  },
                ],
              }}
              options={{
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                  x: { beginAtZero: true, grid: { color: CHART_COLORS.grid } },
                  y: { grid: { display: false } },
                },
                plugins: { legend: { position: 'top' } },
              }}
            />
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Active Model Metrics
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Held-out 20% test set evaluation
            </p>
          </div>
          {evaluation ? (
            <div className="space-y-3 my-4 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">RF Accuracy</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {(evaluation.random_forest.metrics.accuracy * 100).toFixed(2)}%
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">RF Precision / Recall</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {(evaluation.random_forest.metrics.precision * 100).toFixed(1)}% /{' '}
                  {(evaluation.random_forest.metrics.recall * 100).toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">RF F1-Score / ROC-AUC</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {(evaluation.random_forest.metrics.f1_score * 100).toFixed(1)}% /{' '}
                  {(evaluation.random_forest.metrics.roc_auc * 100).toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">Test Anomalies (-1)</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {evaluation.isolation_forest.anomaly_distribution.anomaly_count} /{' '}
                  {evaluation.split.test_rows}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 my-4">No evaluation metadata recorded.</p>
          )}
          <button
            type="button"
            onClick={() => onNavigate('ml')}
            className="w-full py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Inspect Full Evaluation
          </button>
        </div>
      </div>

      {/* Predictions Inspection Table (Active Screening Batch) */}
      {source !== 'history' && rows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Screened Product Records
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Showing {rows.length} of {totalFiltered.toLocaleString()} matching records. Click a row to inspect attribute evidence.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-4">Product ID</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Brand</th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                  <th className="py-2.5 px-3 text-right">Seller</th>
                  <th className="py-2.5 px-3 text-right">Pkg</th>
                  <th className="py-2.5 px-3">RF Prediction</th>
                  <th className="py-2.5 px-3 text-right">RF Prob.</th>
                  <th className="py-2.5 px-3">Isolation Forest</th>
                  <th className="py-2.5 px-4">Risk Status</th>
                  <th className="py-2.5 px-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, idx) => {
                  const key = `${r.product_id}-${idx}`;
                  const isOpen = expandedRow === key;
                  const evList = Array.isArray(r.evidence_summary)
                    ? r.evidence_summary
                    : r.evidence_list || [];
                  return (
                    <Fragment key={key}>
                      <tr
                        onClick={() => setExpandedRow(isOpen ? null : key)}
                        className="hover:bg-slate-50/80 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                          {r.product_id}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{r.product_category}</td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{r.brand}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {r.listed_price !== null ? `$${r.listed_price.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {r.seller_rating !== null ? r.seller_rating.toFixed(2) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {r.packaging_quality_score !== null ? r.packaging_quality_score.toFixed(2) : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                          {r.rf_prediction}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {(r.rf_probability * 100).toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {r.iso_anomaly_status}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <RiskIndicator status={r.risk_status} size="sm" />
                        </td>
                        <td className="py-2.5 px-3 text-slate-400">
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={11} className="px-6 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div>
                                <div className="font-semibold text-slate-800 mb-1">
                                  Recorded Verification Indicators
                                </div>
                                <div className="font-mono text-slate-600">
                                  QR={r.qr_code_valid ?? 'NaN'} · Barcode={r.barcode_valid ?? 'NaN'} ·
                                  Manufacturer Match={r.manufacturer_details_match ?? 'NaN'} ·
                                  Counterfeit Prob={(r.counterfeit_probability * 100).toFixed(1)}%
                                </div>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-800 mb-1">
                                  Attribute Evidence Summary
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

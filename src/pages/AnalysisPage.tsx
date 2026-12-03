import { ArrowRight, BarChart3, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import { CHART_COLORS } from '../components/ChartSetup';
import { fetchAnalysis } from '../lib/api';
import type { DatasetAnalysis, PageId } from '../types/api';

interface AnalysisPageProps {
  onNavigate: (page: PageId) => void;
}

const FEATURE_LABELS: Record<string, string> = {
  seller_rating: 'Seller Rating',
  packaging_quality_score: 'Packaging Quality Score',
  listed_price: 'Listed Price ($)',
};

export function AnalysisPage({ onNavigate }: AnalysisPageProps) {
  const [loading, setLoading] = useState(true);
  const [analysis, setAnalysis] = useState<DatasetAnalysis | null>(null);
  const [selectedNumFeature, setSelectedNumFeature] = useState<string>('seller_rating');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    fetchAnalysis()
      .then((res) => {
        if (!mounted) return;
        setAnalysis(res.analysis);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Failed to load dataset analysis.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-xl mx-auto">
        <BarChart3 className="w-10 h-10 text-slate-400 mx-auto mb-3" aria-hidden="true" />
        <h2 className="font-display text-lg font-semibold text-slate-900">
          No Dataset Loaded for Analysis
        </h2>
        <p className="text-sm text-slate-600 mt-1.5">
          Upload a CSV dataset first to generate distributions, correlation heatmaps, and
          statistical hypothesis tests.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors"
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span>Go to Dataset Upload</span>
        </button>
      </div>
    );
  }

  const { summary } = analysis;
  const hasLabels = summary.has_authenticity_label;
  const activeNumDist = analysis.numerical_distributions[selectedNumFeature];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Exploratory Dataset Analysis
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>{summary.filename}</span>
            <span aria-hidden="true">·</span>
            <span>{summary.cleaned_rows.toLocaleString()} clean records</span>
            <span aria-hidden="true">·</span>
            <span>{hasLabels ? 'Training / Analysis Mode' : 'Prediction Mode (Unlabeled)'}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(hasLabels ? 'ml' : 'verify')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <span>{hasLabels ? 'Proceed to ML Training & Evaluation' : 'Proceed to Batch Prediction'}</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Products</div>
          <div className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.cleaned_rows.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {summary.rows.toLocaleString()} raw rows
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Genuine Products</div>
          <div className="font-mono text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {hasLabels ? (summary.genuine_count ?? 0).toLocaleString() : 'N/A'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {hasLabels ? `${summary.genuine_pct}% of labeled` : 'Prediction CSV'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Counterfeit Products</div>
          <div className="font-mono text-xl font-bold text-red-700 mt-1 tabular-nums">
            {hasLabels ? (summary.counterfeit_count ?? 0).toLocaleString() : 'N/A'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {hasLabels ? `${summary.counterfeit_pct}% of labeled` : 'Prediction CSV'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Missing Values</div>
          <div className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.total_missing_values.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Across all columns</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Duplicate Records</div>
          <div className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {(summary.duplicate_rows + summary.duplicate_product_ids).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {summary.duplicate_product_ids} duplicate IDs
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Brands & Categories</div>
          <div className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.unique_brands} / {summary.unique_categories}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Unique values</div>
        </div>
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Authenticity Distribution */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Authenticity Distribution
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {hasLabels
              ? 'Genuine vs. Counterfeit class balance in uploaded dataset'
              : 'Target labels unavailable in Prediction Mode'}
          </p>
          {analysis.authenticity_distribution ? (
            <div className="flex-1 flex items-center justify-center min-h-[240px]">
              <div className="w-56 h-56">
                <Doughnut
                  data={{
                    labels: analysis.authenticity_distribution.labels,
                    datasets: [
                      {
                        data: analysis.authenticity_distribution.counts,
                        backgroundColor: [CHART_COLORS.genuineSoft, CHART_COLORS.counterfeitSoft],
                        borderColor: ['#ffffff', '#ffffff'],
                        borderWidth: 2,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '62%',
                    plugins: {
                      legend: { position: 'bottom' },
                    },
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-lg p-6">
              Prediction-only CSV does not include ground-truth authenticity_label values.
            </div>
          )}
        </div>

        {/* Category Distribution */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Product Category Distribution
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Record counts segmented by product_category
          </p>
          <div className="h-[260px]">
            <Bar
              data={{
                labels: analysis.category_distribution.labels,
                datasets: hasLabels
                  ? [
                      {
                        label: 'Genuine',
                        data: analysis.category_distribution.genuine || [],
                        backgroundColor: CHART_COLORS.genuineSoft,
                        borderRadius: 4,
                      },
                      {
                        label: 'Counterfeit',
                        data: analysis.category_distribution.counterfeit || [],
                        backgroundColor: CHART_COLORS.counterfeitSoft,
                        borderRadius: 4,
                      },
                    ]
                  : [
                      {
                        label: 'Products',
                        data: analysis.category_distribution.totals,
                        backgroundColor: CHART_COLORS.navySoft,
                        borderRadius: 4,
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

      {/* Brand Distribution & Numerical Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Brand Distribution (Top 15)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Product volume across leading brands in the CSV
          </p>
          <div className="h-[320px]">
            <Bar
              data={{
                labels: analysis.brand_distribution.labels,
                datasets: hasLabels
                  ? [
                      {
                        label: 'Genuine',
                        data: analysis.brand_distribution.genuine || [],
                        backgroundColor: CHART_COLORS.genuineSoft,
                        borderRadius: 3,
                      },
                      {
                        label: 'Counterfeit',
                        data: analysis.brand_distribution.counterfeit || [],
                        backgroundColor: CHART_COLORS.counterfeitSoft,
                        borderRadius: 3,
                      },
                    ]
                  : [
                      {
                        label: 'Products',
                        data: analysis.brand_distribution.totals,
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
                  x: { stacked: hasLabels, grid: { color: CHART_COLORS.grid } },
                  y: { stacked: hasLabels, grid: { display: false } },
                },
                plugins: { legend: { position: 'top' } },
              }}
            />
          </div>
        </div>

        {/* Numerical Attribute Distribution */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Numerical Attribute Distributions
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Binned frequency histogram and quantile breakdown
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0">
                {Object.keys(FEATURE_LABELS).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedNumFeature(key)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      selectedNumFeature === key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {FEATURE_LABELS[key].replace(' ($)', '')}
                  </button>
                ))}
              </div>
            </div>

            {activeNumDist && (
              <div className="h-[220px]">
                <Bar
                  data={{
                    labels: activeNumDist.labels,
                    datasets: hasLabels
                      ? [
                          {
                            label: 'Genuine',
                            data: activeNumDist.genuine || [],
                            backgroundColor: CHART_COLORS.genuineSoft,
                            borderRadius: 3,
                          },
                          {
                            label: 'Counterfeit',
                            data: activeNumDist.counterfeit || [],
                            backgroundColor: CHART_COLORS.counterfeitSoft,
                            borderRadius: 3,
                          },
                        ]
                      : [
                          {
                            label: 'All Products',
                            data: activeNumDist.overall || [],
                            backgroundColor: CHART_COLORS.navySoft,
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
            )}
          </div>

          {activeNumDist && (
            <div className="mt-4 pt-4 border-t border-slate-200 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-100">
                    <th className="py-1.5 pr-3 font-medium">Group</th>
                    <th className="py-1.5 px-2 text-right font-medium">Min</th>
                    <th className="py-1.5 px-2 text-right font-medium">Q1</th>
                    <th className="py-1.5 px-2 text-right font-medium">Median</th>
                    <th className="py-1.5 px-2 text-right font-medium">Q3</th>
                    <th className="py-1.5 px-2 text-right font-medium">Max</th>
                    <th className="py-1.5 pl-2 text-right font-medium">Mean</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {Object.entries(activeNumDist.quantiles).map(([group, q]) => (
                    <tr key={group}>
                      <td className="py-1.5 pr-3 font-sans font-medium text-slate-800">{group}</td>
                      <td className="py-1.5 px-2 text-right text-slate-600">{q.min.toFixed(2)}</td>
                      <td className="py-1.5 px-2 text-right text-slate-600">{q.q1.toFixed(2)}</td>
                      <td className="py-1.5 px-2 text-right font-semibold text-slate-900">{q.median.toFixed(2)}</td>
                      <td className="py-1.5 px-2 text-right text-slate-600">{q.q3.toFixed(2)}</td>
                      <td className="py-1.5 px-2 text-right text-slate-600">{q.max.toFixed(2)}</td>
                      <td className="py-1.5 pl-2 text-right text-slate-700">{q.mean.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Binary Verification Indicators + Correlation Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Binary Verification Indicators */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recorded Verification Indicators
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Distribution of CSV-recorded QR, barcode, and manufacturer match flags (0 vs. 1)
            </p>
          </div>
          <div className="space-y-4">
            {(['qr_code_valid', 'barcode_valid', 'manufacturer_details_match'] as const).map((col) => {
              const bd = analysis.binary_breakdown[col];
              if (!bd) return null;
              return (
                <div key={col} className="pt-3 border-t border-slate-100 first:border-t-0 first:pt-0">
                  <div className="text-xs font-mono font-medium text-slate-700 mb-2">{col}</div>
                  <div className="h-[110px]">
                    <Bar
                      data={{
                        labels: bd.labels,
                        datasets: hasLabels
                          ? [
                              {
                                label: 'Genuine',
                                data: bd.genuine || [],
                                backgroundColor: CHART_COLORS.genuineSoft,
                                borderRadius: 3,
                              },
                              {
                                label: 'Counterfeit',
                                data: bd.counterfeit || [],
                                backgroundColor: CHART_COLORS.counterfeitSoft,
                                borderRadius: 3,
                              },
                            ]
                          : [
                              {
                                label: 'Count',
                                data: bd.overall || [],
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
                          x: { grid: { color: CHART_COLORS.grid } },
                          y: { grid: { display: false } },
                        },
                        plugins: { legend: { display: col === 'qr_code_valid' } },
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Correlation Heatmap Matrix */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Numerical Feature Correlation Heatmap
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Pearson correlation matrix across all numerical attributes in the dataset
          </p>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="p-2 text-left text-slate-500 font-medium" />
                  {analysis.correlation_matrix.columns.map((col) => (
                    <th key={col} className="p-2 text-center font-mono text-[11px] text-slate-600 font-medium">
                      {col.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {analysis.correlation_matrix.columns.map((rowCol, rIdx) => (
                  <tr key={rowCol}>
                    <td className="p-2 font-mono text-[11px] font-medium text-slate-700 whitespace-nowrap">
                      {rowCol}
                    </td>
                    {analysis.correlation_matrix.matrix[rIdx].map((val, cIdx) => {
                      const intensity = Math.min(Math.abs(val), 1);
                      const bg =
                        val >= 0
                          ? `rgba(30, 58, 138, ${0.08 + intensity * 0.72})`
                          : `rgba(220, 38, 38, ${0.08 + intensity * 0.68})`;
                      const textColor = intensity > 0.48 ? '#ffffff' : '#0f172a';
                      return (
                        <td
                          key={cIdx}
                          style={{ backgroundColor: bg, color: textColor }}
                          className="p-2.5 text-center font-mono tabular-nums border border-white rounded-sm"
                          title={`${rowCol} vs ${analysis.correlation_matrix.columns[cIdx]}: ${val.toFixed(3)}`}
                        >
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Statistical Hypothesis Tests & Descriptive Statistics */}
      {hasLabels && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Mann-Whitney U Tests (Continuous Features)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tests whether feature distributions differ significantly between Genuine and Counterfeit products
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Feature</th>
                    <th className="py-2.5 px-3 text-right font-medium">Genuine Med.</th>
                    <th className="py-2.5 px-3 text-right font-medium">Counterfeit Med.</th>
                    <th className="py-2.5 px-3 text-right font-medium">U Statistic</th>
                    <th className="py-2.5 px-4 text-right font-medium">p-value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {analysis.statistical_tests.mann_whitney.map((row) => (
                    <tr key={row.feature}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{row.feature}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-700">{row.genuine_median.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right text-red-700">{row.counterfeit_median.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right text-slate-600">{row.statistic.toLocaleString()}</td>
                      <td className="py-2.5 px-4 text-right text-slate-900">
                        {row.p_value < 0.0001 ? '< 0.0001' : row.p_value.toFixed(4)}
                        <span className="font-sans text-[11px] text-slate-500 ml-1">
                          ({row.significant ? 'sig.' : 'n.s.'})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Chi-Square Independence Tests (Indicators)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tests association between binary verification indicators and authenticity_label
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Indicator</th>
                    <th className="py-2.5 px-3 text-right font-medium">Chi-Square</th>
                    <th className="py-2.5 px-3 text-right font-medium">df</th>
                    <th className="py-2.5 px-4 text-right font-medium">p-value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {analysis.statistical_tests.chi_square.map((row) => (
                    <tr key={row.feature}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{row.feature}</td>
                      <td className="py-2.5 px-3 text-right text-slate-700">{row.chi2.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right text-slate-600">{row.dof}</td>
                      <td className="py-2.5 px-4 text-right text-slate-900">
                        {row.p_value < 0.0001 ? '< 0.0001' : row.p_value.toFixed(4)}
                        <span className="font-sans text-[11px] text-slate-500 ml-1">
                          ({row.significant ? 'associated' : 'independent'})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Descriptive Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Descriptive Statistics Summary
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Attribute</th>
                <th className="py-2.5 px-3 text-right font-medium">Count</th>
                <th className="py-2.5 px-3 text-right font-medium">Mean</th>
                <th className="py-2.5 px-3 text-right font-medium">Std Dev</th>
                <th className="py-2.5 px-3 text-right font-medium">Min</th>
                <th className="py-2.5 px-3 text-right font-medium">Median</th>
                <th className="py-2.5 px-4 text-right font-medium">Max</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {analysis.descriptive_stats.map((row) => (
                <tr key={row.column}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{row.column}</td>
                  <td className="py-2.5 px-3 text-right text-slate-600">{row.count.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right text-slate-800">{row.mean.toFixed(3)}</td>
                  <td className="py-2.5 px-3 text-right text-slate-600">{row.std.toFixed(3)}</td>
                  <td className="py-2.5 px-3 text-right text-slate-600">{row.min.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900">{row.median.toFixed(2)}</td>
                  <td className="py-2.5 px-4 text-right text-slate-600">{row.max.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

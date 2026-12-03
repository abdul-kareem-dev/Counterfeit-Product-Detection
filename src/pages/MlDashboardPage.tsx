import { AlertCircle, ArrowRight, BrainCircuit, Play, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { CHART_COLORS } from '../components/ChartSetup';
import { fetchEvaluation, trainModels } from '../lib/api';
import type { DatasetSummary, ModelEvaluation, PageId } from '../types/api';

interface MlDashboardPageProps {
  activeSummary: DatasetSummary | null;
  onNavigate: (page: PageId) => void;
  onRefreshState: () => Promise<void>;
}

export function MlDashboardPage({
  activeSummary,
  onNavigate,
  onRefreshState,
}: MlDashboardPageProps) {
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [evaluation, setEvaluation] = useState<ModelEvaluation | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchEvaluation()
      .then((res) => {
        if (!mounted) return;
        setEvaluation(res.evaluation);
      })
      .catch((err) => {
        if (!mounted) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load model evaluation.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleTrain = async () => {
    setTraining(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await trainModels();
      setEvaluation(res.evaluation);
      await onRefreshState();
      setSuccessMsg(
        `Trained Random Forest and Isolation Forest on ${res.evaluation.split.train_rows.toLocaleString()} training records and evaluated on ${res.evaluation.split.test_rows.toLocaleString()} held-out test records.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Model training failed.');
    } finally {
      setTraining(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-72 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const canTrain = Boolean(activeSummary && activeSummary.has_authenticity_label);

  return (
    <div className="space-y-8">
      {/* Page Header + Train Trigger */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Machine Learning Execution & Model Evaluation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Trains Random Forest (supervised) and Isolation Forest (unsupervised) using a stratified
            80:20 split and evaluates strictly on held-out test records.
          </p>
          {activeSummary && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-2">
              <span>Active CSV: {activeSummary.filename}</span>
              <span aria-hidden="true">·</span>
              <span>{activeSummary.cleaned_rows.toLocaleString()} rows</span>
              <span aria-hidden="true">·</span>
              <span>
                {activeSummary.has_authenticity_label
                  ? 'Labeled (Ready for Training)'
                  : 'Prediction Mode (No Target Labels)'}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!activeSummary && (
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload Training CSV</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canTrain || training}
            onClick={handleTrain}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>{training ? 'Training Models...' : evaluation ? 'Retrain Models on Active CSV' : 'Train Random Forest & Isolation Forest'}</span>
          </button>
        </div>
      </div>

      {activeSummary && !activeSummary.has_authenticity_label && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-sm text-amber-900">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">Prediction Mode Active — Training Disabled for Unlabeled CSV</div>
            <p className="text-xs text-amber-800 mt-0.5">
              The currently loaded file ({activeSummary.filename}) does not contain{' '}
              <span className="font-mono">authenticity_label</span>. You can score it using the
              previously trained models on the Product Verification page.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-emerald-900">
          <span>{successMsg}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('verify')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <span>Verify Products</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('results')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <span>Results Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {!evaluation ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-xl mx-auto">
          <BrainCircuit className="w-10 h-10 text-slate-400 mx-auto mb-3" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No Trained Models Available Yet
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            {canTrain
              ? 'Click "Train Random Forest & Isolation Forest" above to execute the ML pipeline on the active dataset.'
              : 'Upload a labeled CSV containing authenticity_label first, then run model training.'}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Evaluation Scope & Split Banner */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-slate-500">Evaluation Scope</div>
              <div className="font-display text-sm font-semibold text-slate-900">
                {evaluation.evaluation_scope}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <div>
                <div className="text-slate-500">Source Dataset</div>
                <div className="font-medium text-slate-900">{evaluation.dataset_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Train / Test Rows</div>
                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                  {evaluation.split.train_rows.toLocaleString()} / {evaluation.split.test_rows.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Test Support</div>
                <div className="font-mono text-slate-900 tabular-nums">
                  {evaluation.split.test_class_support.Genuine.toLocaleString()} Genuine ·{' '}
                  {evaluation.split.test_class_support.Counterfeit.toLocaleString()} Counterfeit
                </div>
              </div>
              <div>
                <div className="text-slate-500">Random Seed</div>
                <div className="font-mono text-slate-900 tabular-nums">
                  {evaluation.split.random_state}
                </div>
              </div>
            </div>
          </div>

          {/* Section A: Random Forest Classifier */}
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  A. Random Forest Classifier (Supervised Classification)
                </h2>
                <p className="text-xs text-slate-500">
                  n_estimators={evaluation.random_forest.config.n_estimators} · class_weight=
                  {evaluation.random_forest.config.class_weight} · min_samples_leaf=
                  {evaluation.random_forest.config.min_samples_leaf} · Excluded: product_id, authenticity_label
                </p>
              </div>
            </div>

            {/* RF Metric Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {[
                { label: 'Accuracy (Test)', value: evaluation.random_forest.metrics.accuracy },
                { label: 'Precision (Counterfeit)', value: evaluation.random_forest.metrics.precision },
                { label: 'Recall (Counterfeit)', value: evaluation.random_forest.metrics.recall },
                { label: 'F1-Score (Counterfeit)', value: evaluation.random_forest.metrics.f1_score },
                { label: 'ROC-AUC (Test)', value: evaluation.random_forest.metrics.roc_auc },
              ].map((m) => (
                <div key={m.label} className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">{m.label}</div>
                  <div className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {(m.value * 100).toFixed(2)}%
                  </div>
                  <div className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                    {m.value.toFixed(4)}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Confusion Matrix + Classification Report */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Confusion Matrix (Held-Out Test Set)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Actual vs. Predicted labels across {evaluation.split.test_rows.toLocaleString()} test products
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs text-center">
                    <thead>
                      <tr>
                        <th className="p-2" />
                        <th className="p-2 text-slate-600 font-medium">Pred: Counterfeit</th>
                        <th className="p-2 text-slate-600 font-medium">Pred: Genuine</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th className="p-2 text-left text-slate-600 font-medium whitespace-nowrap">
                          Actual: Counterfeit
                        </th>
                        <td className="p-4 bg-emerald-50 border border-emerald-200 rounded-tl-lg">
                          <div className="font-mono text-lg font-bold text-emerald-800 tabular-nums">
                            {evaluation.random_forest.confusion_matrix.matrix[0][0].toLocaleString()}
                          </div>
                          <div className="text-[11px] text-emerald-700 mt-0.5">True Counterfeit</div>
                        </td>
                        <td className="p-4 bg-red-50 border border-red-200 rounded-tr-lg">
                          <div className="font-mono text-lg font-bold text-red-800 tabular-nums">
                            {evaluation.random_forest.confusion_matrix.matrix[0][1].toLocaleString()}
                          </div>
                          <div className="text-[11px] text-red-700 mt-0.5">Missed Counterfeit</div>
                        </td>
                      </tr>
                      <tr>
                        <th className="p-2 text-left text-slate-600 font-medium whitespace-nowrap">
                          Actual: Genuine
                        </th>
                        <td className="p-4 bg-amber-50 border border-amber-200 rounded-bl-lg">
                          <div className="font-mono text-lg font-bold text-amber-800 tabular-nums">
                            {evaluation.random_forest.confusion_matrix.matrix[1][0].toLocaleString()}
                          </div>
                          <div className="text-[11px] text-amber-700 mt-0.5">False Flagged</div>
                        </td>
                        <td className="p-4 bg-emerald-50 border border-emerald-200 rounded-br-lg">
                          <div className="font-mono text-lg font-bold text-emerald-800 tabular-nums">
                            {evaluation.random_forest.confusion_matrix.matrix[1][1].toLocaleString()}
                          </div>
                          <div className="text-[11px] text-emerald-700 mt-0.5">True Genuine</div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="pt-4 border-t border-slate-200">
                  <h4 className="text-xs font-semibold text-slate-700 mb-2">
                    Classification Report
                  </h4>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200">
                        <th className="py-1.5 font-medium">Class / Avg</th>
                        <th className="py-1.5 text-right font-medium">Precision</th>
                        <th className="py-1.5 text-right font-medium">Recall</th>
                        <th className="py-1.5 text-right font-medium">F1-Score</th>
                        <th className="py-1.5 text-right font-medium">Support</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {Object.entries(evaluation.random_forest.classification_report).map(
                        ([label, row]) => (
                          <tr key={label}>
                            <td className="py-1.5 font-sans font-medium text-slate-800">{label}</td>
                            <td className="py-1.5 text-right text-slate-700">{row.precision.toFixed(4)}</td>
                            <td className="py-1.5 text-right text-slate-700">{row.recall.toFixed(4)}</td>
                            <td className="py-1.5 text-right text-slate-900 font-semibold">{row.f1_score.toFixed(4)}</td>
                            <td className="py-1.5 text-right text-slate-500">{row.support}</td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Feature Importances */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Top Feature Importances (Gini Split Contribution)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 mb-4">
                    Relative importance in Random Forest decision splits (indicates predictive contribution, not causation)
                  </p>
                  <div className="h-[310px]">
                    <Bar
                      data={{
                        labels: evaluation.random_forest.feature_importance.map((f) => f.feature),
                        datasets: [
                          {
                            label: 'Importance',
                            data: evaluation.random_forest.feature_importance.map((f) => f.importance),
                            backgroundColor: CHART_COLORS.navySoft,
                            borderRadius: 4,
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
                        plugins: { legend: { display: false } },
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section B: Isolation Forest */}
          <section className="space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                B. Isolation Forest (Unsupervised Anomaly Detection)
              </h2>
              <p className="text-xs text-slate-500">
                n_estimators={evaluation.isolation_forest.config.n_estimators} · contamination=
                {evaluation.isolation_forest.config.contamination} · Trained strictly without authenticity_label
              </p>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
              <span className="font-semibold">Methodological Distinction: </span>
              {evaluation.isolation_forest.interpretation_note}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-slate-500">Anomalies Detected (-1)</div>
                    <div className="font-mono text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                      {evaluation.isolation_forest.anomaly_distribution.anomaly_count.toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {evaluation.isolation_forest.anomaly_distribution.anomaly_pct}% of test set
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Normal Pattern (1)</div>
                    <div className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                      {evaluation.isolation_forest.anomaly_distribution.normal_count.toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {evaluation.isolation_forest.anomaly_distribution.normal_pct}% of test set
                    </div>
                  </div>
                </div>

                <div className="h-[180px]">
                  <Bar
                    data={{
                      labels: ['Normal Pattern (1)', 'Anomaly Flag (-1)'],
                      datasets: [
                        {
                          label: 'Test Records',
                          data: [
                            evaluation.isolation_forest.anomaly_distribution.normal_count,
                            evaluation.isolation_forest.anomaly_distribution.anomaly_count,
                          ],
                          backgroundColor: [CHART_COLORS.navySoft, CHART_COLORS.reviewSoft],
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
                      plugins: { legend: { display: false } },
                    }}
                  />
                </div>

                <div className="pt-4 border-t border-slate-200 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500">Precision vs Labels</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {(evaluation.isolation_forest.metrics_against_test_labels.precision * 100).toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Recall vs Labels</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {(evaluation.isolation_forest.metrics_against_test_labels.recall * 100).toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">F1 vs Labels</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {(evaluation.isolation_forest.metrics_against_test_labels.f1_score * 100).toFixed(2)}%
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Isolation Forest Decision Score Distribution (Test Set)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 mb-4">
                  Negative scores correspond to isolated anomalies; positive scores reflect dense normal regions
                </p>
                <div className="h-[270px]">
                  <Bar
                    data={{
                      labels: evaluation.isolation_forest.score_histogram.labels,
                      datasets: [
                        {
                          label: 'Normal Pattern (1)',
                          data: evaluation.isolation_forest.score_histogram.normal,
                          backgroundColor: CHART_COLORS.navySoft,
                          borderRadius: 3,
                        },
                        {
                          label: 'Anomaly Flag (-1)',
                          data: evaluation.isolation_forest.score_histogram.anomaly,
                          backgroundColor: CHART_COLORS.reviewSoft,
                          borderRadius: 3,
                        },
                      ],
                    }}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      scales: {
                        x: { stacked: true, grid: { display: false } },
                        y: { stacked: true, beginAtZero: true, grid: { color: CHART_COLORS.grid } },
                      },
                      plugins: { legend: { position: 'top' } },
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Algorithm Comparison Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Algorithm Comparison (Held-Out Test Set)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-medium">Algorithm</th>
                    <th className="py-3 px-4 text-right font-medium">Accuracy</th>
                    <th className="py-3 px-4 text-right font-medium">Precision</th>
                    <th className="py-3 px-4 text-right font-medium">Recall</th>
                    <th className="py-3 px-4 text-right font-medium">F1-Score</th>
                    <th className="py-3 px-4 text-right font-medium">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {evaluation.comparison.map((row) => (
                    <tr key={row.algorithm}>
                      <td className="py-3 px-4 font-sans font-medium text-slate-900">{row.algorithm}</td>
                      <td className="py-3 px-4 text-right text-slate-800">{(row.accuracy * 100).toFixed(2)}%</td>
                      <td className="py-3 px-4 text-right text-slate-800">{(row.precision * 100).toFixed(2)}%</td>
                      <td className="py-3 px-4 text-right text-slate-800">{(row.recall * 100).toFixed(2)}%</td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900">{(row.f1_score * 100).toFixed(2)}%</td>
                      <td className="py-3 px-4 text-right text-slate-700">
                        {row.roc_auc !== null ? `${(row.roc_auc * 100).toFixed(2)}%` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

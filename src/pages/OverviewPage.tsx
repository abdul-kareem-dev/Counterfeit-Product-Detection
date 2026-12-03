import {
  ArrowRight,
  BarChart3,
  BrainCircuit,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { loadSampleCsv } from '../lib/api';
import type { HealthState, PageId } from '../types/api';

interface OverviewPageProps {
  health: HealthState | null;
  onNavigate: (page: PageId) => void;
  onRefreshState: () => Promise<void>;
}

export function OverviewPage({ health, onNavigate, onRefreshState }: OverviewPageProps) {
  const [loadingSample, setLoadingSample] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleQuickSample = async () => {
    setLoadingSample(true);
    setErrorMsg(null);
    try {
      await loadSampleCsv('training');
      await onRefreshState();
      onNavigate('analysis');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sample dataset.');
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="space-y-10">
      {/* Hero Section: 2-Column Split with items-stretch */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8 sm:p-10 flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <span>Supervised Classification</span>
              <span aria-hidden="true">·</span>
              <span>Unsupervised Anomaly Detection</span>
              <span aria-hidden="true">·</span>
              <span>CSV Analytics</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
              Identify Counterfeit Products Using Machine Learning
            </h1>

            <p className="text-slate-600 text-base leading-relaxed max-w-2xl">
              Upload structured product catalog CSV files to audit data quality, analyze statistical
              signals, train and evaluate Random Forest and Isolation Forest models, and screen
              individual or bulk products for counterfeit risk.
            </p>

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="pt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload CSV & Get Started</span>
            </button>

            <button
              type="button"
              onClick={handleQuickSample}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <FileSpreadsheet className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span>{loadingSample ? 'Loading 10,000 Rows...' : 'Load Sample Dataset (10,000 Rows)'}</span>
            </button>

            {health?.models_trained && (
              <button
                type="button"
                onClick={() => onNavigate('verify')}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium text-blue-900 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Screen a Product</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between p-7 sm:p-8 text-white relative">
          {/* Subtle architectural grid background */}
          <svg
            aria-hidden="true"
            className="absolute inset-0 w-full h-full opacity-[0.07] pointer-events-none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern id="pipeline-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#94a3b8" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#pipeline-grid)" />
          </svg>

          <div className="relative space-y-1">
            <div className="text-xs font-medium text-blue-300 tracking-wide">
              Model Architecture
            </div>
            <h2 className="font-display text-lg font-semibold text-white">
              Dual-Algorithm Screening Pipeline
            </h2>
          </div>

          <div className="relative my-6 divide-y divide-slate-800 border-y border-slate-800">
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-200">01. Feature Preprocessing</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  One-Hot Encoding · Median Imputation · StandardScaler
                </div>
              </div>
              <span className="font-mono text-xs text-slate-400 shrink-0">8 Features</span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-200">02. Random Forest Classifier</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Stratified 80:20 Split · Balanced Class Weights
                </div>
              </div>
              <span className="font-mono text-xs text-blue-300 shrink-0">Supervised</span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-200">03. Isolation Forest Detector</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Label-Free Anomaly Scoring · Outlier Detection
                </div>
              </div>
              <span className="font-mono text-xs text-amber-300 shrink-0">Unsupervised</span>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-200">04. Decision & Audit Output</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Genuine · Counterfeit · Manual Review Flagging
                </div>
              </div>
              <span className="font-mono text-xs text-emerald-300 shrink-0">SQLite Log</span>
            </div>
          </div>

          <div className="relative text-xs text-slate-400">
            Excludes <span className="font-mono text-slate-300">product_id</span> and{' '}
            <span className="font-mono text-slate-300">authenticity_label</span> from inference inputs.
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Workflow Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-xs font-medium tabular-nums">01. Ingestion</span>
            <Upload className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            CSV Validation & Quality
          </h2>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
            Detects training vs. prediction schema, audits missing values, duplicate IDs, and data types.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('analysis')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-xs font-medium tabular-nums">02. Exploration</span>
            <BarChart3 className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            EDA & Statistical Tests
          </h2>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
            Generates distributions, correlation heatmaps, Mann-Whitney U, and Chi-Square tests dynamically.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ml')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-xs font-medium tabular-nums">03. Modeling</span>
            <BrainCircuit className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            RF & Isolation Forest
          </h2>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
            Stratified 80:20 split, leak-free preprocessing pipelines, held-out test metrics, and feature importances.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('verify')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 mb-3">
            <span className="text-xs font-medium tabular-nums">04. Screening</span>
            <ClipboardCheck className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Risk & Audit History
          </h2>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
            Predicts single items or batch CSVs, flags manual review conflicts, and logs outcomes in SQLite.
          </p>
        </button>
      </section>

      {/* Methodology & Guardrails Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="space-y-2 lg:pr-6">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Random Forest Classifier
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Supervised ensemble (<span className="font-mono text-xs">n_estimators=250</span>,{' '}
              <span className="font-mono text-xs">class_weight="balanced"</span>) trained on product
              category, brand, pricing, seller rating, packaging quality, and recorded verification
              indicators—excluding <span className="font-mono text-xs">product_id</span>.
            </p>
          </div>

          <div className="space-y-2 pt-6 lg:pt-0 lg:px-6">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Isolation Forest Anomaly Detection
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Unsupervised detector fitted without{' '}
              <span className="font-mono text-xs">authenticity_label</span> using standardized
              features. Flags statistically unusual attribute combinations rather than serving as
              standalone proof of counterfeiting.
            </p>
          </div>

          <div className="space-y-2 pt-6 lg:pt-0 lg:pl-6">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Screening Scope & Verification Rules
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Outputs act as analytical screening indicators—not legal proof of authenticity.
              Recorded QR and barcode values come from CSV fields rather than live manufacturer
              registries; conflicting signals trigger{' '}
              <span className="font-medium text-amber-800">REQUIRES MANUAL REVIEW</span>.
            </p>
          </div>
        </div>
      </section>

      {/* Current Workspace Session Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Database className="w-5 h-5 text-slate-500 shrink-0" aria-hidden="true" />
          <div className="text-sm">
            <span className="font-semibold text-slate-900">Session Status: </span>
            <span className="text-slate-600">
              {health?.dataset_summary
                ? `${health.dataset_summary.filename} (${health.dataset_summary.rows.toLocaleString()} rows · ${health.dataset_summary.mode} mode)`
                : 'No CSV loaded yet'}
              {' · '}
              {health?.models_trained
                ? `Trained model artifacts ready (${health.trained_dataset || 'saved'})`
                : 'Models awaiting training'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {health?.dataset_loaded && (
            <button
              type="button"
              onClick={() => onNavigate('analysis')}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              View Analysis
            </button>
          )}
          {health?.models_trained && (
            <button
              type="button"
              onClick={() => onNavigate('ml')}
              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              View ML Metrics
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

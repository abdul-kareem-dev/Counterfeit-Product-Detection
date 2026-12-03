import {
  AlertCircle,
  ArrowRight,
  BrainCircuit,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { RiskIndicator } from '../components/RiskBadge';
import { predictBatchCsv, predictSingleProduct } from '../lib/api';
import type {
  DatasetSummary,
  HealthState,
  PageId,
  PredictionRecord,
  PredictionSummary,
} from '../types/api';

interface VerifyPageProps {
  health: HealthState | null;
  activeSummary: DatasetSummary | null;
  onNavigate: (page: PageId) => void;
  onRefreshState: () => Promise<void>;
}

interface SingleFormState {
  product_id: string;
  product_category: string;
  brand: string;
  listed_price: string;
  seller_rating: string;
  packaging_quality_score: string;
  qr_code_valid: number;
  barcode_valid: number;
  manufacturer_details_match: number;
}

const DEFAULT_FORM: SingleFormState = {
  product_id: 'PRD-TEST-101',
  product_category: 'Electronics',
  brand: 'NovaTech',
  listed_price: '245.00',
  seller_rating: '4.65',
  packaging_quality_score: '8.75',
  qr_code_valid: 1,
  barcode_valid: 1,
  manufacturer_details_match: 1,
};

export function VerifyPage({
  health,
  activeSummary,
  onNavigate,
  onRefreshState,
}: VerifyPageProps) {
  const [form, setForm] = useState<SingleFormState>(DEFAULT_FORM);
  const [submittingSingle, setSubmittingSingle] = useState(false);
  const [singleResult, setSingleResult] = useState<PredictionRecord | null>(null);
  const [singleError, setSingleError] = useState<string | null>(null);

  const batchInputRef = useRef<HTMLInputElement>(null);
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchOutput, setBatchOutput] = useState<{
    filename: string;
    total_records: number;
    saved_to_history: number;
    summary: PredictionSummary;
  } | null>(null);

  const modelsReady = Boolean(health?.models_trained);

  const applyPreset = (preset: 'genuine' | 'counterfeit' | 'conflict') => {
    if (preset === 'genuine') {
      setForm({
        product_id: 'PRD-GEN-882',
        product_category: 'Cosmetics',
        brand: 'DermaPlus',
        listed_price: '320.00',
        seller_rating: '4.78',
        packaging_quality_score: '8.90',
        qr_code_valid: 1,
        barcode_valid: 1,
        manufacturer_details_match: 1,
      });
    } else if (preset === 'counterfeit') {
      setForm({
        product_id: 'PRD-CNT-404',
        product_category: 'Electronics',
        brand: 'Apex',
        listed_price: '29.50',
        seller_rating: '2.40',
        packaging_quality_score: '3.80',
        qr_code_valid: 0,
        barcode_valid: 0,
        manufacturer_details_match: 0,
      });
    } else {
      setForm({
        product_id: 'PRD-REV-519',
        product_category: 'Pharmaceuticals',
        brand: 'WellMed',
        listed_price: '149.00',
        seller_rating: '4.30',
        packaging_quality_score: '7.60',
        qr_code_valid: 0,
        barcode_valid: 1,
        manufacturer_details_match: 1,
      });
    }
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingSingle(true);
    setSingleError(null);
    try {
      const res = await predictSingleProduct(form);
      setSingleResult(res.result);
      await onRefreshState();
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Prediction failed.');
    } finally {
      setSubmittingSingle(false);
    }
  };

  const handleBatchUpload = async (file?: File, sample?: 'prediction') => {
    setSubmittingBatch(true);
    setBatchError(null);
    try {
      const res = await predictBatchCsv(file, sample);
      setBatchOutput({
        filename: res.filename,
        total_records: res.total_records,
        saved_to_history: res.saved_to_history,
        summary: res.summary,
      });
      await onRefreshState();
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Batch prediction failed.');
    } finally {
      setSubmittingBatch(false);
    }
  };

  if (!modelsReady) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-xl mx-auto">
        <BrainCircuit className="w-10 h-10 text-slate-400 mx-auto mb-3" aria-hidden="true" />
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Trained Models Required Before Verification
        </h2>
        <p className="text-sm text-slate-600 mt-1.5">
          Upload a labeled CSV dataset and train the Random Forest and Isolation Forest models first
          to enable single-product and batch CSV verification.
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
            onClick={() => onNavigate('ml')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <span>Go to ML Evaluation</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Product Authenticity Verification
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Screen an individual product manually or upload a CSV batch. All results are logged in
          SQLite verification history.
        </p>
      </div>

      {/* Option A: Individual Product Screening */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSingleSubmit}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Option A: Individual Product Screening
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter product attributes for real-time Random Forest + Isolation Forest scoring
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('genuine')}
                className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap"
              >
                Preset: Genuine
              </button>
              <button
                type="button"
                onClick={() => applyPreset('counterfeit')}
                className="px-2.5 py-1 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap"
              >
                Preset: Counterfeit
              </button>
              <button
                type="button"
                onClick={() => applyPreset('conflict')}
                className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 whitespace-nowrap"
              >
                Preset: Conflict
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-pid">
                Product ID
              </label>
              <input
                id="pv-pid"
                type="text"
                required
                value={form.product_id}
                onChange={(e) => setForm({ ...form, product_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-cat">
                Product Category
              </label>
              <input
                id="pv-cat"
                type="text"
                required
                placeholder="e.g. Electronics, Pharmaceuticals"
                value={form.product_category}
                onChange={(e) => setForm({ ...form, product_category: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-brand">
                Brand Name
              </label>
              <input
                id="pv-brand"
                type="text"
                required
                placeholder="e.g. NovaTech, WellMed"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-price">
                Listed Price ($)
              </label>
              <input
                id="pv-price"
                type="number"
                step="0.01"
                min="0"
                required
                value={form.listed_price}
                onChange={(e) => setForm({ ...form, listed_price: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-rating">
                Seller Rating (0.0 – 5.0)
              </label>
              <input
                id="pv-rating"
                type="number"
                step="0.01"
                min="0"
                max="5"
                required
                value={form.seller_rating}
                onChange={(e) => setForm({ ...form, seller_rating: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-pkg">
                Packaging Quality Score (0.0 – 10.0)
              </label>
              <input
                id="pv-pkg"
                type="number"
                step="0.01"
                min="0"
                max="10"
                required
                value={form.packaging_quality_score}
                onChange={(e) => setForm({ ...form, packaging_quality_score: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-qr">
                Recorded QR Indicator
              </label>
              <select
                id="pv-qr"
                value={form.qr_code_valid}
                onChange={(e) => setForm({ ...form, qr_code_valid: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
              >
                <option value={1}>1 (Valid)</option>
                <option value={0}>0 (Invalid)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-bc">
                Recorded Barcode Indicator
              </label>
              <select
                id="pv-bc"
                value={form.barcode_valid}
                onChange={(e) => setForm({ ...form, barcode_valid: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
              >
                <option value={1}>1 (Valid)</option>
                <option value={0}>0 (Invalid)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="pv-mfg">
                Manufacturer Details Match
              </label>
              <select
                id="pv-mfg"
                value={form.manufacturer_details_match}
                onChange={(e) =>
                  setForm({ ...form, manufacturer_details_match: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-800"
              >
                <option value={1}>1 (Match)</option>
                <option value={0}>0 (Mismatch)</option>
              </select>
            </div>
          </div>

          {singleError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {singleError}
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={submittingSingle}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
            >
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              <span>{submittingSingle ? 'Running Models...' : 'Verify Product Authenticity'}</span>
            </button>
          </div>
        </form>

        {/* Individual Screening Output Card */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          {!singleResult ? (
            <div className="py-16 text-center space-y-2">
              <ClipboardCheck className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
              <div className="font-display text-base font-semibold text-slate-800">
                Screening Result Preview
              </div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Submit the form on the left to inspect the Random Forest prediction, Isolation Forest
                anomaly flag, risk status, and attribute-level evidence summary.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <div className="font-mono text-xs text-slate-500">{singleResult.product_id}</div>
                  <div className="font-display text-lg font-bold text-slate-900 mt-0.5">
                    {singleResult.brand} · {singleResult.product_category}
                  </div>
                </div>
                <RiskIndicator status={singleResult.risk_status} size="lg" />
              </div>

              {/* Model Outputs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <div className="text-xs text-slate-500">Random Forest</div>
                  <div className="font-display text-base font-bold text-slate-900 mt-0.5">
                    {singleResult.rf_prediction}
                  </div>
                  <div className="font-mono text-xs text-slate-500 tabular-nums">
                    {(singleResult.rf_probability * 100).toFixed(1)}% confidence
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500">Counterfeit Prob.</div>
                  <div className="font-mono text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                    {(singleResult.counterfeit_probability * 100).toFixed(1)}%
                  </div>
                  <div className="font-mono text-xs text-slate-500 tabular-nums">
                    Genuine: {((singleResult.genuine_probability ?? 1 - singleResult.counterfeit_probability) * 100).toFixed(1)}%
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500">Isolation Forest</div>
                  <div className="font-display text-sm font-semibold text-slate-900 mt-0.5">
                    {singleResult.iso_anomaly_status}
                  </div>
                  <div className="font-mono text-xs text-slate-500 tabular-nums">
                    Score: {singleResult.iso_anomaly_score.toFixed(4)} (flag {singleResult.iso_anomaly_flag})
                  </div>
                </div>
              </div>

              {/* Manual Review Trigger Conditions */}
              {singleResult.manual_review_reasons && singleResult.manual_review_reasons.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-xs text-amber-900 space-y-1">
                  <div className="font-semibold">Manual Review Conditions Triggered</div>
                  <ul className="list-disc list-inside space-y-0.5">
                    {singleResult.manual_review_reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Evidence Summary */}
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <h3 className="text-xs font-semibold text-slate-700">
                  Evidence Summary (Available Product Attributes)
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {(Array.isArray(singleResult.evidence_summary)
                    ? singleResult.evidence_summary
                    : [singleResult.evidence_summary]
                  ).map((line, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-slate-400 select-none">•</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                Screening result saved to SQLite verification history. Predictions are statistical
                screening indicators, not legal proof of authenticity, and recorded QR/barcode values
                reflect submitted attributes rather than live manufacturer verification.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Option B: Bulk CSV Batch Prediction */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Option B: Bulk CSV Batch Prediction
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload an unlabeled prediction CSV (preserves all original columns and appends ML predictions & risk status)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={batchInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleBatchUpload(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={submittingBatch}
              onClick={() => batchInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{submittingBatch ? 'Scoring CSV...' : 'Upload Prediction CSV'}</span>
            </button>
            <button
              type="button"
              disabled={submittingBatch}
              onClick={() => handleBatchUpload(undefined, 'prediction')}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Score Sample Prediction CSV</span>
            </button>
            {activeSummary && !activeSummary.has_authenticity_label && (
              <button
                type="button"
                disabled={submittingBatch}
                onClick={() => handleBatchUpload()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <span>Score Active CSV ({activeSummary.filename})</span>
              </button>
            )}
          </div>
        </div>

        {batchError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{batchError}</span>
          </div>
        )}

        {batchOutput ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Batch File</div>
                <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">{batchOutput.filename}</div>
                <div className="font-mono text-xs text-slate-500 tabular-nums">
                  {batchOutput.total_records.toLocaleString()} products
                </div>
              </div>
              <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-lg">
                <div className="text-xs text-emerald-800">GENUINE</div>
                <div className="font-mono text-xl font-bold text-emerald-800 mt-0.5 tabular-nums">
                  {batchOutput.summary.genuine_detected.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 bg-red-50/70 border border-red-200 rounded-lg">
                <div className="text-xs text-red-800">COUNTERFEIT</div>
                <div className="font-mono text-xl font-bold text-red-800 mt-0.5 tabular-nums">
                  {batchOutput.summary.counterfeit_detected.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg">
                <div className="text-xs text-amber-800">MANUAL REVIEW</div>
                <div className="font-mono text-xl font-bold text-amber-800 mt-0.5 tabular-nums">
                  {batchOutput.summary.manual_review.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">Anomaly Flags</div>
                <div className="font-mono text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
                  {batchOutput.summary.anomalies.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href="/api/download/results"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Processed CSV</span>
              </a>
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Inspect Full Results Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Upload a CSV without <span className="font-mono">authenticity_label</span> (or click
            "Score Sample Prediction CSV") to generate batch predictions and exportable results.
          </p>
        )}
      </section>
    </div>
  );
}

import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { loadSampleCsv, uploadCsvFile } from '../lib/api';
import type { DatasetSummary, PageId } from '../types/api';

interface UploadPageProps {
  activeSummary: DatasetSummary | null;
  onUploadSuccess: (summary: DatasetSummary) => Promise<void>;
  onNavigate: (page: PageId) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadPage({ activeSummary, onUploadSuccess, onNavigate }: UploadPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);

  const processFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setErrorMsg('Invalid file format. Please upload a .csv file.');
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    setUploadStatusMsg(null);
    try {
      const res = await uploadCsvFile(file);
      await onUploadSuccess(res.summary);
      setUploadStatusMsg(
        `Validated ${res.summary.filename} (${res.summary.rows.toLocaleString()} rows × ${res.summary.columns} columns) in ${
          res.summary.mode === 'training' ? 'Training / Analysis Mode' : 'Prediction Mode'
        }.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to validate and upload CSV.');
    } finally {
      setUploading(false);
    }
  };

  const handleSample = async (kind: 'training' | 'prediction') => {
    setUploading(true);
    setErrorMsg(null);
    setUploadStatusMsg(null);
    try {
      const res = await loadSampleCsv(kind);
      await onUploadSuccess(res.summary);
      setUploadStatusMsg(
        `Loaded sample dataset ${res.summary.filename} (${res.summary.rows.toLocaleString()} rows × ${res.summary.columns} columns) in ${
          res.summary.mode === 'training' ? 'Training / Analysis Mode' : 'Prediction Mode'
        }.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sample CSV.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            CSV Dataset Upload & Schema Audit
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload a labeled CSV for training and analysis, or an unlabeled product CSV for prediction screening.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/download/sample/training"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Training CSV Sample</span>
          </a>
          <a
            href="/api/download/sample/prediction"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Prediction CSV Sample</span>
          </a>
        </div>
      </div>

      {/* Drag and Drop Upload Panel */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`bg-white border-2 border-dashed rounded-xl p-8 sm:p-10 text-center transition-colors ${
          dragging ? 'border-blue-700 bg-blue-50/40' : 'border-slate-300'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) processFile(file);
            e.target.value = '';
          }}
        />

        <div className="max-w-lg mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto">
            <Upload className="w-5 h-5 text-slate-700" aria-hidden="true" />
          </div>

          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {uploading ? 'Validating and analyzing CSV...' : 'Drop your product CSV file here'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Required columns: product_id, product_category, brand, listed_price, seller_rating,
              packaging_quality_score, qr_code_valid, barcode_valid, manufacturer_details_match.
              Include authenticity_label for Training Mode.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              Browse CSV File
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => handleSample('training')}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              Load Sample Training CSV (10,000 rows)
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => handleSample('prediction')}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              Load Sample Prediction CSV
            </button>
          </div>
        </div>
      </div>

      {/* Validation Error or Status Banner */}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-red-900">CSV Validation Error</h3>
            <p className="text-sm text-red-700 mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      {uploadStatusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-emerald-900">Upload Verified</h3>
              <p className="text-sm text-emerald-800 mt-0.5">{uploadStatusMsg}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('analysis')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <span>Dataset Analysis</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {activeSummary?.mode === 'training' ? (
              <button
                type="button"
                onClick={() => onNavigate('ml')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <span>Train ML Models</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('verify')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <span>Run Batch Prediction</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Dataset Summary & Data Quality Report */}
      {activeSummary && (
        <div className="space-y-6">
          {/* File Metadata & Quality Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Filename</div>
              <div className="font-display text-sm font-semibold text-slate-900 mt-1 truncate" title={activeSummary.filename}>
                {activeSummary.filename}
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {formatBytes(activeSummary.file_size_bytes)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Detected Mode</div>
              <div className="font-display text-sm font-semibold text-slate-900 mt-1">
                {activeSummary.mode === 'training' ? 'Training / Analysis' : 'Prediction Only'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {activeSummary.has_authenticity_label ? 'Target label present' : 'No target label'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Dimensions</div>
              <div className="font-mono text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                {activeSummary.rows.toLocaleString()} × {activeSummary.columns}
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {activeSummary.cleaned_rows.toLocaleString()} clean rows
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Missing Values</div>
              <div className="font-mono text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                {activeSummary.total_missing_values.toLocaleString()}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Handled in ML pipeline</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Duplicates</div>
              <div className="font-mono text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                {activeSummary.duplicate_rows.toLocaleString()} / {activeSummary.duplicate_product_ids.toLocaleString()}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Rows / Product IDs</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Cardinality</div>
              <div className="font-mono text-lg font-semibold text-slate-900 mt-1 tabular-nums">
                {activeSummary.unique_categories} / {activeSummary.unique_brands}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Categories / Brands</div>
            </div>
          </div>

          {activeSummary.type_warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
              <div className="font-semibold">Data Type Notices</div>
              <ul className="list-disc list-inside mt-1 space-y-0.5 text-xs">
                {activeSummary.type_warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Schema & Data Types Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Detected Columns & Data Quality
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatic schema verification across all {activeSummary.columns} detected columns
                </p>
              </div>
              <FileSpreadsheet className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4">Column Name</th>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Pandas Dtype</th>
                    <th className="py-2.5 px-4 text-right">Missing Values</th>
                    <th className="py-2.5 px-4 text-right">Unique Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSummary.dtypes.map((col) => (
                    <tr key={col.column} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900">
                        {col.column}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{col.role}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{col.dtype}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                        {col.missing.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                        {col.unique.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* First 10 Records Preview */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Dataset Preview (First 10 Records)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Raw parsed rows from {activeSummary.filename}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analysis')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Open Dataset Analysis</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                    {activeSummary.column_names.map((col) => (
                      <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSummary.preview_rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      {activeSummary.column_names.map((col) => {
                        const val = row[col];
                        const isNumeric = typeof val === 'number';
                        return (
                          <td
                            key={col}
                            className={`py-2 px-3 whitespace-nowrap ${
                              isNumeric ? 'font-mono tabular-nums text-slate-700' : 'text-slate-800'
                            }`}
                          >
                            {val === null || val === undefined ? (
                              <span className="text-amber-700 font-mono">NaN</span>
                            ) : (
                              String(val)
                            )}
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
      )}
    </div>
  );
}

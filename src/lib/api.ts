import type {
  DashboardPayload,
  DatasetAnalysis,
  DatasetSummary,
  HealthState,
  ModelEvaluation,
  PredictionRecord,
  PredictionSummary,
} from '../types/api';

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthState> {
  const res = await fetch('/api/health');
  return handleResponse<HealthState>(res);
}

export async function uploadCsvFile(file: File): Promise<{
  status: string;
  summary: DatasetSummary;
  analysis: DatasetAnalysis;
  models_trained: boolean;
}> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });
  return handleResponse(res);
}

export async function loadSampleCsv(sample: 'training' | 'prediction'): Promise<{
  status: string;
  summary: DatasetSummary;
  analysis: DatasetAnalysis;
  models_trained: boolean;
}> {
  const res = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sample }),
  });
  return handleResponse(res);
}

export async function fetchAnalysis(): Promise<{
  dataset_loaded: boolean;
  analysis: DatasetAnalysis | null;
}> {
  const res = await fetch('/api/analysis');
  return handleResponse(res);
}

export async function trainModels(): Promise<{
  status: string;
  evaluation: ModelEvaluation;
  screening_summary: PredictionSummary;
}> {
  const res = await fetch('/api/train', { method: 'POST' });
  return handleResponse(res);
}

export async function fetchEvaluation(): Promise<{
  models_trained: boolean;
  evaluation: ModelEvaluation | null;
}> {
  const res = await fetch('/api/evaluation');
  return handleResponse(res);
}

export async function predictSingleProduct(payload: {
  product_id: string;
  product_category: string;
  brand: string;
  listed_price: number | string;
  seller_rating: number | string;
  packaging_quality_score: number | string;
  qr_code_valid: number;
  barcode_valid: number;
  manufacturer_details_match: number;
}): Promise<{ result: PredictionRecord }> {
  const res = await fetch('/api/predict/single', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function predictBatchCsv(file?: File, sample?: 'prediction'): Promise<{
  status: string;
  filename: string;
  total_records: number;
  saved_to_history: number;
  summary: PredictionSummary;
  results: PredictionRecord[];
  truncated_preview: boolean;
}> {
  if (file) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/predict/batch', {
      method: 'POST',
      body: formData,
    });
    return handleResponse(res);
  }
  const res = await fetch('/api/predict/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sample ? { sample } : {}),
  });
  return handleResponse(res);
}

export async function fetchLatestPredictions(params: {
  category?: string;
  brand?: string;
  prediction?: string;
  risk_status?: string;
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  has_results: boolean;
  source_label: string | null;
  total_unfiltered: number;
  total_filtered: number;
  summary: PredictionSummary;
  filters: { categories: string[]; brands: string[] };
  results: PredictionRecord[];
}> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });
  const res = await fetch(`/api/predictions/latest?${qs.toString()}`);
  return handleResponse(res);
}

export async function fetchDashboard(params: {
  category?: string;
  brand?: string;
  prediction?: string;
  risk_status?: string;
  source?: 'auto' | 'latest' | 'history';
}): Promise<DashboardPayload> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });
  const res = await fetch(`/api/dashboard?${qs.toString()}`);
  return handleResponse(res);
}

export async function fetchHistory(params: {
  q?: string;
  category?: string;
  brand?: string;
  prediction?: string;
  risk_status?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  total: number;
  records: PredictionRecord[];
  filters: { categories: string[]; brands: string[] };
  summary: {
    total: number;
    genuine: number;
    counterfeit: number;
    manual_review: number;
    anomalies: number;
  };
}> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });
  const res = await fetch(`/api/history?${qs.toString()}`);
  return handleResponse(res);
}

export async function deleteHistoryRecord(id: number): Promise<void> {
  const res = await fetch(`/api/history/${id}`, { method: 'DELETE' });
  await handleResponse(res);
}

export async function clearAllHistory(): Promise<void> {
  const res = await fetch('/api/history/clear', { method: 'POST' });
  await handleResponse(res);
}

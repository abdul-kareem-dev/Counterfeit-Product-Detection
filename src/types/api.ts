export type PageId =
  | 'overview'
  | 'upload'
  | 'analysis'
  | 'ml'
  | 'verify'
  | 'results'
  | 'history';

export type RiskStatus = 'GENUINE' | 'COUNTERFEIT' | 'REQUIRES MANUAL REVIEW';

export interface ColumnDtypeInfo {
  column: string;
  dtype: string;
  role: string;
  missing: number;
  unique: number;
}

export interface DatasetSummary {
  filename: string;
  file_size_bytes: number;
  mode: 'training' | 'prediction';
  has_authenticity_label: boolean;
  rows: number;
  columns: number;
  cleaned_rows: number;
  column_names: string[];
  total_missing_values: number;
  missing_by_column: Record<string, number>;
  duplicate_rows: number;
  duplicate_product_ids: number;
  unique_brands: number;
  unique_categories: number;
  type_warnings: string[];
  dtypes: ColumnDtypeInfo[];
  preview_rows: Record<string, string | number | null>[];
  genuine_count?: number;
  counterfeit_count?: number;
  genuine_pct?: number;
  counterfeit_pct?: number;
}

export interface QuantileStats {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  mean: number;
}

export interface NumericalDistribution {
  labels: string[];
  genuine?: number[];
  counterfeit?: number[];
  overall?: number[];
  quantiles: Record<string, QuantileStats>;
}

export interface DatasetAnalysis {
  summary: DatasetSummary;
  authenticity_distribution: {
    labels: string[];
    counts: number[];
  } | null;
  category_distribution: {
    labels: string[];
    genuine?: number[];
    counterfeit?: number[];
    totals: number[];
  };
  brand_distribution: {
    labels: string[];
    genuine?: number[];
    counterfeit?: number[];
    totals: number[];
  };
  numerical_distributions: Record<string, NumericalDistribution>;
  binary_breakdown: Record<
    string,
    {
      labels: string[];
      genuine?: number[];
      counterfeit?: number[];
      overall?: number[];
    }
  >;
  correlation_matrix: {
    columns: string[];
    matrix: number[][];
  };
  descriptive_stats: {
    column: string;
    count: number;
    mean: number;
    std: number;
    min: number;
    q25: number;
    median: number;
    q75: number;
    max: number;
  }[];
  statistical_tests: {
    mann_whitney: {
      feature: string;
      test: string;
      statistic: number;
      p_value: number;
      significant: boolean;
      genuine_median: number;
      counterfeit_median: number;
    }[];
    chi_square: {
      feature: string;
      test: string;
      chi2: number;
      dof: number;
      p_value: number;
      significant: boolean;
    }[];
  };
}

export interface ModelEvaluation {
  dataset_name: string;
  trained_at: string;
  evaluation_scope: string;
  split: {
    total_records: number;
    train_rows: number;
    test_rows: number;
    test_size_ratio: number;
    random_state: number;
    stratified: boolean;
    test_class_support: {
      Counterfeit: number;
      Genuine: number;
    };
  };
  random_forest: {
    config: {
      n_estimators: number;
      random_state: number;
      class_weight: string;
      min_samples_leaf: number;
      excluded_features: string[];
    };
    metrics: {
      accuracy: number;
      precision: number;
      recall: number;
      f1_score: number;
      roc_auc: number;
    };
    confusion_matrix: {
      labels: string[];
      matrix: number[][];
      true_counterfeit_pred_counterfeit: number;
      true_counterfeit_pred_genuine: number;
      true_genuine_pred_counterfeit: number;
      true_genuine_pred_genuine: number;
    };
    classification_report: Record<
      string,
      {
        precision: number;
        recall: number;
        f1_score: number;
        support: number;
      }
    >;
    feature_importance: {
      raw_feature: string;
      feature: string;
      importance: number;
    }[];
  };
  isolation_forest: {
    config: {
      n_estimators: number;
      contamination: string;
      random_state: number;
      trained_without_labels: boolean;
    };
    metrics_against_test_labels: {
      accuracy: number;
      precision: number;
      recall: number;
      f1_score: number;
    };
    anomaly_distribution: {
      anomaly_count: number;
      normal_count: number;
      anomaly_pct: number;
      normal_pct: number;
    };
    score_histogram: {
      labels: string[];
      anomaly: number[];
      normal: number[];
    };
    interpretation_note: string;
  };
  comparison: {
    algorithm: string;
    accuracy: number;
    precision: number;
    recall: number;
    f1_score: number;
    roc_auc: number | null;
  }[];
  reference_stats: {
    seller_rating_median: number;
    packaging_quality_median: number;
    listed_price_median: number;
    categories: string[];
    brands: string[];
  };
}

export interface PredictionRecord {
  id?: number;
  product_id: string;
  product_category: string;
  brand: string;
  listed_price: number | null;
  seller_rating: number | null;
  packaging_quality_score: number | null;
  qr_code_valid: number | null;
  barcode_valid: number | null;
  manufacturer_details_match: number | null;
  actual_label?: string | null;
  rf_prediction: 'Genuine' | 'Counterfeit' | string;
  rf_probability: number;
  genuine_probability?: number;
  counterfeit_probability: number;
  iso_anomaly_flag: number;
  iso_anomaly_status: string;
  iso_anomaly_score: number;
  risk_status: RiskStatus;
  manual_review_reasons?: string[];
  evidence_summary: string[] | string;
  evidence_list?: string[];
  source_type?: string;
  batch_filename?: string | null;
  created_at?: string;
}

export interface PredictionSummary {
  total: number;
  genuine_detected: number;
  counterfeit_detected: number;
  manual_review: number;
  rf_genuine: number;
  rf_counterfeit: number;
  genuine_pct: number;
  counterfeit_pct: number;
  anomalies: number;
  anomaly_pct: number;
}

export interface DashboardPayload {
  source_label: string;
  has_data: boolean;
  stats: PredictionSummary & {
    category_breakdown: {
      labels: string[];
      genuine: number[];
      counterfeit: number[];
      manual_review: number[];
      totals: number[];
    };
    brand_suspicious_breakdown: {
      labels: string[];
      genuine: number[];
      counterfeit: number[];
      manual_review: number[];
      anomalies: number[];
    };
    risk_status_breakdown: {
      labels: string[];
      counts: number[];
    };
  };
  filters: {
    categories: string[];
    brands: string[];
  };
  evaluation: ModelEvaluation | null;
}

export interface HealthState {
  status: string;
  models_trained: boolean;
  dataset_loaded: boolean;
  dataset_summary: DatasetSummary | null;
  trained_dataset: string | null;
  trained_at: string | null;
  has_batch_results: boolean;
  batch_results_count: number;
}

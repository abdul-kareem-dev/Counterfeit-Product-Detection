"""Machine Learning training, evaluation, persistence, and inference module.

Reproduces the reference Colab notebook methodology:
- Stratified 80:20 train-test split (random_state=42)
- Random Forest Classifier (n_estimators=250, random_state=42, class_weight='balanced', min_samples_leaf=2)
- Isolation Forest (n_estimators=250, contamination='auto', random_state=42) trained strictly without labels
- Identical preprocessing pipelines persisted via joblib
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from backend.csv_processor import (
    BINARY_COLUMNS,
    CATEGORICAL_COLUMNS,
    NUMERICAL_COLUMNS,
    TARGET_COLUMN,
)

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(ROOT_DIR, "models")
RF_MODEL_PATH = os.path.join(MODELS_DIR, "random_forest_model.pkl")
ISO_MODEL_PATH = os.path.join(MODELS_DIR, "isolation_forest_model.pkl")
ISO_PREPROCESSOR_PATH = os.path.join(MODELS_DIR, "isolation_preprocessor.pkl")
METADATA_PATH = os.path.join(MODELS_DIR, "model_metadata.json")

FEATURE_COLUMNS = CATEGORICAL_COLUMNS + NUMERICAL_COLUMNS


def models_exist() -> bool:
    return (
        os.path.exists(RF_MODEL_PATH)
        and os.path.exists(ISO_MODEL_PATH)
        and os.path.exists(ISO_PREPROCESSOR_PATH)
        and os.path.exists(METADATA_PATH)
    )


def load_saved_models() -> Optional[Dict[str, Any]]:
    if not models_exist():
        return None
    try:
        rf_model = joblib.load(RF_MODEL_PATH)
        iso_model = joblib.load(ISO_MODEL_PATH)
        iso_preprocessor = joblib.load(ISO_PREPROCESSOR_PATH)
        with open(METADATA_PATH, "r", encoding="utf-8") as f:
            metadata = json.load(f)
        return {
            "rf_model": rf_model,
            "iso_model": iso_model,
            "iso_preprocessor": iso_preprocessor,
            "metadata": metadata,
        }
    except Exception:
        return None


def train_and_evaluate(df: pd.DataFrame, dataset_name: str = "uploaded.csv") -> Dict[str, Any]:
    """Train Random Forest and Isolation Forest using stratified 80:20 split and persist artifacts."""
    if TARGET_COLUMN not in df.columns:
        raise ValueError("Training requires 'authenticity_label' column in the dataset.")

    work_df = df.dropna(subset=[TARGET_COLUMN]).copy()
    if len(work_df) < 20:
        raise ValueError("Dataset must contain at least 20 labeled records for stratified 80:20 training and evaluation.")

    # Strictly exclude product_id and authenticity_label from predictive features
    X = work_df[FEATURE_COLUMNS].copy()
    y = work_df[TARGET_COLUMN].copy()

    class_counts = y.value_counts()
    if len(class_counts) < 2 or int(class_counts.min()) < 2:
        raise ValueError("Both 'Genuine' and 'Counterfeit' classes must have at least 2 records.")

    # Stratified 80:20 train-test split (matches Colab notebook)
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.20,
        random_state=42,
        stratify=y,
    )

    # 1. Random Forest Pipeline (preprocessing strictly inside pipeline to prevent leakage)
    rf_preprocessor = ColumnTransformer(
        transformers=[
            (
                "categorical",
                Pipeline(
                    steps=[
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("encoder", OneHotEncoder(handle_unknown="ignore")),
                    ]
                ),
                CATEGORICAL_COLUMNS,
            ),
            (
                "numerical",
                SimpleImputer(strategy="median"),
                NUMERICAL_COLUMNS,
            ),
        ]
    )

    rf_model = Pipeline(
        steps=[
            ("preprocessing", rf_preprocessor),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=250,
                    random_state=42,
                    class_weight="balanced",
                    min_samples_leaf=2,
                    n_jobs=-1,
                ),
            ),
        ]
    )

    rf_model.fit(X_train, y_train)
    rf_predictions = rf_model.predict(X_test)
    rf_proba = rf_model.predict_proba(X_test)
    classes_list = list(rf_model.classes_)
    cnt_idx = classes_list.index("Counterfeit")
    rf_counterfeit_proba = rf_proba[:, cnt_idx]

    rf_accuracy = float(accuracy_score(y_test, rf_predictions))
    rf_precision = float(precision_score(y_test, rf_predictions, pos_label="Counterfeit", zero_division=0))
    rf_recall = float(recall_score(y_test, rf_predictions, pos_label="Counterfeit", zero_division=0))
    rf_f1 = float(f1_score(y_test, rf_predictions, pos_label="Counterfeit", zero_division=0))
    try:
        y_test_binary = (y_test == "Counterfeit").astype(int)
        rf_roc_auc = float(roc_auc_score(y_test_binary, rf_counterfeit_proba))
    except Exception:
        rf_roc_auc = 0.0

    cm = confusion_matrix(y_test, rf_predictions, labels=["Counterfeit", "Genuine"])
    clf_report = classification_report(y_test, rf_predictions, output_dict=True, zero_division=0)

    # Feature importances from fitted preprocessor + classifier
    fitted_prep = rf_model.named_steps["preprocessing"]
    feature_names = fitted_prep.get_feature_names_out()
    importances = rf_model.named_steps["classifier"].feature_importances_
    fi_pairs = sorted(
        zip(feature_names, importances),
        key=lambda x: x[1],
        reverse=True,
    )[:12]
    feature_importance_list = [
        {
            "raw_feature": str(name),
            "feature": _format_feature_name(str(name)),
            "importance": round(float(imp), 5),
        }
        for name, imp in fi_pairs
    ]

    # 2. Isolation Forest Pipeline (unsupervised: trained WITHOUT authenticity_label)
    iso_preprocessor = ColumnTransformer(
        transformers=[
            (
                "categorical",
                Pipeline(
                    steps=[
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("encoder", OneHotEncoder(handle_unknown="ignore")),
                    ]
                ),
                CATEGORICAL_COLUMNS,
            ),
            (
                "numerical",
                Pipeline(
                    steps=[
                        ("imputer", SimpleImputer(strategy="median")),
                        ("scaler", StandardScaler()),
                    ]
                ),
                NUMERICAL_COLUMNS,
            ),
        ]
    )

    X_train_iso = iso_preprocessor.fit_transform(X_train)
    X_test_iso = iso_preprocessor.transform(X_test)

    iso_model = IsolationForest(
        n_estimators=250,
        contamination="auto",
        random_state=42,
        n_jobs=-1,
    )
    iso_model.fit(X_train_iso)

    iso_predictions = iso_model.predict(X_test_iso)  # -1 = Anomaly, 1 = Normal
    iso_scores = iso_model.decision_function(X_test_iso)

    iso_anomaly_flags = (iso_predictions == -1).astype(int)
    actual_counterfeit = (y_test == "Counterfeit").astype(int)

    iso_accuracy = float(accuracy_score(actual_counterfeit, iso_anomaly_flags))
    iso_precision = float(precision_score(actual_counterfeit, iso_anomaly_flags, zero_division=0))
    iso_recall = float(recall_score(actual_counterfeit, iso_anomaly_flags, zero_division=0))
    iso_f1 = float(f1_score(actual_counterfeit, iso_anomaly_flags, zero_division=0))

    anomaly_count = int(np.sum(iso_predictions == -1))
    normal_count = int(np.sum(iso_predictions == 1))

    # Score histogram on held-out test set
    score_edges = np.linspace(float(iso_scores.min()), float(iso_scores.max()), 11)
    score_labels = [f"{score_edges[i]:.3f} to {score_edges[i+1]:.3f}" for i in range(len(score_edges) - 1)]
    anom_hist, _ = np.histogram(iso_scores[iso_predictions == -1], bins=score_edges)
    norm_hist, _ = np.histogram(iso_scores[iso_predictions == 1], bins=score_edges)

    # Reference medians computed strictly from X_train for honest evidence context (no test leakage)
    train_reference_stats = {
        "seller_rating_median": round(float(X_train["seller_rating"].median()), 3),
        "packaging_quality_median": round(float(X_train["packaging_quality_score"].median()), 3),
        "listed_price_median": round(float(X_train["listed_price"].median()), 3),
        "categories": sorted([str(c) for c in X_train["product_category"].dropna().unique()]),
        "brands": sorted([str(b) for b in X_train["brand"].dropna().unique()]),
    }

    trained_at = datetime.now(timezone.utc).isoformat()

    evaluation_payload = {
        "dataset_name": dataset_name,
        "trained_at": trained_at,
        "evaluation_scope": "Held-Out Test Set (20% Stratified Split)",
        "split": {
            "total_records": int(len(work_df)),
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
            "test_size_ratio": 0.20,
            "random_state": 42,
            "stratified": True,
            "test_class_support": {
                "Counterfeit": int((y_test == "Counterfeit").sum()),
                "Genuine": int((y_test == "Genuine").sum()),
            },
        },
        "random_forest": {
            "config": {
                "n_estimators": 250,
                "random_state": 42,
                "class_weight": "balanced",
                "min_samples_leaf": 2,
                "excluded_features": ["product_id", "authenticity_label"],
            },
            "metrics": {
                "accuracy": round(rf_accuracy, 4),
                "precision": round(rf_precision, 4),
                "recall": round(rf_recall, 4),
                "f1_score": round(rf_f1, 4),
                "roc_auc": round(rf_roc_auc, 4),
            },
            "confusion_matrix": {
                "labels": ["Counterfeit", "Genuine"],
                "matrix": [[int(cm[0, 0]), int(cm[0, 1])], [int(cm[1, 0]), int(cm[1, 1])]],
                "true_counterfeit_pred_counterfeit": int(cm[0, 0]),
                "true_counterfeit_pred_genuine": int(cm[0, 1]),
                "true_genuine_pred_counterfeit": int(cm[1, 0]),
                "true_genuine_pred_genuine": int(cm[1, 1]),
            },
            "classification_report": {
                label: {
                    "precision": round(float(vals["precision"]), 4),
                    "recall": round(float(vals["recall"]), 4),
                    "f1_score": round(float(vals["f1-score"]), 4),
                    "support": int(vals["support"]),
                }
                for label, vals in clf_report.items()
                if isinstance(vals, dict) and label in ("Counterfeit", "Genuine", "macro avg", "weighted avg")
            },
            "feature_importance": feature_importance_list,
        },
        "isolation_forest": {
            "config": {
                "n_estimators": 250,
                "contamination": "auto",
                "random_state": 42,
                "trained_without_labels": True,
            },
            "metrics_against_test_labels": {
                "accuracy": round(iso_accuracy, 4),
                "precision": round(iso_precision, 4),
                "recall": round(iso_recall, 4),
                "f1_score": round(iso_f1, 4),
            },
            "anomaly_distribution": {
                "anomaly_count": anomaly_count,
                "normal_count": normal_count,
                "anomaly_pct": round((anomaly_count / len(X_test)) * 100, 2),
                "normal_pct": round((normal_count / len(X_test)) * 100, 2),
            },
            "score_histogram": {
                "labels": score_labels,
                "anomaly": [int(x) for x in anom_hist],
                "normal": [int(x) for x in norm_hist],
            },
            "interpretation_note": (
                "Isolation Forest is an unsupervised anomaly detector trained without authenticity_label. "
                "An anomaly flag (-1) denotes an unusual attribute combination relative to the training distribution, "
                "not definitive proof of counterfeiting."
            ),
        },
        "comparison": [
            {
                "algorithm": "Random Forest Classifier (Supervised)",
                "accuracy": round(rf_accuracy, 4),
                "precision": round(rf_precision, 4),
                "recall": round(rf_recall, 4),
                "f1_score": round(rf_f1, 4),
                "roc_auc": round(rf_roc_auc, 4),
            },
            {
                "algorithm": "Isolation Forest (Unsupervised Anomaly Flag vs Ground Truth)",
                "accuracy": round(iso_accuracy, 4),
                "precision": round(iso_precision, 4),
                "recall": round(iso_recall, 4),
                "f1_score": round(iso_f1, 4),
                "roc_auc": None,
            },
        ],
        "reference_stats": train_reference_stats,
    }

    # Persist artifacts
    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(rf_model, RF_MODEL_PATH)
    joblib.dump(iso_model, ISO_MODEL_PATH)
    joblib.dump(iso_preprocessor, ISO_PREPROCESSOR_PATH)
    with open(METADATA_PATH, "w", encoding="utf-8") as f:
        json.dump(evaluation_payload, f, indent=2)

    return evaluation_payload


def predict_dataframe(
    df: pd.DataFrame,
    bundle: Optional[Dict[str, Any]] = None,
) -> Tuple[List[Dict[str, Any]], pd.DataFrame]:
    """Run Random Forest + Isolation Forest inference on a DataFrame, preserving all original columns."""
    if bundle is None:
        bundle = load_saved_models()
    if bundle is None:
        raise RuntimeError("No trained models found. Please upload a labeled CSV and train the models first.")

    rf_model = bundle["rf_model"]
    iso_model = bundle["iso_model"]
    iso_preprocessor = bundle["iso_preprocessor"]
    ref_stats = bundle.get("metadata", {}).get("reference_stats", {})

    X_input = df[FEATURE_COLUMNS].copy()

    # Random Forest inference
    rf_preds = rf_model.predict(X_input)
    rf_proba = rf_model.predict_proba(X_input)
    classes = list(rf_model.classes_)
    gen_idx = classes.index("Genuine")
    cnt_idx = classes.index("Counterfeit")

    # Isolation Forest inference
    X_iso = iso_preprocessor.transform(X_input)
    iso_flags = iso_model.predict(X_iso)  # -1 = Anomaly, 1 = Normal
    iso_scores = iso_model.decision_function(X_iso)

    export_df = df.copy()
    results: List[Dict[str, Any]] = []

    col_rf_pred: List[str] = []
    col_rf_prob: List[float] = []
    col_cnt_prob: List[float] = []
    col_iso_flag: List[int] = []
    col_iso_status: List[str] = []
    col_iso_score: List[float] = []
    col_risk_status: List[str] = []
    col_evidence: List[str] = []

    for i in range(len(df)):
        row = df.iloc[i]
        rf_pred = str(rf_preds[i])
        gen_p = float(rf_proba[i, gen_idx])
        cnt_p = float(rf_proba[i, cnt_idx])
        top_p = gen_p if rf_pred == "Genuine" else cnt_p

        iso_flag = int(iso_flags[i])
        iso_score = float(iso_scores[i])
        iso_status = "Anomaly Detected" if iso_flag == -1 else "Normal Pattern"

        has_missing = bool(X_input.iloc[i].isna().any())

        risk_status, review_reasons, evidence = _assess_risk_and_evidence(
            row=row,
            rf_pred=rf_pred,
            gen_prob=gen_p,
            cnt_prob=cnt_p,
            iso_flag=iso_flag,
            iso_score=iso_score,
            has_missing=has_missing,
            ref_stats=ref_stats,
        )

        record = {
            "product_id": str(row.get("product_id", f"ROW-{i + 1}")),
            "product_category": _safe_str(row.get("product_category"), "Unknown"),
            "brand": _safe_str(row.get("brand"), "Unknown"),
            "listed_price": _safe_num(row.get("listed_price")),
            "seller_rating": _safe_num(row.get("seller_rating")),
            "packaging_quality_score": _safe_num(row.get("packaging_quality_score")),
            "qr_code_valid": _safe_int(row.get("qr_code_valid")),
            "barcode_valid": _safe_int(row.get("barcode_valid")),
            "manufacturer_details_match": _safe_int(row.get("manufacturer_details_match")),
            "actual_label": _safe_str(row.get(TARGET_COLUMN), None) if TARGET_COLUMN in df.columns else None,
            "rf_prediction": rf_pred,
            "rf_probability": round(top_p, 4),
            "genuine_probability": round(gen_p, 4),
            "counterfeit_probability": round(cnt_p, 4),
            "iso_anomaly_flag": iso_flag,
            "iso_anomaly_status": iso_status,
            "iso_anomaly_score": round(iso_score, 4),
            "risk_status": risk_status,
            "manual_review_reasons": review_reasons,
            "evidence_summary": evidence,
        }
        results.append(record)

        col_rf_pred.append(rf_pred)
        col_rf_prob.append(round(top_p, 4))
        col_cnt_prob.append(round(cnt_p, 4))
        col_iso_flag.append(iso_flag)
        col_iso_status.append(iso_status)
        col_iso_score.append(round(iso_score, 4))
        col_risk_status.append(risk_status)
        col_evidence.append(" | ".join(evidence))

    export_df["rf_prediction"] = col_rf_pred
    export_df["rf_class_probability"] = col_rf_prob
    export_df["counterfeit_probability"] = col_cnt_prob
    export_df["isolation_forest_flag"] = col_iso_flag
    export_df["isolation_forest_status"] = col_iso_status
    export_df["isolation_forest_score"] = col_iso_score
    export_df["risk_status"] = col_risk_status
    export_df["evidence_summary"] = col_evidence

    return results, export_df


def predict_single_product(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Run inference for a single product submitted via the Product Verification form."""
    bundle = load_saved_models()
    if bundle is None:
        raise RuntimeError("No trained models found. Please upload a labeled CSV and train the models first.")

    row_dict = {
        "product_id": str(payload.get("product_id") or f"MAN-{int(datetime.now().timestamp())}").strip(),
        "product_category": str(payload.get("product_category", "")).strip() or np.nan,
        "brand": str(payload.get("brand", "")).strip() or np.nan,
        "listed_price": _to_float_or_nan(payload.get("listed_price")),
        "seller_rating": _to_float_or_nan(payload.get("seller_rating")),
        "packaging_quality_score": _to_float_or_nan(payload.get("packaging_quality_score")),
        "qr_code_valid": _to_float_or_nan(payload.get("qr_code_valid")),
        "barcode_valid": _to_float_or_nan(payload.get("barcode_valid")),
        "manufacturer_details_match": _to_float_or_nan(payload.get("manufacturer_details_match")),
    }
    single_df = pd.DataFrame([row_dict])
    results, _ = predict_dataframe(single_df, bundle=bundle)
    return results[0]


def _assess_risk_and_evidence(
    row: pd.Series,
    rf_pred: str,
    gen_prob: float,
    cnt_prob: float,
    iso_flag: int,
    iso_score: float,
    has_missing: bool,
    ref_stats: Dict[str, Any],
) -> Tuple[str, List[str], List[str]]:
    """Determine GENUINE / COUNTERFEIT / REQUIRES MANUAL REVIEW and factual evidence."""
    qr = _safe_int(row.get("qr_code_valid"))
    barcode = _safe_int(row.get("barcode_valid"))
    mfg = _safe_int(row.get("manufacturer_details_match"))
    rating = _safe_num(row.get("seller_rating"))
    pkg = _safe_num(row.get("packaging_quality_score"))
    price = _safe_num(row.get("listed_price"))

    review_reasons: List[str] = []

    # Condition 1: Borderline RF class probability (between 35% and 65%)
    if 0.35 <= cnt_prob <= 0.65:
        review_reasons.append(
            f"Borderline Random Forest probability (Counterfeit: {cnt_prob * 100:.1f}%, Genuine: {gen_prob * 100:.1f}%)"
        )

    # Condition 2: Model disagreement (RF predicts Genuine, Isolation Forest detects anomaly)
    if rf_pred == "Genuine" and iso_flag == -1:
        review_reasons.append(
            "Model disagreement: Random Forest predicted Genuine, but Isolation Forest flagged an anomalous feature pattern"
        )

    # Condition 3: Conflicting recorded verification indicators
    failed_checks = []
    if qr == 0:
        failed_checks.append("QR indicator = 0")
    if barcode == 0:
        failed_checks.append("Barcode indicator = 0")
    if mfg == 0:
        failed_checks.append("Manufacturer details match = 0")

    if rf_pred == "Genuine" and len(failed_checks) > 0:
        review_reasons.append(
            f"Conflicting signals: Random Forest predicted Genuine despite failed recorded indicator(s) ({', '.join(failed_checks)})"
        )
    elif (
        rf_pred == "Counterfeit"
        and qr == 1
        and barcode == 1
        and mfg == 1
        and rating is not None
        and rating >= 4.0
        and pkg is not None
        and pkg >= 7.0
    ):
        review_reasons.append(
            "Conflicting signals: Random Forest predicted Counterfeit even though all three recorded verification indicators passed with high seller/packaging scores"
        )

    # Condition 4: Missing input fields imputed during scoring
    if has_missing:
        review_reasons.append("One or more input fields were missing and imputed with training medians/modes")

    if review_reasons:
        risk_status = "REQUIRES MANUAL REVIEW"
    elif rf_pred == "Counterfeit":
        risk_status = "COUNTERFEIT"
    else:
        risk_status = "GENUINE"

    # Build factual, non-causal evidence summary from available attributes
    evidence: List[str] = []
    evidence.append(
        f"Random Forest predicted {rf_pred} ({max(gen_prob, cnt_prob) * 100:.1f}% class probability)"
    )

    if iso_flag == -1:
        evidence.append(
            f"Isolation Forest flagged an unusual attribute combination (anomaly score {iso_score:.3f})"
        )
    else:
        evidence.append(
            f"Isolation Forest found no unusual pattern (normal score {iso_score:.3f})"
        )

    # Recorded indicator observations (explicitly framed as CSV-recorded values)
    indicator_notes = []
    if qr is not None:
        indicator_notes.append(f"recorded QR indicator={qr} ({'valid' if qr == 1 else 'invalid'})")
    if barcode is not None:
        indicator_notes.append(f"recorded barcode indicator={barcode} ({'valid' if barcode == 1 else 'invalid'})")
    if mfg is not None:
        indicator_notes.append(f"manufacturer match={mfg} ({'match' if mfg == 1 else 'mismatch'})")
    if indicator_notes:
        evidence.append("Verification fields: " + ", ".join(indicator_notes))

    # Attribute comparisons against training medians
    pkg_med = ref_stats.get("packaging_quality_median")
    if pkg is not None and pkg_med is not None:
        rel = "below" if pkg < pkg_med else "at or above"
        evidence.append(f"Packaging quality score ({pkg:.2f}) is {rel} training median ({pkg_med:.2f})")

    rat_med = ref_stats.get("seller_rating_median")
    if rating is not None and rat_med is not None:
        rel = "below" if rating < rat_med else "at or above"
        evidence.append(f"Seller rating ({rating:.2f}) is {rel} training median ({rat_med:.2f})")

    if price is not None:
        price_med = ref_stats.get("listed_price_median")
        if price_med is not None:
            evidence.append(f"Listed price (${price:.2f}) compared to training median (${price_med:.2f})")

    seen_brands = ref_stats.get("brands", [])
    brand_val = _safe_str(row.get("brand"), None)
    if brand_val and seen_brands and brand_val not in seen_brands:
        evidence.append(f"Brand '{brand_val}' was unseen during training (handled via OHE ignore encoding)")

    return risk_status, review_reasons, evidence


def _format_feature_name(raw: str) -> str:
    if raw.startswith("numerical__"):
        return raw.replace("numerical__", "").replace("_", " ").title()
    if raw.startswith("categorical__product_category_"):
        return "Category: " + raw.replace("categorical__product_category_", "")
    if raw.startswith("categorical__brand_"):
        return "Brand: " + raw.replace("categorical__brand_", "")
    return raw


def _safe_num(val: Any) -> Optional[float]:
    if val is None or pd.isna(val):
        return None
    try:
        return round(float(val), 4)
    except (TypeError, ValueError):
        return None


def _safe_int(val: Any) -> Optional[int]:
    if val is None or pd.isna(val):
        return None
    try:
        return int(round(float(val)))
    except (TypeError, ValueError):
        return None


def _safe_str(val: Any, default: Optional[str]) -> Optional[str]:
    if val is None or pd.isna(val):
        return default
    s = str(val).strip()
    return s if s else default


def _to_float_or_nan(val: Any) -> float:
    if val is None or val == "":
        return float("nan")
    try:
        return float(val)
    except (TypeError, ValueError):
        return float("nan")

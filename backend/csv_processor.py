"""CSV validation, cleaning, and exploratory dataset analysis."""

from __future__ import annotations

import io
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy.stats import chi2_contingency, mannwhitneyu

REQUIRED_FEATURE_COLUMNS: List[str] = [
    "product_id",
    "product_category",
    "brand",
    "listed_price",
    "seller_rating",
    "packaging_quality_score",
    "qr_code_valid",
    "barcode_valid",
    "manufacturer_details_match",
]

CATEGORICAL_COLUMNS: List[str] = ["product_category", "brand"]

NUMERICAL_COLUMNS: List[str] = [
    "listed_price",
    "seller_rating",
    "packaging_quality_score",
    "qr_code_valid",
    "barcode_valid",
    "manufacturer_details_match",
]

BINARY_COLUMNS: List[str] = [
    "qr_code_valid",
    "barcode_valid",
    "manufacturer_details_match",
]

TARGET_COLUMN = "authenticity_label"
VALID_LABELS = {"Genuine", "Counterfeit"}


class CSVValidationError(ValueError):
    """Raised when an uploaded CSV fails schema or type validation."""


def _clean_json_value(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating, float)):
        if np.isnan(val) or np.isinf(val):
            return None
        return round(float(val), 4)
    if isinstance(val, (np.bool_, bool)):
        return bool(val)
    if pd.isna(val):
        return None
    return val


def validate_and_parse_csv(file_bytes: bytes, filename: str = "uploaded.csv") -> Dict[str, Any]:
    if not file_bytes or len(file_bytes.strip()) == 0:
        raise CSVValidationError("The uploaded CSV file is empty.")

    try:
        text = file_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = file_bytes.decode("latin-1")
        except UnicodeDecodeError as exc:
            raise CSVValidationError("Unable to decode file as UTF-8 or Latin-1 CSV text.") from exc

    try:
        raw_df = pd.read_csv(io.StringIO(text))
    except Exception as exc:
        raise CSVValidationError(f"Malformed CSV syntax: {exc}") from exc

    if raw_df.empty or len(raw_df.columns) == 0:
        raise CSVValidationError("The CSV file contains no data rows or columns.")

    # Normalize accidental whitespace around headers while preserving exact column matching
    raw_df.columns = [str(c).strip() for c in raw_df.columns]
    detected_columns = list(raw_df.columns)

    missing_required = [col for col in REQUIRED_FEATURE_COLUMNS if col not in raw_df.columns]
    if missing_required:
        raise CSVValidationError(
            "Incompatible CSV schema. Missing required column(s): "
            + ", ".join(missing_required)
            + f". Detected columns: {', '.join(detected_columns)}."
        )

    has_target = TARGET_COLUMN in raw_df.columns
    mode = "training" if has_target else "prediction"

    df = raw_df.copy()

    # Validate numerical columns: ensure they aren't purely non-numeric text
    type_issues: List[str] = []
    for col in NUMERICAL_COLUMNS:
        original_non_null = df[col].notna().sum()
        coerced = pd.to_numeric(df[col], errors="coerce")
        coerced_non_null = coerced.notna().sum()
        unparseable = int(original_non_null - coerced_non_null)
        if original_non_null > 0 and coerced_non_null == 0:
            type_issues.append(f"Column '{col}' contains no valid numerical values.")
        elif unparseable > 0:
            type_issues.append(
                f"Column '{col}' has {unparseable} non-numeric value(s) treated as missing."
            )
        df[col] = coerced

    if any("contains no valid numerical values" in issue for issue in type_issues):
        raise CSVValidationError(" ".join(type_issues))

    # Validate binary columns (0 or 1 when non-null)
    for col in BINARY_COLUMNS:
        valid_vals = df[col].dropna()
        invalid_mask = ~valid_vals.isin([0, 1, 0.0, 1.0])
        if invalid_mask.any():
            bad_count = int(invalid_mask.sum())
            raise CSVValidationError(
                f"Column '{col}' must contain binary indicators (0 or 1). Found {bad_count} invalid value(s)."
            )

    # Validate authenticity_label values when in training mode
    if has_target:
        # Normalize case/whitespace for genuine/counterfeit strings
        non_null_mask = df[TARGET_COLUMN].notna()
        df.loc[non_null_mask, TARGET_COLUMN] = (
            df.loc[non_null_mask, TARGET_COLUMN].astype(str).str.strip().str.title()
        )
        present_labels = set(df.loc[non_null_mask, TARGET_COLUMN].unique())
        unexpected = present_labels - VALID_LABELS
        if unexpected:
            raise CSVValidationError(
                f"Invalid authenticity_label value(s): {', '.join(sorted(unexpected))}. "
                "Expected 'Genuine' or 'Counterfeit'."
            )
        if not VALID_LABELS.issubset(present_labels):
            raise CSVValidationError(
                "Training/Analysis mode requires both 'Genuine' and 'Counterfeit' examples in authenticity_label."
            )

    # Data quality inspection BEFORE cleaning
    missing_by_col = {col: int(df[col].isna().sum()) for col in df.columns}
    total_missing = int(sum(missing_by_col.values()))
    duplicate_rows = int(df.duplicated().sum())
    duplicate_product_ids = int(df["product_id"].duplicated().sum())

    dtypes_info = [
        {
            "column": col,
            "dtype": str(df[col].dtype),
            "role": (
                "Target"
                if col == TARGET_COLUMN
                else "Identifier"
                if col == "product_id"
                else "Categorical"
                if col in CATEGORICAL_COLUMNS
                else "Binary Indicator (0/1)"
                if col in BINARY_COLUMNS
                else "Numerical"
                if col in NUMERICAL_COLUMNS
                else "Additional"
            ),
            "missing": missing_by_col[col],
            "unique": int(df[col].nunique(dropna=True)),
        }
        for col in df.columns
    ]

    # Preview first 10 rows
    preview_df = raw_df.head(10)
    preview_rows = [
        {col: _clean_json_value(row[col]) for col in preview_df.columns}
        for _, row in preview_df.iterrows()
    ]

    # Clean copy for EDA / training (keeps original df intact for prediction export)
    cleaned_df = df.drop_duplicates().drop_duplicates(subset=["product_id"]).copy()
    if has_target:
        cleaned_df = cleaned_df[cleaned_df[TARGET_COLUMN].notna()].copy()

    summary = {
        "filename": filename,
        "file_size_bytes": len(file_bytes),
        "mode": mode,
        "has_authenticity_label": has_target,
        "rows": int(raw_df.shape[0]),
        "columns": int(raw_df.shape[1]),
        "cleaned_rows": int(cleaned_df.shape[0]),
        "column_names": detected_columns,
        "total_missing_values": total_missing,
        "missing_by_column": missing_by_col,
        "duplicate_rows": duplicate_rows,
        "duplicate_product_ids": duplicate_product_ids,
        "unique_brands": int(cleaned_df["brand"].dropna().nunique()),
        "unique_categories": int(cleaned_df["product_category"].dropna().nunique()),
        "type_warnings": type_issues,
        "dtypes": dtypes_info,
        "preview_rows": preview_rows,
    }

    if has_target:
        counts = cleaned_df[TARGET_COLUMN].value_counts()
        genuine_count = int(counts.get("Genuine", 0))
        counterfeit_count = int(counts.get("Counterfeit", 0))
        total_labeled = genuine_count + counterfeit_count
        summary["genuine_count"] = genuine_count
        summary["counterfeit_count"] = counterfeit_count
        summary["genuine_pct"] = round((genuine_count / total_labeled) * 100, 2) if total_labeled else 0.0
        summary["counterfeit_pct"] = (
            round((counterfeit_count / total_labeled) * 100, 2) if total_labeled else 0.0
        )

    return {
        "raw_df": df,
        "cleaned_df": cleaned_df,
        "summary": summary,
    }


def compute_dataset_analysis(cleaned_df: pd.DataFrame, summary: Dict[str, Any]) -> Dict[str, Any]:
    """Compute exploratory statistics, chart distributions, correlations, and statistical tests."""
    df = cleaned_df.copy()
    has_target = TARGET_COLUMN in df.columns

    # Fill missing values only for descriptive EDA visualizations (ML pipeline uses its own SimpleImputer inside Pipeline)
    eda_df = df.copy()
    for col in NUMERICAL_COLUMNS:
        if eda_df[col].isna().any():
            median_val = eda_df[col].median()
            eda_df[col] = eda_df[col].fillna(0.0 if pd.isna(median_val) else median_val)
    for col in CATEGORICAL_COLUMNS:
        if eda_df[col].isna().any():
            mode_series = eda_df[col].mode()
            fill_val = mode_series.iloc[0] if not mode_series.empty else "Unknown"
            eda_df[col] = eda_df[col].fillna(fill_val)

    # 1. Authenticity distribution
    if has_target:
        auth_counts = eda_df[TARGET_COLUMN].value_counts()
        authenticity_distribution = {
            "labels": ["Genuine", "Counterfeit"],
            "counts": [int(auth_counts.get("Genuine", 0)), int(auth_counts.get("Counterfeit", 0))],
        }
    else:
        authenticity_distribution = None

    # 2. Product Category distribution
    cat_counts = eda_df["product_category"].value_counts()
    categories = cat_counts.index.tolist()
    if has_target:
        cat_ct = pd.crosstab(eda_df["product_category"], eda_df[TARGET_COLUMN])
        category_distribution = {
            "labels": categories,
            "genuine": [int(cat_ct.loc[c, "Genuine"]) if c in cat_ct.index and "Genuine" in cat_ct.columns else 0 for c in categories],
            "counterfeit": [int(cat_ct.loc[c, "Counterfeit"]) if c in cat_ct.index and "Counterfeit" in cat_ct.columns else 0 for c in categories],
            "totals": [int(cat_counts[c]) for c in categories],
        }
    else:
        category_distribution = {
            "labels": categories,
            "totals": [int(cat_counts[c]) for c in categories],
        }

    # 3. Brand distribution (top 15 by volume)
    brand_counts = eda_df["brand"].value_counts().head(15)
    brands = brand_counts.index.tolist()
    if has_target:
        brand_ct = pd.crosstab(eda_df["brand"], eda_df[TARGET_COLUMN])
        brand_distribution = {
            "labels": brands,
            "genuine": [int(brand_ct.loc[b, "Genuine"]) if b in brand_ct.index and "Genuine" in brand_ct.columns else 0 for b in brands],
            "counterfeit": [int(brand_ct.loc[b, "Counterfeit"]) if b in brand_ct.index and "Counterfeit" in brand_ct.columns else 0 for b in brands],
            "totals": [int(brand_counts[b]) for b in brands],
        }
    else:
        brand_distribution = {
            "labels": brands,
            "totals": [int(brand_counts[b]) for b in brands],
        }

    # 4. Numerical attribute distributions (histograms + quantile box summaries)
    continuous_cols = ["listed_price", "seller_rating", "packaging_quality_score"]
    numerical_distributions: Dict[str, Any] = {}
    for col in continuous_cols:
        series = eda_df[col].dropna()
        if series.empty:
            continue
        min_val, max_val = float(series.min()), float(series.max())
        if min_val == max_val:
            edges = np.linspace(min_val - 0.5, max_val + 0.5, 11)
        else:
            edges = np.linspace(min_val, max_val, 11)
        bin_labels = [f"{edges[i]:.1f}–{edges[i + 1]:.1f}" for i in range(len(edges) - 1)]

        if has_target:
            gen_vals = eda_df.loc[eda_df[TARGET_COLUMN] == "Genuine", col].dropna()
            cnt_vals = eda_df.loc[eda_df[TARGET_COLUMN] == "Counterfeit", col].dropna()
            gen_hist, _ = np.histogram(gen_vals, bins=edges)
            cnt_hist, _ = np.histogram(cnt_vals, bins=edges)
            hist_data = {
                "labels": bin_labels,
                "genuine": [int(x) for x in gen_hist],
                "counterfeit": [int(x) for x in cnt_hist],
                "quantiles": {
                    "Genuine": _series_quantiles(gen_vals),
                    "Counterfeit": _series_quantiles(cnt_vals),
                },
            }
        else:
            all_hist, _ = np.histogram(series, bins=edges)
            hist_data = {
                "labels": bin_labels,
                "overall": [int(x) for x in all_hist],
                "quantiles": {"All": _series_quantiles(series)},
            }
        numerical_distributions[col] = hist_data

    # 5. Verification indicator breakdown (0 vs 1)
    binary_breakdown: Dict[str, Any] = {}
    for col in BINARY_COLUMNS:
        if has_target:
            ct = pd.crosstab(eda_df[col].astype(int), eda_df[TARGET_COLUMN])
            binary_breakdown[col] = {
                "labels": ["Invalid / Mismatch (0)", "Valid / Match (1)"],
                "genuine": [
                    int(ct.loc[0, "Genuine"]) if 0 in ct.index and "Genuine" in ct.columns else 0,
                    int(ct.loc[1, "Genuine"]) if 1 in ct.index and "Genuine" in ct.columns else 0,
                ],
                "counterfeit": [
                    int(ct.loc[0, "Counterfeit"]) if 0 in ct.index and "Counterfeit" in ct.columns else 0,
                    int(ct.loc[1, "Counterfeit"]) if 1 in ct.index and "Counterfeit" in ct.columns else 0,
                ],
            }
        else:
            vc = eda_df[col].astype(int).value_counts()
            binary_breakdown[col] = {
                "labels": ["Invalid / Mismatch (0)", "Valid / Match (1)"],
                "overall": [int(vc.get(0, 0)), int(vc.get(1, 0))],
            }

    # 6. Correlation heatmap (all numerical columns)
    corr_df = eda_df[NUMERICAL_COLUMNS].corr().fillna(0.0)
    correlation_matrix = {
        "columns": NUMERICAL_COLUMNS,
        "matrix": [[round(float(corr_df.loc[r, c]), 3) for c in NUMERICAL_COLUMNS] for r in NUMERICAL_COLUMNS],
    }

    # 7. Descriptive stats table
    desc = eda_df[NUMERICAL_COLUMNS].describe().T
    descriptive_stats = []
    for col in NUMERICAL_COLUMNS:
        row = desc.loc[col]
        descriptive_stats.append(
            {
                "column": col,
                "count": int(row["count"]),
                "mean": round(float(row["mean"]), 3),
                "std": round(float(row["std"]), 3) if not pd.isna(row["std"]) else 0.0,
                "min": round(float(row["min"]), 3),
                "q25": round(float(row["25%"]), 3),
                "median": round(float(row["50%"]), 3),
                "q75": round(float(row["75%"]), 3),
                "max": round(float(row["max"]), 3),
            }
        )

    # 8. Statistical Hypothesis Tests (Colab Notebook Cells 15 & 16)
    statistical_tests: Dict[str, Any] = {"mann_whitney": [], "chi_square": []}
    if has_target:
        for col in continuous_cols:
            gen_vals = eda_df.loc[eda_df[TARGET_COLUMN] == "Genuine", col].dropna()
            cnt_vals = eda_df.loc[eda_df[TARGET_COLUMN] == "Counterfeit", col].dropna()
            if len(gen_vals) > 0 and len(cnt_vals) > 0:
                stat, p_val = mannwhitneyu(gen_vals, cnt_vals, alternative="two-sided")
                statistical_tests["mann_whitney"].append(
                    {
                        "feature": col,
                        "test": "Mann-Whitney U",
                        "statistic": round(float(stat), 2),
                        "p_value": float(p_val),
                        "significant": bool(p_val < 0.05),
                        "genuine_median": round(float(gen_vals.median()), 3),
                        "counterfeit_median": round(float(cnt_vals.median()), 3),
                    }
                )

        for col in BINARY_COLUMNS:
            table = pd.crosstab(eda_df[TARGET_COLUMN], eda_df[col].astype(int))
            if table.shape[0] >= 2 and table.shape[1] >= 2:
                chi2, p_val, dof, _ = chi2_contingency(table)
                statistical_tests["chi_square"].append(
                    {
                        "feature": col,
                        "test": "Chi-Square Independence",
                        "chi2": round(float(chi2), 3),
                        "dof": int(dof),
                        "p_value": float(p_val),
                        "significant": bool(p_val < 0.05),
                    }
                )

    return {
        "summary": summary,
        "authenticity_distribution": authenticity_distribution,
        "category_distribution": category_distribution,
        "brand_distribution": brand_distribution,
        "numerical_distributions": numerical_distributions,
        "binary_breakdown": binary_breakdown,
        "correlation_matrix": correlation_matrix,
        "descriptive_stats": descriptive_stats,
        "statistical_tests": statistical_tests,
    }


def _series_quantiles(series: pd.Series) -> Dict[str, float]:
    if series.empty:
        return {"min": 0.0, "q1": 0.0, "median": 0.0, "q3": 0.0, "max": 0.0, "mean": 0.0}
    return {
        "min": round(float(series.min()), 3),
        "q1": round(float(series.quantile(0.25)), 3),
        "median": round(float(series.median()), 3),
        "q3": round(float(series.quantile(0.75)), 3),
        "max": round(float(series.max()), 3),
        "mean": round(float(series.mean()), 3),
    }

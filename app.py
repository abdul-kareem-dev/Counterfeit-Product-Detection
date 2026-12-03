"""Flask backend API for Counterfeit Product Detection Using Machine Learning."""

from __future__ import annotations

import argparse
import io
import os
from typing import Any, Dict, List, Optional

import pandas as pd
from flask import Flask, Response, jsonify, request, send_from_directory

from backend.csv_processor import (
    CSVValidationError,
    compute_dataset_analysis,
    validate_and_parse_csv,
)
from backend.database import (
    clear_history,
    delete_history_record,
    init_db,
    insert_verification_records,
    query_verification_history,
)
from backend.ml_pipeline import (
    load_saved_models,
    models_exist,
    predict_dataframe,
    predict_single_product,
    train_and_evaluate,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DIST_DIR = os.path.join(BASE_DIR, "dist")
SAMPLE_DIR = os.path.join(BASE_DIR, "sample_data")

app = Flask(__name__, static_folder=DIST_DIR if os.path.exists(DIST_DIR) else None)
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024  # 50 MB max CSV upload

# Active workspace session state (in-memory for current dataset & batch export)
ACTIVE_SESSION: Dict[str, Any] = {
    "raw_df": None,
    "cleaned_df": None,
    "summary": None,
    "analysis": None,
    "evaluation": None,
    "latest_predictions": [],
    "latest_predictions_source": None,
    "latest_export_csv": None,
    "latest_export_filename": "prediction_results.csv",
}


def _bootstrap_state() -> None:
    init_db()
    bundle = load_saved_models()
    if bundle and bundle.get("metadata"):
        ACTIVE_SESSION["evaluation"] = bundle["metadata"]


_bootstrap_state()


@app.get("/api/health")
def health() -> Response:
    summary = ACTIVE_SESSION.get("summary")
    evaluation = ACTIVE_SESSION.get("evaluation")
    return jsonify(
        {
            "status": "ok",
            "models_trained": models_exist(),
            "dataset_loaded": summary is not None,
            "dataset_summary": summary,
            "trained_dataset": evaluation.get("dataset_name") if evaluation else None,
            "trained_at": evaluation.get("trained_at") if evaluation else None,
            "has_batch_results": len(ACTIVE_SESSION.get("latest_predictions", [])) > 0,
            "batch_results_count": len(ACTIVE_SESSION.get("latest_predictions", [])),
        }
    )


@app.post("/api/validate")
def validate_csv_endpoint() -> tuple[Response, int] | Response:
    try:
        file_bytes, filename = _extract_uploaded_csv()
        parsed = validate_and_parse_csv(file_bytes, filename=filename)
        return jsonify({"valid": True, "summary": parsed["summary"]})
    except CSVValidationError as exc:
        return jsonify({"valid": False, "error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"valid": False, "error": f"Unexpected validation error: {exc}"}), 500


@app.post("/api/upload")
def upload_csv() -> tuple[Response, int] | Response:
    try:
        file_bytes, filename = _extract_uploaded_csv()
        parsed = validate_and_parse_csv(file_bytes, filename=filename)

        raw_df = parsed["raw_df"]
        cleaned_df = parsed["cleaned_df"]
        summary = parsed["summary"]
        analysis = compute_dataset_analysis(cleaned_df, summary)

        ACTIVE_SESSION["raw_df"] = raw_df
        ACTIVE_SESSION["cleaned_df"] = cleaned_df
        ACTIVE_SESSION["summary"] = summary
        ACTIVE_SESSION["analysis"] = analysis

        return jsonify(
            {
                "status": "uploaded",
                "summary": summary,
                "analysis": analysis,
                "models_trained": models_exist(),
            }
        )
    except CSVValidationError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Failed to process CSV: {exc}"}), 500


@app.get("/api/analysis")
def get_analysis() -> tuple[Response, int] | Response:
    analysis = ACTIVE_SESSION.get("analysis")
    if analysis is None:
        return jsonify({"dataset_loaded": False, "analysis": None}), 200
    return jsonify({"dataset_loaded": True, "analysis": analysis})


@app.post("/api/train")
def train_models_endpoint() -> tuple[Response, int] | Response:
    cleaned_df = ACTIVE_SESSION.get("cleaned_df")
    summary = ACTIVE_SESSION.get("summary")

    if cleaned_df is None or summary is None:
        return jsonify({"error": "No dataset is currently loaded. Upload a labeled CSV first."}), 400

    if not summary.get("has_authenticity_label"):
        return (
            jsonify(
                {
                    "error": (
                        "The active CSV is in Prediction Mode (no 'authenticity_label' column). "
                        "Training requires a labeled dataset containing 'authenticity_label'. "
                        "Use Batch Prediction to score this CSV with the trained model."
                    )
                }
            ),
            400,
        )

    try:
        evaluation = train_and_evaluate(cleaned_df, dataset_name=summary.get("filename", "dataset.csv"))
        ACTIVE_SESSION["evaluation"] = evaluation

        # Also produce screening results on the dataset for dashboard inspection & downloadable report
        # while keeping held-out test metrics strictly separate from full-dataset screening counts
        bundle = load_saved_models()
        results, export_df = predict_dataframe(cleaned_df, bundle=bundle)
        ACTIVE_SESSION["latest_predictions"] = results
        ACTIVE_SESSION["latest_predictions_source"] = f"Trained Dataset Screening ({summary.get('filename')})"
        ACTIVE_SESSION["latest_export_csv"] = export_df.to_csv(index=False).encode("utf-8")
        ACTIVE_SESSION["latest_export_filename"] = _build_export_filename(summary.get("filename", "dataset.csv"))

        return jsonify(
            {
                "status": "trained",
                "evaluation": evaluation,
                "screening_summary": _summarize_predictions(results),
            }
        )
    except Exception as exc:
        return jsonify({"error": f"Model training failed: {exc}"}), 500


@app.get("/api/evaluation")
def get_evaluation() -> Response:
    evaluation = ACTIVE_SESSION.get("evaluation")
    if evaluation is None:
        bundle = load_saved_models()
        if bundle and bundle.get("metadata"):
            evaluation = bundle["metadata"]
            ACTIVE_SESSION["evaluation"] = evaluation
    return jsonify(
        {
            "models_trained": evaluation is not None,
            "evaluation": evaluation,
        }
    )


@app.post("/api/predict/single")
def predict_single_endpoint() -> tuple[Response, int] | Response:
    if not models_exist():
        return (
            jsonify(
                {
                    "error": (
                        "Models are not trained yet. Upload a labeled training CSV and run "
                        "training before running predictions."
                    )
                }
            ),
            400,
        )

    payload = request.get_json(silent=True) or {}
    if not payload.get("product_category") or not payload.get("brand"):
        return jsonify({"error": "Product category and brand are required."}), 400

    try:
        result = predict_single_product(payload)
        insert_verification_records([result], source_type="manual")
        return jsonify({"result": result})
    except Exception as exc:
        return jsonify({"error": f"Prediction error: {exc}"}), 500


@app.post("/api/predict/batch")
def predict_batch_endpoint() -> tuple[Response, int] | Response:
    if not models_exist():
        return (
            jsonify(
                {
                    "error": (
                        "Models are not trained yet. Upload a labeled training CSV and train "
                        "the models before running batch predictions."
                    )
                }
            ),
            400,
        )

    try:
        # Either a newly uploaded CSV in this request, or the active loaded CSV
        if "file" in request.files or (request.is_json and (request.get_json(silent=True) or {}).get("sample")):
            file_bytes, filename = _extract_uploaded_csv()
            parsed = validate_and_parse_csv(file_bytes, filename=filename)
            target_df = parsed["raw_df"]
            summary = parsed["summary"]
            analysis = compute_dataset_analysis(parsed["cleaned_df"], summary)
            ACTIVE_SESSION["raw_df"] = parsed["raw_df"]
            ACTIVE_SESSION["cleaned_df"] = parsed["cleaned_df"]
            ACTIVE_SESSION["summary"] = summary
            ACTIVE_SESSION["analysis"] = analysis
        else:
            target_df = ACTIVE_SESSION.get("raw_df")
            summary = ACTIVE_SESSION.get("summary")
            if target_df is None or summary is None:
                return jsonify({"error": "No CSV provided or currently loaded for batch prediction."}), 400
            filename = summary.get("filename", "batch.csv")

        bundle = load_saved_models()
        results, export_df = predict_dataframe(target_df, bundle=bundle)

        ACTIVE_SESSION["latest_predictions"] = results
        ACTIVE_SESSION["latest_predictions_source"] = f"Batch CSV Prediction ({filename})"
        ACTIVE_SESSION["latest_export_csv"] = export_df.to_csv(index=False).encode("utf-8")
        ACTIVE_SESSION["latest_export_filename"] = _build_export_filename(filename)

        # Persist batch records (cap SQLite bulk insert cleanly if very large, or insert all up to 10k; sqlite executemany handles 10k in <100ms)
        saved_count = insert_verification_records(
            results,
            source_type="batch_csv",
            batch_filename=filename,
        )

        return jsonify(
            {
                "status": "predicted",
                "filename": filename,
                "total_records": len(results),
                "saved_to_history": saved_count,
                "summary": _summarize_predictions(results),
                "results": results[:500],  # Return first 500 rows for responsive UI table; full CSV available via download
                "truncated_preview": len(results) > 500,
            }
        )
    except CSVValidationError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Batch prediction failed: {exc}"}), 500


@app.get("/api/predictions/latest")
def get_latest_predictions() -> Response:
    results = ACTIVE_SESSION.get("latest_predictions", [])
    category = request.args.get("category", "").strip()
    brand = request.args.get("brand", "").strip()
    prediction = request.args.get("prediction", "").strip()
    risk_status = request.args.get("risk_status", "").strip()
    search = request.args.get("q", "").strip().lower()
    limit = min(int(request.args.get("limit", 200)), 1000)
    offset = max(int(request.args.get("offset", 0)), 0)

    filtered = _filter_predictions(results, category, brand, prediction, risk_status, search)
    categories = sorted({str(r["product_category"]) for r in results if r.get("product_category")})
    brands = sorted({str(r["brand"]) for r in results if r.get("brand")})

    return jsonify(
        {
            "has_results": len(results) > 0,
            "source_label": ACTIVE_SESSION.get("latest_predictions_source"),
            "total_unfiltered": len(results),
            "total_filtered": len(filtered),
            "summary": _summarize_predictions(filtered),
            "filters": {"categories": categories, "brands": brands},
            "results": filtered[offset : offset + limit],
        }
    )


@app.get("/api/dashboard")
def get_dashboard() -> Response:
    category = request.args.get("category", "").strip()
    brand = request.args.get("brand", "").strip()
    prediction = request.args.get("prediction", "").strip()
    risk_status = request.args.get("risk_status", "").strip()
    source_mode = request.args.get("source", "auto").strip()

    latest_results = ACTIVE_SESSION.get("latest_predictions", [])
    evaluation = ACTIVE_SESSION.get("evaluation")

    if source_mode == "history" or (source_mode == "auto" and not latest_results):
        history_data = query_verification_history(
            category=category,
            brand=brand,
            prediction=prediction,
            risk_status=risk_status,
            limit=10000,
            offset=0,
        )
        records = history_data["records"]
        unfiltered_history = query_verification_history(limit=1, offset=0)
        all_categories = unfiltered_history["filters"]["categories"]
        all_brands = unfiltered_history["filters"]["brands"]
        source_label = "SQLite Verification History"
    else:
        records = _filter_predictions(latest_results, category, brand, prediction, risk_status, "")
        all_categories = sorted({str(r["product_category"]) for r in latest_results if r.get("product_category")})
        all_brands = sorted({str(r["brand"]) for r in latest_results if r.get("brand")})
        source_label = ACTIVE_SESSION.get("latest_predictions_source") or "Active Batch Screening"

    stats = _compute_dashboard_aggregates(records)

    return jsonify(
        {
            "source_label": source_label,
            "has_data": len(records) > 0 or len(latest_results) > 0,
            "stats": stats,
            "filters": {
                "categories": all_categories,
                "brands": all_brands,
            },
            "evaluation": evaluation,
        }
    )


@app.get("/api/history")
def get_history() -> Response:
    search = request.args.get("q", "")
    category = request.args.get("category", "")
    brand = request.args.get("brand", "")
    prediction = request.args.get("prediction", "")
    risk_status = request.args.get("risk_status", "")
    limit = min(int(request.args.get("limit", 100)), 500)
    offset = max(int(request.args.get("offset", 0)), 0)

    data = query_verification_history(
        search=search,
        category=category,
        brand=brand,
        prediction=prediction,
        risk_status=risk_status,
        limit=limit,
        offset=offset,
    )
    return jsonify(data)


@app.delete("/api/history/<int:record_id>")
def delete_history_item(record_id: int) -> tuple[Response, int] | Response:
    deleted = delete_history_record(record_id)
    if not deleted:
        return jsonify({"error": "Record not found."}), 404
    return jsonify({"deleted": True, "id": record_id})


@app.post("/api/history/clear")
def clear_history_endpoint() -> Response:
    removed = clear_history()
    return jsonify({"cleared": True, "removed": removed})


@app.get("/api/download/results")
def download_results() -> tuple[Response, int] | Response:
    csv_bytes = ACTIVE_SESSION.get("latest_export_csv")
    if csv_bytes is None:
        return jsonify({"error": "No prediction results are available for download yet."}), 404
    filename = ACTIVE_SESSION.get("latest_export_filename", "prediction_results.csv")
    return Response(
        csv_bytes,
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/download/sample/<kind>")
def download_sample(kind: str) -> tuple[Response, int] | Response:
    sample_map = {
        "training": "counterfeit_product_detection_10000_rows_10_columns.csv",
        "prediction": "counterfeit_prediction_sample.csv",
    }
    target_name = sample_map.get(kind)
    if not target_name:
        return jsonify({"error": "Unknown sample type. Use 'training' or 'prediction'."}), 404
    target_path = os.path.join(SAMPLE_DIR, target_name)
    if not os.path.exists(target_path):
        return jsonify({"error": "Sample dataset file not found."}), 404
    return send_from_directory(SAMPLE_DIR, target_name, as_attachment=True)


# Static frontend serving when running Flask standalone
@app.get("/")
def serve_root() -> Response:
    if os.path.exists(os.path.join(DIST_DIR, "index.html")):
        return send_from_directory(DIST_DIR, "index.html")
    return jsonify({"message": "Flask ML API is running. Build frontend with 'npm run build' or run 'npm run dev'."})


@app.get("/<path:path>")
def serve_static(path: str) -> Response:
    if path.startswith("api/"):
        return jsonify({"error": "Not found"}), 404
    full_path = os.path.join(DIST_DIR, path)
    if os.path.exists(full_path) and os.path.isfile(full_path):
        return send_from_directory(DIST_DIR, path)
    if os.path.exists(os.path.join(DIST_DIR, "index.html")):
        return send_from_directory(DIST_DIR, "index.html")
    return jsonify({"error": "Not found"}), 404


def _extract_uploaded_csv() -> tuple[bytes, str]:
    if "file" in request.files:
        uploaded = request.files["file"]
        filename = uploaded.filename or "uploaded.csv"
        return uploaded.read(), filename

    body = request.get_json(silent=True) or {}
    sample_kind = body.get("sample")
    if sample_kind in ("training", "prediction"):
        sample_map = {
            "training": "counterfeit_product_detection_10000_rows_10_columns.csv",
            "prediction": "counterfeit_prediction_sample.csv",
        }
        filename = sample_map[sample_kind]
        sample_path = os.path.join(SAMPLE_DIR, filename)
        if not os.path.exists(sample_path):
            raise CSVValidationError(f"Sample CSV '{filename}' is missing on disk.")
        with open(sample_path, "rb") as f:
            return f.read(), filename

    raise CSVValidationError("No CSV file was attached in the request.")


def _build_export_filename(original_name: str) -> str:
    stem = os.path.splitext(os.path.basename(original_name))[0]
    return f"{stem}_predictions.csv"


def _filter_predictions(
    records: List[Dict[str, Any]],
    category: str,
    brand: str,
    prediction: str,
    risk_status: str,
    search: str,
) -> List[Dict[str, Any]]:
    out = []
    for r in records:
        if category and str(r.get("product_category", "")) != category:
            continue
        if brand and str(r.get("brand", "")) != brand:
            continue
        if prediction and str(r.get("rf_prediction", "")) != prediction:
            continue
        if risk_status and str(r.get("risk_status", "")) != risk_status:
            continue
        if search:
            hay = f"{r.get('product_id', '')} {r.get('brand', '')} {r.get('product_category', '')}".lower()
            if search not in hay:
                continue
        out.append(r)
    return out


def _summarize_predictions(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(records)
    genuine_risk = sum(1 for r in records if r.get("risk_status") == "GENUINE")
    counterfeit_risk = sum(1 for r in records if r.get("risk_status") == "COUNTERFEIT")
    manual_review = sum(1 for r in records if r.get("risk_status") == "REQUIRES MANUAL REVIEW")
    rf_genuine = sum(1 for r in records if r.get("rf_prediction") == "Genuine")
    rf_counterfeit = sum(1 for r in records if r.get("rf_prediction") == "Counterfeit")
    anomalies = sum(1 for r in records if int(r.get("iso_anomaly_flag", 1)) == -1)

    return {
        "total": total,
        "genuine_detected": genuine_risk,
        "counterfeit_detected": counterfeit_risk,
        "manual_review": manual_review,
        "rf_genuine": rf_genuine,
        "rf_counterfeit": rf_counterfeit,
        "genuine_pct": round((rf_genuine / total) * 100, 2) if total else 0.0,
        "counterfeit_pct": round((rf_counterfeit / total) * 100, 2) if total else 0.0,
        "anomalies": anomalies,
        "anomaly_pct": round((anomalies / total) * 100, 2) if total else 0.0,
    }


def _compute_dashboard_aggregates(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    summary = _summarize_predictions(records)

    # Category-wise breakdown
    cat_map: Dict[str, Dict[str, int]] = {}
    brand_map: Dict[str, Dict[str, int]] = {}

    for r in records:
        cat = str(r.get("product_category") or "Unknown")
        brd = str(r.get("brand") or "Unknown")
        rf_pred = r.get("rf_prediction")
        risk = r.get("risk_status")
        is_anom = int(r.get("iso_anomaly_flag", 1)) == -1

        if cat not in cat_map:
            cat_map[cat] = {"genuine": 0, "counterfeit": 0, "manual_review": 0, "total": 0}
        cat_map[cat]["total"] += 1
        if rf_pred == "Genuine":
            cat_map[cat]["genuine"] += 1
        elif rf_pred == "Counterfeit":
            cat_map[cat]["counterfeit"] += 1
        if risk == "REQUIRES MANUAL REVIEW":
            cat_map[cat]["manual_review"] += 1

        if brd not in brand_map:
            brand_map[brd] = {"genuine": 0, "counterfeit": 0, "manual_review": 0, "anomalies": 0, "total": 0}
        brand_map[brd]["total"] += 1
        if rf_pred == "Genuine":
            brand_map[brd]["genuine"] += 1
        elif rf_pred == "Counterfeit":
            brand_map[brd]["counterfeit"] += 1
        if risk == "REQUIRES MANUAL REVIEW":
            brand_map[brd]["manual_review"] += 1
        if is_anom:
            brand_map[brd]["anomalies"] += 1

    sorted_cats = sorted(cat_map.items(), key=lambda kv: kv[1]["counterfeit"], reverse=True)
    sorted_brands = sorted(
        brand_map.items(),
        key=lambda kv: (kv[1]["counterfeit"] + kv[1]["manual_review"]),
        reverse=True,
    )[:12]

    return {
        **summary,
        "category_breakdown": {
            "labels": [k for k, _ in sorted_cats],
            "genuine": [v["genuine"] for _, v in sorted_cats],
            "counterfeit": [v["counterfeit"] for _, v in sorted_cats],
            "manual_review": [v["manual_review"] for _, v in sorted_cats],
            "totals": [v["total"] for _, v in sorted_cats],
        },
        "brand_suspicious_breakdown": {
            "labels": [k for k, _ in sorted_brands],
            "genuine": [v["genuine"] for _, v in sorted_brands],
            "counterfeit": [v["counterfeit"] for _, v in sorted_brands],
            "manual_review": [v["manual_review"] for _, v in sorted_brands],
            "anomalies": [v["anomalies"] for _, v in sorted_brands],
        },
        "risk_status_breakdown": {
            "labels": ["GENUINE", "COUNTERFEIT", "REQUIRES MANUAL REVIEW"],
            "counts": [
                summary["genuine_detected"],
                summary["counterfeit_detected"],
                summary["manual_review"],
            ],
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Counterfeit Product Detection Flask Server")
    parser.add_argument("--port", type=int, default=int(os.environ.get("FLASK_PORT", 5000)))
    parser.add_argument("--host", type=str, default="0.0.0.0")
    args = parser.parse_args()
    app.run(host=args.host, port=args.port, debug=False, threaded=True)

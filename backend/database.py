"""SQLite database persistence for product verification history."""

from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

DB_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
DB_PATH = os.path.join(DB_DIR, "verification_history.db")


def get_connection(db_path: str = DB_PATH) -> sqlite3.Connection:
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: str = DB_PATH) -> None:
    with get_connection(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS verification_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id TEXT NOT NULL,
                product_category TEXT,
                brand TEXT,
                listed_price REAL,
                seller_rating REAL,
                packaging_quality_score REAL,
                qr_code_valid INTEGER,
                barcode_valid INTEGER,
                manufacturer_details_match INTEGER,
                rf_prediction TEXT NOT NULL,
                rf_probability REAL NOT NULL,
                counterfeit_probability REAL NOT NULL,
                iso_anomaly_flag INTEGER NOT NULL,
                iso_anomaly_status TEXT NOT NULL,
                iso_anomaly_score REAL NOT NULL,
                risk_status TEXT NOT NULL,
                evidence_summary TEXT,
                source_type TEXT NOT NULL DEFAULT 'manual',
                batch_filename TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_vh_product_id ON verification_history (product_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_vh_created_at ON verification_history (created_at DESC)"
        )
        conn.commit()


def insert_verification_records(
    records: List[Dict[str, Any]],
    source_type: str = "manual",
    batch_filename: Optional[str] = None,
    db_path: str = DB_PATH,
) -> int:
    if not records:
        return 0
    init_db(db_path)
    now_iso = datetime.now(timezone.utc).isoformat()
    rows_to_insert = []
    for rec in records:
        evidence = rec.get("evidence_summary", [])
        if isinstance(evidence, list):
            evidence_str = " | ".join(str(item) for item in evidence)
        else:
            evidence_str = str(evidence or "")

        rows_to_insert.append(
            (
                str(rec.get("product_id", "UNKNOWN")),
                rec.get("product_category"),
                rec.get("brand"),
                _safe_float(rec.get("listed_price")),
                _safe_float(rec.get("seller_rating")),
                _safe_float(rec.get("packaging_quality_score")),
                _safe_int(rec.get("qr_code_valid")),
                _safe_int(rec.get("barcode_valid")),
                _safe_int(rec.get("manufacturer_details_match")),
                str(rec.get("rf_prediction", "Unknown")),
                float(rec.get("rf_probability", 0.0)),
                float(rec.get("counterfeit_probability", 0.0)),
                int(rec.get("iso_anomaly_flag", 1)),
                str(rec.get("iso_anomaly_status", "Normal Pattern")),
                float(rec.get("iso_anomaly_score", 0.0)),
                str(rec.get("risk_status", "REQUIRES MANUAL REVIEW")),
                evidence_str,
                source_type,
                batch_filename,
                now_iso,
            )
        )

    with get_connection(db_path) as conn:
        conn.executemany(
            """
            INSERT INTO verification_history (
                product_id, product_category, brand, listed_price, seller_rating,
                packaging_quality_score, qr_code_valid, barcode_valid,
                manufacturer_details_match, rf_prediction, rf_probability,
                counterfeit_probability, iso_anomaly_flag, iso_anomaly_status,
                iso_anomaly_score, risk_status, evidence_summary, source_type,
                batch_filename, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows_to_insert,
        )
        conn.commit()
    return len(rows_to_insert)


def query_verification_history(
    search: str = "",
    category: str = "",
    brand: str = "",
    prediction: str = "",
    risk_status: str = "",
    limit: int = 100,
    offset: int = 0,
    db_path: str = DB_PATH,
) -> Dict[str, Any]:
    init_db(db_path)
    clauses: List[str] = []
    params: List[Any] = []

    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(product_id LIKE ? OR brand LIKE ? OR product_category LIKE ? OR batch_filename LIKE ?)")
        params.extend([like, like, like, like])
    if category.strip():
        clauses.append("product_category = ?")
        params.append(category.strip())
    if brand.strip():
        clauses.append("brand = ?")
        params.append(brand.strip())
    if prediction.strip():
        clauses.append("rf_prediction = ?")
        params.append(prediction.strip())
    if risk_status.strip():
        clauses.append("risk_status = ?")
        params.append(risk_status.strip())

    where_sql = (" WHERE " + " AND ".join(clauses)) if clauses else ""

    with get_connection(db_path) as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM verification_history{where_sql}", params
        ).fetchone()[0]

        rows = conn.execute(
            f"""
            SELECT * FROM verification_history
            {where_sql}
            ORDER BY id DESC
            LIMIT ? OFFSET ?
            """,
            params + [int(limit), int(offset)],
        ).fetchall()

        distinct_categories = [
            r[0]
            for r in conn.execute(
                "SELECT DISTINCT product_category FROM verification_history WHERE product_category IS NOT NULL ORDER BY product_category"
            ).fetchall()
        ]
        distinct_brands = [
            r[0]
            for r in conn.execute(
                "SELECT DISTINCT brand FROM verification_history WHERE brand IS NOT NULL ORDER BY brand"
            ).fetchall()
        ]

        summary_row = conn.execute(
            f"""
            SELECT
                COUNT(*) AS total_count,
                SUM(CASE WHEN risk_status = 'GENUINE' THEN 1 ELSE 0 END) AS genuine_count,
                SUM(CASE WHEN risk_status = 'COUNTERFEIT' THEN 1 ELSE 0 END) AS counterfeit_count,
                SUM(CASE WHEN risk_status = 'REQUIRES MANUAL REVIEW' THEN 1 ELSE 0 END) AS review_count,
                SUM(CASE WHEN iso_anomaly_flag = -1 THEN 1 ELSE 0 END) AS anomaly_count
            FROM verification_history{where_sql}
            """,
            params,
        ).fetchone()

    items = []
    for row in rows:
        item = dict(row)
        raw_ev = item.get("evidence_summary") or ""
        item["evidence_list"] = [s.strip() for s in raw_ev.split(" | ") if s.strip()]
        items.append(item)

    return {
        "total": total,
        "records": items,
        "filters": {
            "categories": distinct_categories,
            "brands": distinct_brands,
        },
        "summary": {
            "total": summary_row["total_count"] or 0,
            "genuine": summary_row["genuine_count"] or 0,
            "counterfeit": summary_row["counterfeit_count"] or 0,
            "manual_review": summary_row["review_count"] or 0,
            "anomalies": summary_row["anomaly_count"] or 0,
        },
    }


def delete_history_record(record_id: int, db_path: str = DB_PATH) -> bool:
    init_db(db_path)
    with get_connection(db_path) as conn:
        cur = conn.execute("DELETE FROM verification_history WHERE id = ?", (record_id,))
        conn.commit()
        return cur.rowcount > 0


def clear_history(db_path: str = DB_PATH) -> int:
    init_db(db_path)
    with get_connection(db_path) as conn:
        cur = conn.execute("DELETE FROM verification_history")
        conn.commit()
        return cur.rowcount


def _safe_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        f = float(val)
        return None if f != f else f
    except (TypeError, ValueError):
        return None


def _safe_int(val: Any) -> Optional[int]:
    if val is None or val == "":
        return None
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.dirname(__dirname);

function resolveDbPath(): string {
  const preferredDir = path.join(ROOT_DIR, 'data');
  try {
    fs.mkdirSync(preferredDir, { recursive: true });
    fs.accessSync(preferredDir, fs.constants.W_OK);
    return path.join(preferredDir, 'verification_history.db');
  } catch {
    const tmpDir = '/tmp/verimark_data';
    fs.mkdirSync(tmpDir, { recursive: true });
    return path.join(tmpDir, 'verification_history.db');
  }
}

const DB_PATH = resolveDbPath();
let dbInstance: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec(`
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
      );
      CREATE INDEX IF NOT EXISTS idx_vh_product_id ON verification_history (product_id);
      CREATE INDEX IF NOT EXISTS idx_vh_created_at ON verification_history (created_at DESC);
    `);
  }
  return dbInstance;
}

export interface HistoryRecordInput {
  product_id: string;
  product_category?: string | null;
  brand?: string | null;
  listed_price?: number | null;
  seller_rating?: number | null;
  packaging_quality_score?: number | null;
  qr_code_valid?: number | null;
  barcode_valid?: number | null;
  manufacturer_details_match?: number | null;
  rf_prediction: string;
  rf_probability: number;
  counterfeit_probability: number;
  iso_anomaly_flag: number;
  iso_anomaly_status: string;
  iso_anomaly_score: number;
  risk_status: string;
  evidence_summary: string[] | string;
}

export function initDb(): void {
  getDb();
}

export function insertVerificationRecords(
  records: HistoryRecordInput[],
  sourceType = 'manual',
  batchFilename: string | null = null
): number {
  if (!records.length) return 0;
  const db = getDb();
  const nowIso = new Date().toISOString();

  const stmt = db.prepare(`
    INSERT INTO verification_history (
      product_id, product_category, brand, listed_price, seller_rating,
      packaging_quality_score, qr_code_valid, barcode_valid,
      manufacturer_details_match, rf_prediction, rf_probability,
      counterfeit_probability, iso_anomaly_flag, iso_anomaly_status,
      iso_anomaly_score, risk_status, evidence_summary, source_type,
      batch_filename, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const rec of records) {
      const evidence = Array.isArray(rec.evidence_summary)
        ? rec.evidence_summary.join(' | ')
        : String(rec.evidence_summary || '');

      stmt.run(
        String(rec.product_id || 'UNKNOWN'),
        rec.product_category ?? null,
        rec.brand ?? null,
        rec.listed_price ?? null,
        rec.seller_rating ?? null,
        rec.packaging_quality_score ?? null,
        rec.qr_code_valid ?? null,
        rec.barcode_valid ?? null,
        rec.manufacturer_details_match ?? null,
        String(rec.rf_prediction || 'Unknown'),
        Number(rec.rf_probability || 0),
        Number(rec.counterfeit_probability || 0),
        Number(rec.iso_anomaly_flag ?? 1),
        String(rec.iso_anomaly_status || 'Normal Pattern'),
        Number(rec.iso_anomaly_score || 0),
        String(rec.risk_status || 'REQUIRES MANUAL REVIEW'),
        evidence,
        sourceType,
        batchFilename,
        nowIso
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return records.length;
}

export function queryVerificationHistory(params: {
  search?: string;
  category?: string;
  brand?: string;
  prediction?: string;
  risk_status?: string;
  limit?: number;
  offset?: number;
}) {
  const db = getDb();
  const clauses: string[] = [];
  const args: (string | number)[] = [];

  const search = (params.search || '').trim();
  const category = (params.category || '').trim();
  const brand = (params.brand || '').trim();
  const prediction = (params.prediction || '').trim();
  const riskStatus = (params.risk_status || '').trim();
  const limit = Math.min(Math.max(Number(params.limit || 100), 1), 10000);
  const offset = Math.max(Number(params.offset || 0), 0);

  if (search) {
    const like = `%${search}%`;
    clauses.push('(product_id LIKE ? OR brand LIKE ? OR product_category LIKE ? OR batch_filename LIKE ?)');
    args.push(like, like, like, like);
  }
  if (category) {
    clauses.push('product_category = ?');
    args.push(category);
  }
  if (brand) {
    clauses.push('brand = ?');
    args.push(brand);
  }
  if (prediction) {
    clauses.push('rf_prediction = ?');
    args.push(prediction);
  }
  if (riskStatus) {
    clauses.push('risk_status = ?');
    args.push(riskStatus);
  }

  const whereSql = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM verification_history${whereSql}`)
    .get(...args) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT * FROM verification_history${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`
    )
    .all(...args, limit, offset) as Record<string, unknown>[];

  const categories = (
    db
      .prepare(
        'SELECT DISTINCT product_category FROM verification_history WHERE product_category IS NOT NULL ORDER BY product_category'
      )
      .all() as { product_category: string }[]
  ).map((r) => r.product_category);

  const brands = (
    db
      .prepare(
        'SELECT DISTINCT brand FROM verification_history WHERE brand IS NOT NULL ORDER BY brand'
      )
      .all() as { brand: string }[]
  ).map((r) => r.brand);

  const summaryRow = db
    .prepare(
      `SELECT
        COUNT(*) AS total_count,
        SUM(CASE WHEN risk_status = 'GENUINE' THEN 1 ELSE 0 END) AS genuine_count,
        SUM(CASE WHEN risk_status = 'COUNTERFEIT' THEN 1 ELSE 0 END) AS counterfeit_count,
        SUM(CASE WHEN risk_status = 'REQUIRES MANUAL REVIEW' THEN 1 ELSE 0 END) AS review_count,
        SUM(CASE WHEN iso_anomaly_flag = -1 THEN 1 ELSE 0 END) AS anomaly_count
      FROM verification_history${whereSql}`
    )
    .get(...args) as {
    total_count: number;
    genuine_count: number | null;
    counterfeit_count: number | null;
    review_count: number | null;
    anomaly_count: number | null;
  };

  const records = rows.map((row) => {
    const rawEv = String(row.evidence_summary || '');
    return {
      ...row,
      evidence_list: rawEv
        .split(' | ')
        .map((s) => s.trim())
        .filter(Boolean),
    };
  });

  return {
    total: Number(totalRow?.cnt || 0),
    records,
    filters: { categories, brands },
    summary: {
      total: Number(summaryRow?.total_count || 0),
      genuine: Number(summaryRow?.genuine_count || 0),
      counterfeit: Number(summaryRow?.counterfeit_count || 0),
      manual_review: Number(summaryRow?.review_count || 0),
      anomalies: Number(summaryRow?.anomaly_count || 0),
    },
  };
}

export function deleteHistoryRecord(recordId: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM verification_history WHERE id = ?').run(recordId);
  return Number(res.changes || 0) > 0;
}

export function clearHistory(): number {
  const db = getDb();
  const res = db.prepare('DELETE FROM verification_history').run();
  return Number(res.changes || 0);
}

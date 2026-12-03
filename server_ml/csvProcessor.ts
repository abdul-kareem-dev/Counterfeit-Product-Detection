export const REQUIRED_FEATURE_COLUMNS = [
  'product_id',
  'product_category',
  'brand',
  'listed_price',
  'seller_rating',
  'packaging_quality_score',
  'qr_code_valid',
  'barcode_valid',
  'manufacturer_details_match',
] as const;

export const CATEGORICAL_COLUMNS = ['product_category', 'brand'] as const;

export const NUMERICAL_COLUMNS = [
  'listed_price',
  'seller_rating',
  'packaging_quality_score',
  'qr_code_valid',
  'barcode_valid',
  'manufacturer_details_match',
] as const;

export const BINARY_COLUMNS = [
  'qr_code_valid',
  'barcode_valid',
  'manufacturer_details_match',
] as const;

export const TARGET_COLUMN = 'authenticity_label';

export class CSVValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CSVValidationError';
  }
}

export interface ProductRow {
  [key: string]: string | number | null;
}

export interface ParsedCSVResult {
  headers: string[];
  rawRows: ProductRow[];
  cleanedRows: ProductRow[];
  summary: Record<string, unknown>;
}

export function parseCsvText(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        if (cleanText[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

export function serializeCsv(headers: string[], rows: ProductRow[]): string {
  const escapeCell = (val: unknown): string => {
    if (val === null || val === undefined || (typeof val === 'number' && Number.isNaN(val))) {
      return '';
    }
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(escapeCell).join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCell(r[h])).join(','));
  }
  return lines.join('\n');
}

export function validateAndParseCsv(fileBytes: Buffer, filename = 'uploaded.csv'): ParsedCSVResult {
  if (!fileBytes || fileBytes.toString('utf8').trim().length === 0) {
    throw new CSVValidationError('The uploaded CSV file is empty.');
  }

  const text = fileBytes.toString('utf8');
  const grid = parseCsvText(text);
  if (grid.length < 2) {
    throw new CSVValidationError('The CSV file contains no data rows.');
  }

  const headers = grid[0].map((h) => h.trim());
  const missingReq = REQUIRED_FEATURE_COLUMNS.filter((c) => !headers.includes(c));
  if (missingReq.length > 0) {
    throw new CSVValidationError(
      `Incompatible CSV schema. Missing required column(s): ${missingReq.join(', ')}. Detected columns: ${headers.join(', ')}.`
    );
  }

  const hasTarget = headers.includes(TARGET_COLUMN);
  const mode = hasTarget ? 'training' : 'prediction';

  const rawRows: ProductRow[] = [];
  for (let i = 1; i < grid.length; i++) {
    const vals = grid[i];
    const obj: ProductRow = {};
    for (let c = 0; c < headers.length; c++) {
      const col = headers[c];
      const rawVal = vals[c] !== undefined ? vals[c].trim() : '';
      obj[col] = rawVal === '' ? null : rawVal;
    }
    rawRows.push(obj);
  }

  // Validate and coerce numerical columns
  const typeWarnings: string[] = [];
  for (const col of NUMERICAL_COLUMNS as readonly string[]) {
    let originalNonNull = 0;
    let parsedNonNull = 0;
    for (const r of rawRows) {
      const v = r[col];
      if (v !== null && v !== '') {
        originalNonNull++;
        const num = Number(v);
        if (Number.isFinite(num)) {
          r[col] = num;
          parsedNonNull++;
        } else {
          r[col] = null;
        }
      } else {
        r[col] = null;
      }
    }
    const unparseable = originalNonNull - parsedNonNull;
    if (originalNonNull > 0 && parsedNonNull === 0) {
      throw new CSVValidationError(`Column '${col}' contains no valid numerical values.`);
    }
    if (unparseable > 0) {
      typeWarnings.push(`Column '${col}' has ${unparseable} non-numeric value(s) treated as missing.`);
    }
  }

  // Validate binary columns
  for (const col of BINARY_COLUMNS as readonly string[]) {
    let bad = 0;
    for (const r of rawRows) {
      const v = r[col];
      if (v !== null && v !== 0 && v !== 1) {
        bad++;
      }
    }
    if (bad > 0) {
      throw new CSVValidationError(
        `Column '${col}' must contain binary indicators (0 or 1). Found ${bad} invalid value(s).`
      );
    }
  }

  // Validate target labels if present
  if (hasTarget) {
    const seenLabels = new Set<string>();
    for (const r of rawRows) {
      const raw = r[TARGET_COLUMN];
      if (raw !== null) {
        const norm = String(raw).trim();
        const titled = norm.charAt(0).toUpperCase() + norm.slice(1).toLowerCase();
        if (titled !== 'Genuine' && titled !== 'Counterfeit') {
          throw new CSVValidationError(
            `Invalid authenticity_label value '${norm}'. Expected 'Genuine' or 'Counterfeit'.`
          );
        }
        r[TARGET_COLUMN] = titled;
        seenLabels.add(titled);
      }
    }
    if (!seenLabels.has('Genuine') || !seenLabels.has('Counterfeit')) {
      throw new CSVValidationError(
        "Training/Analysis mode requires both 'Genuine' and 'Counterfeit' examples in authenticity_label."
      );
    }
  }

  // Missing values & duplicates before cleaning
  const missingByCol: Record<string, number> = {};
  for (const col of headers) missingByCol[col] = 0;
  for (const r of rawRows) {
    for (const col of headers) {
      if (r[col] === null || r[col] === '') missingByCol[col]++;
    }
  }
  const totalMissing = Object.values(missingByCol).reduce((a, b) => a + b, 0);

  const seenRowKeys = new Set<string>();
  const seenIds = new Set<string>();
  let dupRows = 0;
  let dupIds = 0;
  const cleanedRows: ProductRow[] = [];

  for (const r of rawRows) {
    const rowKey = headers.map((h) => String(r[h] ?? '')).join('\u0001');
    const isDupRow = seenRowKeys.has(rowKey);
    if (isDupRow) dupRows++;
    seenRowKeys.add(rowKey);

    const pid = String(r.product_id ?? '');
    const isDupId = pid !== '' && seenIds.has(pid);
    if (isDupId) dupIds++;
    if (pid !== '') seenIds.add(pid);

    if (!isDupRow && !isDupId) {
      if (!hasTarget || r[TARGET_COLUMN] !== null) {
        cleanedRows.push({ ...r });
      }
    }
  }

  const dtypes = headers.map((col) => {
    const uniqueSet = new Set(rawRows.map((r) => r[col]).filter((v) => v !== null));
    const role =
      col === TARGET_COLUMN
        ? 'Target'
        : col === 'product_id'
          ? 'Identifier'
          : (CATEGORICAL_COLUMNS as readonly string[]).includes(col)
            ? 'Categorical'
            : (BINARY_COLUMNS as readonly string[]).includes(col)
              ? 'Binary Indicator (0/1)'
              : (NUMERICAL_COLUMNS as readonly string[]).includes(col)
                ? 'Numerical'
                : 'Additional';
    const dtype =
      (BINARY_COLUMNS as readonly string[]).includes(col)
        ? 'int64'
        : (NUMERICAL_COLUMNS as readonly string[]).includes(col)
          ? 'float64'
          : 'object';
    return {
      column: col,
      dtype,
      role,
      missing: missingByCol[col],
      unique: uniqueSet.size,
    };
  });

  const uniqueBrands = new Set(cleanedRows.map((r) => r.brand).filter(Boolean)).size;
  const uniqueCategories = new Set(cleanedRows.map((r) => r.product_category).filter(Boolean)).size;

  const summary: Record<string, unknown> = {
    filename,
    file_size_bytes: fileBytes.length,
    mode,
    has_authenticity_label: hasTarget,
    rows: rawRows.length,
    columns: headers.length,
    cleaned_rows: cleanedRows.length,
    column_names: headers,
    total_missing_values: totalMissing,
    missing_by_column: missingByCol,
    duplicate_rows: dupRows,
    duplicate_product_ids: dupIds,
    unique_brands: uniqueBrands,
    unique_categories: uniqueCategories,
    type_warnings: typeWarnings,
    dtypes,
    preview_rows: rawRows.slice(0, 10),
  };

  if (hasTarget) {
    const genCount = cleanedRows.filter((r) => r[TARGET_COLUMN] === 'Genuine').length;
    const cntCount = cleanedRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit').length;
    const tot = genCount + cntCount;
    summary.genuine_count = genCount;
    summary.counterfeit_count = cntCount;
    summary.genuine_pct = tot ? Math.round((genCount / tot) * 10000) / 100 : 0;
    summary.counterfeit_pct = tot ? Math.round((cntCount / tot) * 10000) / 100 : 0;
  }

  return { headers, rawRows, cleanedRows, summary };
}

function medianOf(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function seriesQuantiles(nums: number[]) {
  if (!nums.length) return { min: 0, q1: 0, median: 0, q3: 0, max: 0, mean: 0 };
  const s = [...nums].sort((a, b) => a - b);
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  return {
    min: round3(s[0]),
    q1: round3(quantile(s, 0.25)),
    median: round3(quantile(s, 0.5)),
    q3: round3(quantile(s, 0.75)),
    max: round3(s[s.length - 1]),
    mean: round3(mean),
  };
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

function mannWhitneyU(a: number[], b: number[]): { u: number; p: number } {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 === 0 || n2 === 0) return { u: 0, p: 1 };
  const combined = [
    ...a.map((v) => ({ v, g: 0 })),
    ...b.map((v) => ({ v, g: 1 })),
  ].sort((x, y) => x.v - y.v);

  let r1 = 0;
  let tieCorrection = 0;
  let i = 0;
  const N = combined.length;
  while (i < N) {
    let j = i + 1;
    while (j < N && combined[j].v === combined[i].v) j++;
    const count = j - i;
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) {
      if (combined[k].g === 0) r1 += avgRank;
    }
    if (count > 1) tieCorrection += count * count * count - count;
    i = j;
  }

  const u1 = r1 - (n1 * (n1 + 1)) / 2;
  const u2 = n1 * n2 - u1;
  const u = Math.min(u1, u2);
  const meanU = (n1 * n2) / 2;
  const sdU = Math.sqrt(
    ((n1 * n2) / 12) * (N + 1 - tieCorrection / (N * (N - 1) || 1))
  );
  const z = sdU > 0 ? Math.abs(u1 - meanU) / sdU : 0;
  const p = Math.min(1, Math.max(0, erfc(z / Math.SQRT2)));
  return { u: Math.round(u1 * 100) / 100, p };
}

function chiSquare2x2(a0: number, a1: number, b0: number, b1: number): { chi2: number; p: number } {
  const r0 = a0 + a1;
  const r1 = b0 + b1;
  const c0 = a0 + b0;
  const c1 = a1 + b1;
  const total = r0 + r1;
  if (total === 0 || r0 === 0 || r1 === 0 || c0 === 0 || c1 === 0) {
    return { chi2: 0, p: 1 };
  }
  const expected = [
    (r0 * c0) / total,
    (r0 * c1) / total,
    (r1 * c0) / total,
    (r1 * c1) / total,
  ];
  const observed = [a0, a1, b0, b1];
  let chi2 = 0;
  for (let i = 0; i < 4; i++) {
    chi2 += ((observed[i] - expected[i]) ** 2) / expected[i];
  }
  // For df = 1, P(Chi2 >= x) = erfc(sqrt(x / 2))
  const p = Math.min(1, Math.max(0, erfc(Math.sqrt(chi2 / 2))));
  return { chi2: round3(chi2), p };
}

export function computeDatasetAnalysis(
  cleanedRows: ProductRow[],
  summary: Record<string, unknown>
): Record<string, unknown> {
  const hasTarget = Boolean(summary.has_authenticity_label);

  // Compute medians / modes for clean descriptive visualizations
  const medians: Record<string, number> = {};
  for (const col of NUMERICAL_COLUMNS) {
    const vals = cleanedRows.map((r) => r[col]).filter((v): v is number => typeof v === 'number');
    medians[col] = medianOf(vals);
  }

  const edaRows = cleanedRows.map((r) => {
    const copy: ProductRow = { ...r };
    for (const col of NUMERICAL_COLUMNS) {
      if (typeof copy[col] !== 'number') copy[col] = medians[col];
    }
    for (const col of CATEGORICAL_COLUMNS) {
      if (!copy[col]) copy[col] = 'Unknown';
    }
    return copy;
  });

  // 1. Authenticity distribution
  let authenticity_distribution: { labels: string[]; counts: number[] } | null = null;
  if (hasTarget) {
    const gen = edaRows.filter((r) => r[TARGET_COLUMN] === 'Genuine').length;
    const cnt = edaRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit').length;
    authenticity_distribution = { labels: ['Genuine', 'Counterfeit'], counts: [gen, cnt] };
  }

  // 2. Category distribution
  const catMap = new Map<string, { genuine: number; counterfeit: number; total: number }>();
  const brandMap = new Map<string, { genuine: number; counterfeit: number; total: number }>();
  for (const r of edaRows) {
    const cat = String(r.product_category || 'Unknown');
    const brd = String(r.brand || 'Unknown');
    const isGen = r[TARGET_COLUMN] === 'Genuine';
    const isCnt = r[TARGET_COLUMN] === 'Counterfeit';

    const cEntry = catMap.get(cat) || { genuine: 0, counterfeit: 0, total: 0 };
    cEntry.total++;
    if (isGen) cEntry.genuine++;
    if (isCnt) cEntry.counterfeit++;
    catMap.set(cat, cEntry);

    const bEntry = brandMap.get(brd) || { genuine: 0, counterfeit: 0, total: 0 };
    bEntry.total++;
    if (isGen) bEntry.genuine++;
    if (isCnt) bEntry.counterfeit++;
    brandMap.set(brd, bEntry);
  }

  const sortedCats = [...catMap.entries()].sort((a, b) => b[1].total - a[1].total);
  const category_distribution = hasTarget
    ? {
        labels: sortedCats.map(([k]) => k),
        genuine: sortedCats.map(([, v]) => v.genuine),
        counterfeit: sortedCats.map(([, v]) => v.counterfeit),
        totals: sortedCats.map(([, v]) => v.total),
      }
    : {
        labels: sortedCats.map(([k]) => k),
        totals: sortedCats.map(([, v]) => v.total),
      };

  const sortedBrands = [...brandMap.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 15);
  const brand_distribution = hasTarget
    ? {
        labels: sortedBrands.map(([k]) => k),
        genuine: sortedBrands.map(([, v]) => v.genuine),
        counterfeit: sortedBrands.map(([, v]) => v.counterfeit),
        totals: sortedBrands.map(([, v]) => v.total),
      }
    : {
        labels: sortedBrands.map(([k]) => k),
        totals: sortedBrands.map(([, v]) => v.total),
      };

  // 3. Numerical distributions
  const continuousCols = ['listed_price', 'seller_rating', 'packaging_quality_score'] as const;
  const numerical_distributions: Record<string, unknown> = {};
  for (const col of continuousCols) {
    const allVals = edaRows.map((r) => Number(r[col]));
    if (!allVals.length) continue;
    let minV = Math.min(...allVals);
    let maxV = Math.max(...allVals);
    if (minV === maxV) {
      minV -= 0.5;
      maxV += 0.5;
    }
    const bins = 10;
    const step = (maxV - minV) / bins;
    const labels: string[] = [];
    for (let b = 0; b < bins; b++) {
      labels.push(`${(minV + b * step).toFixed(1)}–${(minV + (b + 1) * step).toFixed(1)}`);
    }
    const binCounts = (vals: number[]) => {
      const counts = new Array<number>(bins).fill(0);
      for (const v of vals) {
        let idx = Math.floor((v - minV) / step);
        if (idx >= bins) idx = bins - 1;
        if (idx < 0) idx = 0;
        counts[idx]++;
      }
      return counts;
    };

    if (hasTarget) {
      const genVals = edaRows.filter((r) => r[TARGET_COLUMN] === 'Genuine').map((r) => Number(r[col]));
      const cntVals = edaRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit').map((r) => Number(r[col]));
      numerical_distributions[col] = {
        labels,
        genuine: binCounts(genVals),
        counterfeit: binCounts(cntVals),
        quantiles: {
          Genuine: seriesQuantiles(genVals),
          Counterfeit: seriesQuantiles(cntVals),
        },
      };
    } else {
      numerical_distributions[col] = {
        labels,
        overall: binCounts(allVals),
        quantiles: { All: seriesQuantiles(allVals) },
      };
    }
  }

  // 4. Binary breakdown
  const binary_breakdown: Record<string, unknown> = {};
  for (const col of BINARY_COLUMNS) {
    if (hasTarget) {
      const g0 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Genuine' && Number(r[col]) === 0).length;
      const g1 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Genuine' && Number(r[col]) === 1).length;
      const c0 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit' && Number(r[col]) === 0).length;
      const c1 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit' && Number(r[col]) === 1).length;
      binary_breakdown[col] = {
        labels: ['Invalid / Mismatch (0)', 'Valid / Match (1)'],
        genuine: [g0, g1],
        counterfeit: [c0, c1],
      };
    } else {
      const o0 = edaRows.filter((r) => Number(r[col]) === 0).length;
      const o1 = edaRows.filter((r) => Number(r[col]) === 1).length;
      binary_breakdown[col] = {
        labels: ['Invalid / Mismatch (0)', 'Valid / Match (1)'],
        overall: [o0, o1],
      };
    }
  }

  // 5. Pearson correlation matrix
  const numCols = [...NUMERICAL_COLUMNS];
  const colArrays = numCols.map((c) => edaRows.map((r) => Number(r[c])));
  const colMeans = colArrays.map((arr) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1));
  const matrix: number[][] = numCols.map((_, i) =>
    numCols.map((__, j) => {
      if (i === j) return 1;
      const a = colArrays[i];
      const b = colArrays[j];
      const ma = colMeans[i];
      const mb = colMeans[j];
      let num = 0;
      let da = 0;
      let db = 0;
      for (let k = 0; k < a.length; k++) {
        const va = a[k] - ma;
        const vb = b[k] - mb;
        num += va * vb;
        da += va * va;
        db += vb * vb;
      }
      const denom = Math.sqrt(da * db);
      return denom > 0 ? round3(num / denom) : 0;
    })
  );

  // 6. Descriptive stats
  const descriptive_stats = numCols.map((col, idx) => {
    const arr = colArrays[idx];
    const sorted = [...arr].sort((a, b) => a - b);
    const mean = colMeans[idx];
    const variance =
      arr.length > 1 ? arr.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (arr.length - 1) : 0;
    return {
      column: col,
      count: arr.length,
      mean: round3(mean),
      std: round3(Math.sqrt(variance)),
      min: round3(sorted[0] ?? 0),
      q25: round3(quantile(sorted, 0.25)),
      median: round3(quantile(sorted, 0.5)),
      q75: round3(quantile(sorted, 0.75)),
      max: round3(sorted[sorted.length - 1] ?? 0),
    };
  });

  // 7. Statistical tests
  const statistical_tests: {
    mann_whitney: Record<string, unknown>[];
    chi_square: Record<string, unknown>[];
  } = { mann_whitney: [], chi_square: [] };

  if (hasTarget) {
    for (const col of continuousCols) {
      const genVals = edaRows.filter((r) => r[TARGET_COLUMN] === 'Genuine').map((r) => Number(r[col]));
      const cntVals = edaRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit').map((r) => Number(r[col]));
      const { u, p } = mannWhitneyU(genVals, cntVals);
      statistical_tests.mann_whitney.push({
        feature: col,
        test: 'Mann-Whitney U',
        statistic: u,
        p_value: p,
        significant: p < 0.05,
        genuine_median: round3(medianOf(genVals)),
        counterfeit_median: round3(medianOf(cntVals)),
      });
    }

    for (const col of BINARY_COLUMNS) {
      const g0 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Genuine' && Number(r[col]) === 0).length;
      const g1 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Genuine' && Number(r[col]) === 1).length;
      const c0 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit' && Number(r[col]) === 0).length;
      const c1 = edaRows.filter((r) => r[TARGET_COLUMN] === 'Counterfeit' && Number(r[col]) === 1).length;
      const { chi2, p } = chiSquare2x2(c0, c1, g0, g1);
      statistical_tests.chi_square.push({
        feature: col,
        test: 'Chi-Square Independence',
        chi2,
        dof: 1,
        p_value: p,
        significant: p < 0.05,
      });
    }
  }

  return {
    summary,
    authenticity_distribution,
    category_distribution,
    brand_distribution,
    numerical_distributions,
    binary_breakdown,
    correlation_matrix: { columns: numCols, matrix },
    descriptive_stats,
    statistical_tests,
  };
}

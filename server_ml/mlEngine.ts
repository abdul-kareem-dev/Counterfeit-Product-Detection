import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATEGORICAL_COLUMNS,
  NUMERICAL_COLUMNS,
  TARGET_COLUMN,
  type ProductRow,
} from './csvProcessor.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.dirname(__dirname);

function resolveModelsDir(): string {
  const preferred = path.join(ROOT_DIR, 'models');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const tmpDir = '/tmp/verimark_models';
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

const MODELS_DIR = resolveModelsDir();
const TS_MODELS_PATH = path.join(MODELS_DIR, 'ts_models.json');

interface TreeNode {
  leaf: boolean;
  probCounterfeit?: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

interface IsoNode {
  leaf: boolean;
  size: number;
  featureIdx?: number;
  threshold?: number;
  left?: IsoNode;
  right?: IsoNode;
}

interface PreprocessorSpec {
  catModes: Record<string, string>;
  catVocab: Record<string, string[]>;
  numMedians: Record<string, number>;
  numMeans: Record<string, number>;
  numStds: Record<string, number>;
  featureNames: string[];
}

export interface PersistedTsModels {
  preprocessor: PreprocessorSpec;
  rfTrees: TreeNode[];
  isoTrees: IsoNode[];
  isoSubsampleSize: number;
  metadata: Record<string, unknown>;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function medianOf(arr: number[]): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function modeOf(arr: string[]): string {
  const counts = new Map<string, number>();
  let best = 'Unknown';
  let bestCount = -1;
  for (const s of arr) {
    const c = (counts.get(s) || 0) + 1;
    counts.set(s, c);
    if (c > bestCount) {
      bestCount = c;
      best = s;
    }
  }
  return best;
}

function fitPreprocessor(trainRows: ProductRow[]): PreprocessorSpec {
  const catModes: Record<string, string> = {};
  const catVocab: Record<string, string[]> = {};
  for (const col of CATEGORICAL_COLUMNS) {
    const vals = trainRows.map((r) => r[col]).filter((v): v is string => typeof v === 'string' && v.trim() !== '');
    catModes[col] = modeOf(vals);
    catVocab[col] = [...new Set(vals)].sort();
  }

  const numMedians: Record<string, number> = {};
  const numMeans: Record<string, number> = {};
  const numStds: Record<string, number> = {};
  for (const col of NUMERICAL_COLUMNS) {
    const vals = trainRows.map((r) => r[col]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const med = medianOf(vals);
    numMedians[col] = med;
    const filled = trainRows.map((r) => (typeof r[col] === 'number' && Number.isFinite(r[col] as number) ? (r[col] as number) : med));
    const mean = filled.reduce((a, b) => a + b, 0) / (filled.length || 1);
    const variance = filled.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (filled.length || 1);
    numMeans[col] = mean;
    numStds[col] = Math.sqrt(variance) || 1;
  }

  const featureNames: string[] = [];
  for (const col of CATEGORICAL_COLUMNS) {
    for (const val of catVocab[col]) {
      featureNames.push(`categorical__${col}_${val}`);
    }
  }
  for (const col of NUMERICAL_COLUMNS) {
    featureNames.push(`numerical__${col}`);
  }

  return { catModes, catVocab, numMedians, numMeans, numStds, featureNames };
}

function transformRows(rows: ProductRow[], spec: PreprocessorSpec, standardizeNum: boolean): number[][] {
  const catOffsets: { col: string; vocabMap: Map<string, number>; offset: number }[] = [];
  let offset = 0;
  for (const col of CATEGORICAL_COLUMNS) {
    const vocab = spec.catVocab[col] || [];
    const map = new Map<string, number>();
    vocab.forEach((v, idx) => map.set(v, idx));
    catOffsets.push({ col, vocabMap: map, offset });
    offset += vocab.length;
  }
  const totalDim = offset + NUMERICAL_COLUMNS.length;

  return rows.map((r) => {
    const vec = new Array<number>(totalDim).fill(0);
    for (const item of catOffsets) {
      const raw = r[item.col];
      const val = typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : item.vocabMap.has(spec.catModes[item.col]) ? spec.catModes[item.col] : '';
      const idx = item.vocabMap.get(val);
      if (idx !== undefined) {
        vec[item.offset + idx] = 1;
      }
    }
    NUMERICAL_COLUMNS.forEach((col, nIdx) => {
      const raw = r[col];
      const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : spec.numMedians[col];
      vec[offset + nIdx] = standardizeNum ? (val - spec.numMeans[col]) / spec.numStds[col] : val;
    });
    return vec;
  });
}

function buildCartTree(
  X: number[][],
  y: number[],
  indices: number[],
  w0: number,
  w1: number,
  maxDepth: number,
  minSamplesLeaf: number,
  maxFeatures: number,
  rng: () => number,
  importances: number[],
  depth = 0
): TreeNode {
  let sumW0 = 0;
  let sumW1 = 0;
  for (const idx of indices) {
    if (y[idx] === 1) sumW1 += w1;
    else sumW0 += w0;
  }
  const totalW = sumW0 + sumW1;
  const prob1 = totalW > 0 ? sumW1 / totalW : 0.5;

  if (depth >= maxDepth || sumW0 === 0 || sumW1 === 0 || indices.length < minSamplesLeaf * 2) {
    return { leaf: true, probCounterfeit: prob1 };
  }

  const p0 = sumW0 / totalW;
  const p1 = sumW1 / totalW;
  const parentGini = 1 - p0 * p0 - p1 * p1;

  const numFeatures = X[0].length;
  const candidateFeatures: number[] = [];
  const allFeatures = Array.from({ length: numFeatures }, (_, i) => i);
  for (let i = 0; i < maxFeatures && allFeatures.length > 0; i++) {
    const pick = Math.floor(rng() * allFeatures.length);
    candidateFeatures.push(allFeatures[pick]);
    allFeatures[pick] = allFeatures[allFeatures.length - 1];
    allFeatures.pop();
  }

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;

  for (const f of candidateFeatures) {
    // Gather sorted unique values or sample up to 24 thresholds for fast training
    const pairs = indices.map((idx) => ({ v: X[idx][f], y: y[idx] })).sort((a, b) => a.v - b.v);
    let leftW0 = 0;
    let leftW1 = 0;
    let leftCount = 0;
    const totalCount = pairs.length;

    for (let i = 0; i < totalCount - 1; i++) {
      if (pairs[i].y === 1) leftW1 += w1;
      else leftW0 += w0;
      leftCount++;

      if (pairs[i].v === pairs[i + 1].v) continue;
      const rightCount = totalCount - leftCount;
      if (leftCount < minSamplesLeaf || rightCount < minSamplesLeaf) continue;

      const leftW = leftW0 + leftW1;
      const rightW0 = sumW0 - leftW0;
      const rightW1 = sumW1 - leftW1;
      const rightW = rightW0 + rightW1;
      if (leftW <= 0 || rightW <= 0) continue;

      const lp0 = leftW0 / leftW;
      const lp1 = leftW1 / leftW;
      const rp0 = rightW0 / rightW;
      const rp1 = rightW1 / rightW;

      const leftGini = 1 - lp0 * lp0 - lp1 * lp1;
      const rightGini = 1 - rp0 * rp0 - rp1 * rp1;
      const weightedGini = (leftW / totalW) * leftGini + (rightW / totalW) * rightGini;
      const gain = parentGini - weightedGini;

      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = (pairs[i].v + pairs[i + 1].v) / 2;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-9) {
    return { leaf: true, probCounterfeit: prob1 };
  }

  importances[bestFeature] += totalW * bestGain;

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (const idx of indices) {
    if (X[idx][bestFeature] <= bestThreshold) leftIdx.push(idx);
    else rightIdx.push(idx);
  }

  return {
    leaf: false,
    featureIdx: bestFeature,
    threshold: bestThreshold,
    left: buildCartTree(X, y, leftIdx, w0, w1, maxDepth, minSamplesLeaf, maxFeatures, rng, importances, depth + 1),
    right: buildCartTree(X, y, rightIdx, w0, w1, maxDepth, minSamplesLeaf, maxFeatures, rng, importances, depth + 1),
  };
}

function predictTree(node: TreeNode, x: number[]): number {
  let curr = node;
  while (!curr.leaf) {
    if (x[curr.featureIdx!] <= curr.threshold!) {
      curr = curr.left!;
    } else {
      curr = curr.right!;
    }
  }
  return curr.probCounterfeit ?? 0.5;
}

function buildIsoTree(
  X: number[][],
  indices: number[],
  heightLimit: number,
  rng: () => number,
  depth = 0
): IsoNode {
  if (depth >= heightLimit || indices.length <= 1) {
    return { leaf: true, size: indices.length };
  }

  const numFeatures = X[0].length;
  // Pick a random feature that has variance across indices
  const candidateOrder = Array.from({ length: numFeatures }, (_, i) => i);
  for (let i = candidateOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidateOrder[i], candidateOrder[j]] = [candidateOrder[j], candidateOrder[i]];
  }

  for (const f of candidateOrder) {
    let minV = Infinity;
    let maxV = -Infinity;
    for (const idx of indices) {
      const v = X[idx][f];
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    if (maxV > minV) {
      const threshold = minV + rng() * (maxV - minV);
      const leftIdx: number[] = [];
      const rightIdx: number[] = [];
      for (const idx of indices) {
        if (X[idx][f] < threshold) leftIdx.push(idx);
        else rightIdx.push(idx);
      }
      if (leftIdx.length > 0 && rightIdx.length > 0) {
        return {
          leaf: false,
          size: indices.length,
          featureIdx: f,
          threshold,
          left: buildIsoTree(X, leftIdx, heightLimit, rng, depth + 1),
          right: buildIsoTree(X, rightIdx, heightLimit, rng, depth + 1),
        };
      }
    }
  }

  return { leaf: true, size: indices.length };
}

function cFactor(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
}

function isoPathLength(node: IsoNode, x: number[], depth = 0): number {
  if (node.leaf) {
    return depth + cFactor(node.size);
  }
  if (x[node.featureIdx!] < node.threshold!) {
    return isoPathLength(node.left!, x, depth + 1);
  }
  return isoPathLength(node.right!, x, depth + 1);
}

function isoDecisionScore(trees: IsoNode[], x: number[], subsampleSize: number): number {
  let totalPath = 0;
  for (const t of trees) {
    totalPath += isoPathLength(t, x, 0);
  }
  const avgPath = totalPath / (trees.length || 1);
  const c = cFactor(subsampleSize) || 1;
  const anomalyScore = Math.pow(2, -avgPath / c);
  // Match sklearn decision_function convention: negative = anomaly (-1), positive = normal (1)
  return 0.5 - anomalyScore;
}

export function tsModelsExist(): boolean {
  return fs.existsSync(TS_MODELS_PATH);
}

export function loadTsModels(): PersistedTsModels | null {
  if (!tsModelsExist()) return null;
  try {
    return JSON.parse(fs.readFileSync(TS_MODELS_PATH, 'utf8')) as PersistedTsModels;
  } catch {
    return null;
  }
}

function computeRocAuc(yTrue: number[], yScores: number[]): number {
  const pairs = yTrue.map((y, i) => ({ y, s: yScores[i] })).sort((a, b) => b.s - a.s);
  const posTotal = yTrue.filter((y) => y === 1).length;
  const negTotal = yTrue.length - posTotal;
  if (posTotal === 0 || negTotal === 0) return 0.5;

  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let auc = 0;

  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;
    if (i === pairs.length - 1 || pairs[i].s !== pairs[i + 1].s) {
      auc += ((fp - prevFp) * (tp + prevTp)) / 2;
      prevTp = tp;
      prevFp = fp;
    }
  }
  return auc / (posTotal * negTotal);
}

export function trainAndEvaluateTs(cleanedRows: ProductRow[], datasetName = 'uploaded.csv') {
  const labeled = cleanedRows.filter(
    (r) => r[TARGET_COLUMN] === 'Genuine' || r[TARGET_COLUMN] === 'Counterfeit'
  );
  if (labeled.length < 20) {
    throw new Error('Dataset must contain at least 20 labeled records for stratified 80:20 training and evaluation.');
  }

  const rng = mulberry32(42);
  const genIndices: number[] = [];
  const cntIndices: number[] = [];
  labeled.forEach((r, idx) => {
    if (r[TARGET_COLUMN] === 'Counterfeit') cntIndices.push(idx);
    else genIndices.push(idx);
  });

  if (genIndices.length < 2 || cntIndices.length < 2) {
    throw new Error("Both 'Genuine' and 'Counterfeit' classes must have at least 2 records.");
  }

  const shuffle = (arr: number[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  };
  shuffle(genIndices);
  shuffle(cntIndices);

  const genTestN = Math.max(1, Math.round(genIndices.length * 0.2));
  const cntTestN = Math.max(1, Math.round(cntIndices.length * 0.2));

  const testSetIdx = [...genIndices.slice(0, genTestN), ...cntIndices.slice(0, cntTestN)];
  const trainSetIdx = [...genIndices.slice(genTestN), ...cntIndices.slice(cntTestN)];

  const trainRows = trainSetIdx.map((i) => labeled[i]);
  const testRows = testSetIdx.map((i) => labeled[i]);

  const spec = fitPreprocessor(trainRows);
  const X_train_rf = transformRows(trainRows, spec, false);
  const X_test_rf = transformRows(testRows, spec, false);
  const y_train = trainRows.map((r) => (r[TARGET_COLUMN] === 'Counterfeit' ? 1 : 0));
  const y_test = testRows.map((r) => (r[TARGET_COLUMN] === 'Counterfeit' ? 1 : 0));

  // Class weights balanced: N / (2 * N_c)
  const nTrain = y_train.length;
  const nCntTrain = y_train.filter((v) => v === 1).length;
  const nGenTrain = nTrain - nCntTrain;
  const w0 = nTrain / (2 * (nGenTrain || 1));
  const w1 = nTrain / (2 * (nCntTrain || 1));

  // Random Forest training (80 trees, max_depth=14, min_samples_leaf=2)
  const nEstimatorsRf = 80;
  const numFeatures = spec.featureNames.length;
  const maxFeatures = Math.max(1, Math.round(Math.sqrt(numFeatures)));
  const importances = new Array<number>(numFeatures).fill(0);
  const rfTrees: TreeNode[] = [];

  for (let t = 0; t < nEstimatorsRf; t++) {
    const bootIdx: number[] = [];
    for (let i = 0; i < nTrain; i++) {
      bootIdx.push(Math.floor(rng() * nTrain));
    }
    rfTrees.push(buildCartTree(X_train_rf, y_train, bootIdx, w0, w1, 14, 2, maxFeatures, rng, importances));
  }

  const totalImp = importances.reduce((a, b) => a + b, 0) || 1;
  const feature_importance = spec.featureNames
    .map((name, idx) => ({
      raw_feature: name,
      feature: formatFeatureName(name),
      importance: Math.round((importances[idx] / totalImp) * 100000) / 100000,
    }))
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 12);

  // Held-out test predictions for RF
  const rf_cnt_probs = X_test_rf.map((x) => {
    let sum = 0;
    for (const t of rfTrees) sum += predictTree(t, x);
    return sum / rfTrees.length;
  });
  const rf_preds = rf_cnt_probs.map((p) => (p >= 0.5 ? 1 : 0));

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (let i = 0; i < y_test.length; i++) {
    if (y_test[i] === 1 && rf_preds[i] === 1) tp++;
    else if (y_test[i] === 0 && rf_preds[i] === 1) fp++;
    else if (y_test[i] === 1 && rf_preds[i] === 0) fn++;
    else tn++;
  }

  const rfAccuracy = (tp + tn) / (y_test.length || 1);
  const rfPrecision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const rfRecall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const rfF1 = rfPrecision + rfRecall > 0 ? (2 * rfPrecision * rfRecall) / (rfPrecision + rfRecall) : 0;
  const rfRocAuc = computeRocAuc(y_test, rf_cnt_probs);

  const genPrec = tn + fn > 0 ? tn / (tn + fn) : 0;
  const genRec = tn + fp > 0 ? tn / (tn + fp) : 0;
  const genF1 = genPrec + genRec > 0 ? (2 * genPrec * genRec) / (genPrec + genRec) : 0;
  const cntSupport = tp + fn;
  const genSupport = tn + fp;

  // Isolation Forest training (unsupervised, standardized numericals)
  const X_train_iso = transformRows(trainRows, spec, true);
  const X_test_iso = transformRows(testRows, spec, true);
  const isoSubsampleSize = Math.min(256, X_train_iso.length);
  const heightLimit = Math.ceil(Math.log2(isoSubsampleSize || 2));
  const isoTrees: IsoNode[] = [];
  const nEstimatorsIso = 100;

  for (let t = 0; t < nEstimatorsIso; t++) {
    const subIdx: number[] = [];
    for (let i = 0; i < isoSubsampleSize; i++) {
      subIdx.push(Math.floor(rng() * X_train_iso.length));
    }
    isoTrees.push(buildIsoTree(X_train_iso, subIdx, heightLimit, rng));
  }

  const isoScores = X_test_iso.map((x) => isoDecisionScore(isoTrees, x, isoSubsampleSize));
  const isoPreds = isoScores.map((s) => (s < 0 ? -1 : 1));
  const isoFlags = isoPreds.map((p) => (p === -1 ? 1 : 0));

  let isoTp = 0;
  let isoFp = 0;
  let isoFn = 0;
  let isoTn = 0;
  for (let i = 0; i < y_test.length; i++) {
    if (y_test[i] === 1 && isoFlags[i] === 1) isoTp++;
    else if (y_test[i] === 0 && isoFlags[i] === 1) isoFp++;
    else if (y_test[i] === 1 && isoFlags[i] === 0) isoFn++;
    else isoTn++;
  }
  const isoAccuracy = (isoTp + isoTn) / (y_test.length || 1);
  const isoPrecision = isoTp + isoFp > 0 ? isoTp / (isoTp + isoFp) : 0;
  const isoRecall = isoTp + isoFn > 0 ? isoTp / (isoTp + isoFn) : 0;
  const isoF1 = isoPrecision + isoRecall > 0 ? (2 * isoPrecision * isoRecall) / (isoPrecision + isoRecall) : 0;

  const anomalyCount = isoPreds.filter((p) => p === -1).length;
  const normalCount = isoPreds.filter((p) => p === 1).length;

  let minScore = Math.min(...isoScores);
  let maxScore = Math.max(...isoScores);
  if (minScore === maxScore) {
    minScore -= 0.05;
    maxScore += 0.05;
  }
  const scoreStep = (maxScore - minScore) / 10;
  const scoreLabels: string[] = [];
  const anomHist = new Array<number>(10).fill(0);
  const normHist = new Array<number>(10).fill(0);
  for (let b = 0; b < 10; b++) {
    scoreLabels.push(`${(minScore + b * scoreStep).toFixed(3)} to ${(minScore + (b + 1) * scoreStep).toFixed(3)}`);
  }
  isoScores.forEach((s, i) => {
    let idx = Math.floor((s - minScore) / scoreStep);
    if (idx >= 10) idx = 9;
    if (idx < 0) idx = 0;
    if (isoPreds[i] === -1) anomHist[idx]++;
    else normHist[idx]++;
  });

  const trainedAt = new Date().toISOString();
  const evaluationPayload: Record<string, unknown> = {
    dataset_name: datasetName,
    trained_at: trainedAt,
    evaluation_scope: 'Held-Out Test Set (20% Stratified Split)',
    split: {
      total_records: labeled.length,
      train_rows: trainRows.length,
      test_rows: testRows.length,
      test_size_ratio: 0.2,
      random_state: 42,
      stratified: true,
      test_class_support: {
        Counterfeit: cntSupport,
        Genuine: genSupport,
      },
    },
    random_forest: {
      config: {
        n_estimators: nEstimatorsRf,
        random_state: 42,
        class_weight: 'balanced',
        min_samples_leaf: 2,
        excluded_features: ['product_id', 'authenticity_label'],
      },
      metrics: {
        accuracy: round4(rfAccuracy),
        precision: round4(rfPrecision),
        recall: round4(rfRecall),
        f1_score: round4(rfF1),
        roc_auc: round4(rfRocAuc),
      },
      confusion_matrix: {
        labels: ['Counterfeit', 'Genuine'],
        matrix: [
          [tp, fn],
          [fp, tn],
        ],
        true_counterfeit_pred_counterfeit: tp,
        true_counterfeit_pred_genuine: fn,
        true_genuine_pred_counterfeit: fp,
        true_genuine_pred_genuine: tn,
      },
      classification_report: {
        Counterfeit: {
          precision: round4(rfPrecision),
          recall: round4(rfRecall),
          f1_score: round4(rfF1),
          support: cntSupport,
        },
        Genuine: {
          precision: round4(genPrec),
          recall: round4(genRec),
          f1_score: round4(genF1),
          support: genSupport,
        },
        'macro avg': {
          precision: round4((rfPrecision + genPrec) / 2),
          recall: round4((rfRecall + genRec) / 2),
          f1_score: round4((rfF1 + genF1) / 2),
          support: testRows.length,
        },
        'weighted avg': {
          precision: round4((rfPrecision * cntSupport + genPrec * genSupport) / (testRows.length || 1)),
          recall: round4((rfRecall * cntSupport + genRec * genSupport) / (testRows.length || 1)),
          f1_score: round4((rfF1 * cntSupport + genF1 * genSupport) / (testRows.length || 1)),
          support: testRows.length,
        },
      },
      feature_importance,
    },
    isolation_forest: {
      config: {
        n_estimators: nEstimatorsIso,
        contamination: 'auto',
        random_state: 42,
        trained_without_labels: true,
      },
      metrics_against_test_labels: {
        accuracy: round4(isoAccuracy),
        precision: round4(isoPrecision),
        recall: round4(isoRecall),
        f1_score: round4(isoF1),
      },
      anomaly_distribution: {
        anomaly_count: anomalyCount,
        normal_count: normalCount,
        anomaly_pct: Math.round((anomalyCount / (testRows.length || 1)) * 10000) / 100,
        normal_pct: Math.round((normalCount / (testRows.length || 1)) * 10000) / 100,
      },
      score_histogram: {
        labels: scoreLabels,
        anomaly: anomHist,
        normal: normHist,
      },
      interpretation_note:
        'Isolation Forest is an unsupervised anomaly detector trained without authenticity_label. An anomaly flag (-1) denotes an unusual attribute combination relative to the training distribution, not definitive proof of counterfeiting.',
    },
    comparison: [
      {
        algorithm: 'Random Forest Classifier (Supervised)',
        accuracy: round4(rfAccuracy),
        precision: round4(rfPrecision),
        recall: round4(rfRecall),
        f1_score: round4(rfF1),
        roc_auc: round4(rfRocAuc),
      },
      {
        algorithm: 'Isolation Forest (Unsupervised Anomaly Flag vs Ground Truth)',
        accuracy: round4(isoAccuracy),
        precision: round4(isoPrecision),
        recall: round4(isoRecall),
        f1_score: round4(isoF1),
        roc_auc: null,
      },
    ],
    reference_stats: {
      seller_rating_median: round3(spec.numMedians.seller_rating),
      packaging_quality_median: round3(spec.numMedians.packaging_quality_score),
      listed_price_median: round3(spec.numMedians.listed_price),
      categories: spec.catVocab.product_category || [],
      brands: spec.catVocab.brand || [],
    },
  };

  const bundle: PersistedTsModels = {
    preprocessor: spec,
    rfTrees,
    isoTrees,
    isoSubsampleSize,
    metadata: evaluationPayload,
  };
  fs.writeFileSync(TS_MODELS_PATH, JSON.stringify(bundle), 'utf8');
  return { evaluation: evaluationPayload, bundle };
}

export function predictRowsTs(rows: ProductRow[], existingBundle?: PersistedTsModels | null) {
  const bundle = existingBundle || loadTsModels();
  if (!bundle) {
    throw new Error('No trained models found. Please upload a labeled CSV and train the models first.');
  }

  const X_rf = transformRows(rows, bundle.preprocessor, false);
  const X_iso = transformRows(rows, bundle.preprocessor, true);
  const refStats = (bundle.metadata.reference_stats || {}) as {
    seller_rating_median?: number;
    packaging_quality_median?: number;
    listed_price_median?: number;
    brands?: string[];
  };

  const results: Record<string, unknown>[] = [];
  const exportRows: ProductRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    let cntSum = 0;
    for (const t of bundle.rfTrees) cntSum += predictTree(t, X_rf[i]);
    const cntProb = cntSum / (bundle.rfTrees.length || 1);
    const genProb = 1 - cntProb;
    const rfPred = cntProb >= 0.5 ? 'Counterfeit' : 'Genuine';
    const topProb = rfPred === 'Genuine' ? genProb : cntProb;

    const isoScore = isoDecisionScore(bundle.isoTrees, X_iso[i], bundle.isoSubsampleSize);
    const isoFlag = isoScore < 0 ? -1 : 1;
    const isoStatus = isoFlag === -1 ? 'Anomaly Detected' : 'Normal Pattern';

    const hasMissing = [...CATEGORICAL_COLUMNS, ...NUMERICAL_COLUMNS].some(
      (col) => r[col] === null || r[col] === undefined || r[col] === ''
    );

    const qr = asInt(r.qr_code_valid);
    const barcode = asInt(r.barcode_valid);
    const mfg = asInt(r.manufacturer_details_match);
    const rating = asNum(r.seller_rating);
    const pkg = asNum(r.packaging_quality_score);
    const price = asNum(r.listed_price);

    const reviewReasons: string[] = [];
    if (cntProb >= 0.35 && cntProb <= 0.65) {
      reviewReasons.push(
        `Borderline Random Forest probability (Counterfeit: ${(cntProb * 100).toFixed(1)}%, Genuine: ${(genProb * 100).toFixed(1)}%)`
      );
    }
    if (rfPred === 'Genuine' && isoFlag === -1) {
      reviewReasons.push(
        'Model disagreement: Random Forest predicted Genuine, but Isolation Forest flagged an anomalous feature pattern'
      );
    }
    const failedChecks: string[] = [];
    if (qr === 0) failedChecks.push('QR indicator = 0');
    if (barcode === 0) failedChecks.push('Barcode indicator = 0');
    if (mfg === 0) failedChecks.push('Manufacturer details match = 0');

    if (rfPred === 'Genuine' && failedChecks.length > 0) {
      reviewReasons.push(
        `Conflicting signals: Random Forest predicted Genuine despite failed recorded indicator(s) (${failedChecks.join(', ')})`
      );
    } else if (
      rfPred === 'Counterfeit' &&
      qr === 1 &&
      barcode === 1 &&
      mfg === 1 &&
      rating !== null &&
      rating >= 4.0 &&
      pkg !== null &&
      pkg >= 7.0
    ) {
      reviewReasons.push(
        'Conflicting signals: Random Forest predicted Counterfeit even though all three recorded verification indicators passed with high seller/packaging scores'
      );
    }
    if (hasMissing) {
      reviewReasons.push('One or more input fields were missing and imputed with training medians/modes');
    }

    const riskStatus =
      reviewReasons.length > 0
        ? 'REQUIRES MANUAL REVIEW'
        : rfPred === 'Counterfeit'
          ? 'COUNTERFEIT'
          : 'GENUINE';

    const evidence: string[] = [
      `Random Forest predicted ${rfPred} (${(topProb * 100).toFixed(1)}% class probability)`,
      isoFlag === -1
        ? `Isolation Forest flagged an unusual attribute combination (anomaly score ${isoScore.toFixed(3)})`
        : `Isolation Forest found no unusual pattern (normal score ${isoScore.toFixed(3)})`,
    ];

    const indNotes: string[] = [];
    if (qr !== null) indNotes.push(`recorded QR indicator=${qr} (${qr === 1 ? 'valid' : 'invalid'})`);
    if (barcode !== null) indNotes.push(`recorded barcode indicator=${barcode} (${barcode === 1 ? 'valid' : 'invalid'})`);
    if (mfg !== null) indNotes.push(`manufacturer match=${mfg} (${mfg === 1 ? 'match' : 'mismatch'})`);
    if (indNotes.length) evidence.push(`Verification fields: ${indNotes.join(', ')}`);

    if (pkg !== null && refStats.packaging_quality_median !== undefined) {
      const rel = pkg < refStats.packaging_quality_median ? 'below' : 'at or above';
      evidence.push(`Packaging quality score (${pkg.toFixed(2)}) is ${rel} training median (${refStats.packaging_quality_median.toFixed(2)})`);
    }
    if (rating !== null && refStats.seller_rating_median !== undefined) {
      const rel = rating < refStats.seller_rating_median ? 'below' : 'at or above';
      evidence.push(`Seller rating (${rating.toFixed(2)}) is ${rel} training median (${refStats.seller_rating_median.toFixed(2)})`);
    }
    if (price !== null && refStats.listed_price_median !== undefined) {
      evidence.push(`Listed price ($${price.toFixed(2)}) compared to training median ($${refStats.listed_price_median.toFixed(2)})`);
    }
    const brandStr = r.brand ? String(r.brand) : '';
    if (brandStr && refStats.brands && !refStats.brands.includes(brandStr)) {
      evidence.push(`Brand '${brandStr}' was unseen during training (handled via OHE ignore encoding)`);
    }

    const record = {
      product_id: String(r.product_id || `ROW-${i + 1}`),
      product_category: r.product_category ? String(r.product_category) : 'Unknown',
      brand: brandStr || 'Unknown',
      listed_price: price,
      seller_rating: rating,
      packaging_quality_score: pkg,
      qr_code_valid: qr,
      barcode_valid: barcode,
      manufacturer_details_match: mfg,
      actual_label: r[TARGET_COLUMN] ? String(r[TARGET_COLUMN]) : null,
      rf_prediction: rfPred,
      rf_probability: round4(topProb),
      genuine_probability: round4(genProb),
      counterfeit_probability: round4(cntProb),
      iso_anomaly_flag: isoFlag,
      iso_anomaly_status: isoStatus,
      iso_anomaly_score: round4(isoScore),
      risk_status: riskStatus,
      manual_review_reasons: reviewReasons,
      evidence_summary: evidence,
    };
    results.push(record);

    exportRows.push({
      ...r,
      rf_prediction: rfPred,
      rf_class_probability: round4(topProb),
      counterfeit_probability: round4(cntProb),
      isolation_forest_flag: isoFlag,
      isolation_forest_status: isoStatus,
      isolation_forest_score: round4(isoScore),
      risk_status: riskStatus,
      evidence_summary: evidence.join(' | '),
    });
  }

  return { results, exportRows };
}

function formatFeatureName(raw: string): string {
  if (raw.startsWith('numerical__')) {
    return raw
      .replace('numerical__', '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  if (raw.startsWith('categorical__product_category_')) {
    return 'Category: ' + raw.replace('categorical__product_category_', '');
  }
  if (raw.startsWith('categorical__brand_')) {
    return 'Brand: ' + raw.replace('categorical__brand_', '');
  }
  return raw;
}

function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

function asNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : null;
}

function asInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

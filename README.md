# Counterfeit Product Detection Using Machine Learning

An interactive, full-stack academic machine learning web application for detecting counterfeit products from structured CSV datasets using **Random Forest** (supervised classification) and **Isolation Forest** (unsupervised anomaly detection).

## Project Structure

```
.
├── app.py                     # Flask REST API server & standalone production entrypoint
├── server.ts                  # Express + Vite bridge on port 3000 (spawns Flask backend)
├── requirements.txt           # Python dependencies (Flask, Pandas, NumPy, Scikit-learn, SciPy, Joblib)
├── package.json               # Node/Vite frontend scripts and dependencies
├── backend/
│   ├── __init__.py
│   ├── csv_processor.py       # CSV schema validation, quality audit, EDA & statistical tests
│   ├── ml_pipeline.py         # Random Forest & Isolation Forest pipelines, evaluation & persistence
│   └── database.py            # SQLite verification history storage & search queries
├── sample_data/
│   ├── counterfeit_product_detection_10000_rows_10_columns.csv   # 10,000-row labeled training CSV
│   └── counterfeit_prediction_sample.csv                         # 120-row unlabeled prediction CSV
├── models/                    # Saved joblib model & preprocessing pipeline artifacts
├── data/                      # SQLite verification_history.db location
└── src/
    ├── App.tsx                # Application state & 7-page workspace router
    ├── index.css              # Tailwind CSS v4 theme & tabular numeral utilities
    ├── types/api.ts           # TypeScript interfaces for API payloads
    ├── lib/api.ts             # Frontend API client
    ├── components/
    │   ├── ChartSetup.ts      # Chart.js registration & shared color palette
    │   ├── Layout.tsx         # Sidebar navigation & breadcrumb header
    │   └── RiskBadge.tsx      # Accessible 3-state risk indicator
    └── pages/
        ├── OverviewPage.tsx
        ├── UploadPage.tsx
        ├── AnalysisPage.tsx
        ├── MlDashboardPage.tsx
        ├── VerifyPage.tsx
        ├── ResultsDashboardPage.tsx
        └── HistoryPage.tsx
```

## Machine Learning Methodology

Reproduces the reference Colab workflow with strict data-leakage prevention:

1. **Feature Selection**: Excludes `product_id` and `authenticity_label` from predictive features. Uses `product_category`, `brand`, `listed_price`, `seller_rating`, `packaging_quality_score`, `qr_code_valid`, `barcode_valid`, and `manufacturer_details_match`.
2. **Stratified Split**: 80:20 train-test split (`random_state=42`, `stratify=y`). All reported metrics are computed strictly on the held-out 20% test set.
3. **Random Forest Classifier**:
   - Preprocessing inside `Pipeline` (`OneHotEncoder(handle_unknown='ignore')` + `SimpleImputer(strategy='median')`).
   - `RandomForestClassifier(n_estimators=250, random_state=42, class_weight='balanced', min_samples_leaf=2)`.
4. **Isolation Forest**:
   - Fitted strictly without `authenticity_label` using `StandardScaler` + `OneHotEncoder(handle_unknown='ignore')`.
   - `IsolationForest(n_estimators=250, contamination='auto', random_state=42)`.
   - Flags statistically unusual attribute combinations (`-1` Anomaly vs `1` Normal); never treated as standalone proof of counterfeiting.
5. **Risk Classification & Manual Review**:
   - `GENUINE` (Green), `COUNTERFEIT` (Red), or `REQUIRES MANUAL REVIEW` (Yellow/Amber).
   - Manual review triggers on borderline probabilities (`0.35–0.65`), Random Forest vs. Isolation Forest disagreement, conflicting recorded QR/barcode/manufacturer indicators, or imputed missing inputs.
   - Outputs are statistical screening results rather than legal proof of authenticity, and QR/barcode indicators represent recorded CSV fields rather than live manufacturer registry verification.

## Installation & Execution

### Option 1: Full-Stack Dev / Preview Server (Port 3000)

```bash
pip install -r requirements.txt
npm install
npm run dev
```

Open `http://localhost:3000`.

### Option 2: Standalone Flask Server

```bash
pip install -r requirements.txt
npm install
npm run build
python3 app.py --port 5000
```

Open `http://localhost:5000`.

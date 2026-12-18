# Mini BI 2.0 — Full-Stack Business Intelligence Platform

**Mini BI 2.0** is a modern, full-stack business intelligence platform combining fast browser-based analytics (IndexedDB + Web Workers) with an Express + SQLite cloud workspace, read-only report sharing, version history, and server-side AI capabilities powered by Gemini Hydrogen.

Upload CSV or Excel files, inspect and repair data quality automatically, generate executive dashboards from templates, track business goals, and converse with a grounded AI Business Analyst.

---

## Visual Overview

![Mini BI Interactive Demo](docs/media/mini-bi-demo.gif)

- **Walkthrough video (MP4):** [docs/media/mini-bi-walkthrough.mp4](docs/media/mini-bi-walkthrough.mp4)

<video src="docs/media/mini-bi-walkthrough.mp4" controls width="100%"></video>

![Dashboard Overview](docs/media/01-dashboard-overview.jpg)

---

## Key Capabilities

### 1. Interactive Report Builder (`Report`)
- **15 visualization types:** KPI card, Column, Stacked Column, Horizontal Bar, Line (with linear/exponential/polynomial trendlines, IQR outlier exclusion, custom trendline color, slope metadata, forecasting, confidence bands, anomaly detection, and seasonality analysis), Combo (bar + line), Scatter, Pie/Donut, Heatmap (matrix & correlation), Treemap, Waterfall, Funnel, Gauge, Table (with conditional formatting), and Slicer.
- **Cross-filtering & Highlight on Click:** Click any data point to filter compatible visuals across the page; manage global and per-page filter chips and relative date presets from the Filter Bar.
- **Drag, resize & auto-layout:** Snap visuals on a 12-column responsive grid with zoom controls and full Undo/Redo support.

### 2. Smart Data Health Center & Cleaning Pipeline (`Data`)
![Data Cleaning](docs/media/02-data-cleaning.jpg)
- **Automated Data Health Audit:** Detects missing values, predominantly empty columns, exact duplicate rows, duplicate IDs, leading/trailing whitespace, inconsistent category casing/spacing, wrong column types, invalid dates, unusual timeline gaps, suspicious negatives, and statistical IQR outliers.
- **Health Score & Preview:** View a 0–100 health score, severity filters (`Critical`, `Warning`, `Info`), and `before → after` previews.
- **Reversible Individual & Batch Fixes:** Apply safe fixes in a single undo point through the replayable cleaning pipeline; destructive deduplication requires explicit confirmation.
- **Virtualized Table:** Smooth scrolling for large datasets with inline column renaming, type conversion, find/replace, column splitting, and missing-value imputation.

### 3. Intelligent Dashboard Generator (`Templates`)
- Analyzes dataset schema to detect semantic roles (`date`, `revenue`, `profit`, `cost`, `quantity`, `inventory`, `category`, `product`, `region`, `customer`, `channel`, `orderId`).
- Ranks **7 business templates**: *Sales Performance*, *Financial Overview*, *Profitability Analysis*, *Inventory Management*, *Customer Analytics*, *Marketing Performance*, and *Business Operations*.
- Lets you confirm/override field mappings and preview every visual before creating a new page or replacing the active page.

### 4. AI Business Analyst 2.0 & Ask Data
- **Conversational AI Business Analyst:** Slide-over drawer powered by server-side `POST /api/analyst` using the Gemini Interactions API (`gemini-4-hydrogen`, `store: false`, structured JSON schema).
- **Grounded in verified math:** Sends only aggregated summaries and locally computed fact packs (never raw dataset rows). Separates verified calculations from estimates, notes active filters, detects insufficient data, suggests recommendations and follow-up questions, and validates optional chart suggestions before offering **Add to Dashboard**.
- **Ask Data Bar & Trend Insights:** Natural-language single-chart builder (`POST /api/ask-data`) and automated trend/seasonality summaries (`POST /api/trend-analysis`).

### 5. Business Metrics & Goals (`Goals`)
- Define targets for Revenue, Profit, Growth, Budget/Cost, Inventory, Customer, or Custom KPIs.
- Supports `higher_is_better` and `lower_is_better` directions, reporting periods (`all`, `month`, `quarter`, `year`), status scoring (`Exceeded`, `On Track`, `At Risk`, `Behind`), variance, MoM/YoY comparisons, and one-click **Pin as Gauge**.

### 6. Data Modeling (`Model`) & Automated Insights (`Insights`)
![Cross Filtering Dark Theme](docs/media/03-cross-filtering.jpg)
![Sales Insights](docs/media/04-sales-insights.jpg)
- Multi-dataset relationships, inner/left/append joins, calculated columns, and custom measures.
- Bilingual local analytical insights (`English` / `Azərbaycanca`) with one-click chart creation.

### 7. Cloud Workspace, Version History, Sharing & Exports
- **SQLite Workspace (`node:sqlite`, WAL mode):** User authentication (`scrypt` salted password hashing + SHA-256 hashed Bearer tokens held in memory), CRUD for datasets and reports, and strict per-user ownership isolation.
- **Automatic Report Version History:** Updating a saved cloud report automatically snapshots the previous version (up to 20 versions per report) with one-click restore via `History`.
- **Storage Durability & Backup:** Displays live SQLite status and provides full `.json` backup export/import.
- **Read-only Share Links:** Expiration and revocation support (`?share=<token>`).
- **Exports:** CSV, XLSX, PNG, PDF, PPTX, and JSON.

---

## Environment Configuration

Copy `.env.example` to `.env` (never commit secrets):

- `GEMINI_API_KEY`: Server-side API key used for `/api/analyst`, `/api/ask-data`, and `/api/trend-analysis`.
- `APP_URL`: Public host URL for links and callbacks.
- `MINI_BI_DB_PATH` *(optional)*: Path to the SQLite database file (defaults to `./data/mini-bi.sqlite`).

---

## Running & Testing

```bash
# Install dependencies
npm install

# Start full-stack dev server on port 3000 (Express + Vite middleware)
npm run dev

# Run unit & integration test suite
npm test -- --run

# Production build & start
npm run build
npm start
```

---

## API Endpoints

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- **Datasets:** `GET /api/datasets`, `POST /api/datasets`, `GET /api/datasets/:id`, `DELETE /api/datasets/:id`
- **Reports & Versions:** `GET /api/reports`, `POST /api/reports`, `GET /api/reports/:id`, `DELETE /api/reports/:id`, `GET /api/reports/:id/versions`, `POST /api/reports/:id/versions/:versionId/restore`
- **Workspace Status:** `GET /api/workspace/status`
- **Sharing:** `GET /api/reports/:id/shares`, `POST /api/reports/:id/share`, `DELETE /api/shares/:token`, `GET /api/shared/:token`
- **AI (Server-Side Only):** `POST /api/analyst`, `POST /api/ask-data`, `POST /api/trend-analysis`

---

## Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React
- **Backend:** Express.js (`server.ts`), SQLite (`node:sqlite`), `@google/genai` (Gemini Hydrogen via Interactions API)
- **Data Processing & Persistence:** IndexedDB (`idb`), Web Workers, PapaParse, SheetJS (`xlsx`), ExcelJS, jsPDF, PptxGenJS, `html-to-image`
- **Testing:** Vitest

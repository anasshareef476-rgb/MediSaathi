# RxSentinel — Complete Competition Deliverables & Architecture

## 1. Project Name & Tagline
- **Name:** **RxSentinel**
- **Tagline:** *"Predict. Prevent. Protect. — Zero-Stockout Intelligence for Last-Mile Healthcare."*

---

## 2. Problem Statement & Proposed Solution
### Problem Statement
Rural Primary Health Centres (PHCs), Community Hospitals, and Tribal Sub-Centres frequently suffer from preventable stockouts of life-saving medicines (such as Oxytocin, Antimalarials, ORS + Zinc, and Insulin) while nearby district hubs or block hospitals simultaneously hold surplus or near-expiry batches. Conventional inventory tools only record stock *after* it is dispensed, forcing reactive emergency procurement at higher cost and risking patient lives.

### Proposed Solution
RxSentinel replaces reactive stock tracking with an interconnected **predictive supply ecosystem**:
- **PREDICT:** Forecasts facility-level medicine demand 21–30 days ahead using historical dispensing, seasonality, and verified community health worker signals.
- **PREVENT:** Triggers explainable early-warning alerts and recommends exact reorder quantities/timelines or FEFO inter-facility transfers before stock hits critical thresholds.
- **PROTECT:** Enables district authorities to stress-test supply shocks via a Digital Twin simulator and coordinate low-bandwidth, offline-first last-mile clinics.

---

## 3. System Architecture
```
+-------------------------------------------------------------------+
|                   Last-Mile & District Clients                    |
|   React 18 + TypeScript + Tailwind CSS (Offline-First Queue)      |
|   Roles: Facility Admin | Inventory Mgr | District | Coordinator  |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST (JWT Bearer)
+---------------------------------v---------------------------------+
|                     FastAPI Application Layer                     |
|  - Auth & RBAC (bcrypt + HS256 JWT)                               |
|  - /api/predictions, /api/simulator/what-if                       |
|  - /api/redistribution/*, /api/community-reports/*                |
|  - /api/sync/offline-batch (2G/Offline reconciliation)            |
+----------------+--------------------------------+-----------------+
                 |                                |
+----------------v----------------+  +------------v-----------------+
|   AI / ML & Optimization Core   |  |   Relational Persistence       |
|  - Scikit-learn GBR Forecaster  |  |  - PostgreSQL (Prod)         |
|  - Explainable Risk Engine      |  |  - SQLite (Zero-config Demo) |
|  - Haversine + FEFO Optimizer   |  |  - AuditLog, Batches, Users  |
|  - Digital Twin Simulator       |  +------------------------------+
+---------------------------------+
```

### Implemented vs. Proposed Future Enhancements
| Capability | Implemented in Prototype | Proposed Future Enhancement |
|---|---|---|
| Demand Forecasting | Scikit-learn `GradientBoostingRegressor` with cyclical + rolling + outbreak features | Multi-horizon Temporal Fusion Transformer / Prophet ensemble |
| Explainable AI | 4-factor deterministic risk decomposition + natural-language action summary | LLM-generated multilingual clinical briefings via Bedrock/OpenAI |
| Redistribution | Haversine distance + FEFO expiry + cold-chain + transport feasibility optimizer | Real-time road-network routing (OSRM/Google Maps) + GPS fleet tracking |
| Last-Mile Offline | Browser `localStorage` offline queue + `/api/sync/offline-batch` endpoint | Full Service Worker + IndexedDB PWA + SMS/USSD fallback gateway |
| External Data | Synthetic district dataset + Community Intelligence field reports | Integration with national eVIN/HMIS & meteorological APIs via adapters |

---

## 4. End-to-End User Workflows
1. **PHC Worker / Inventory Manager:** Logs daily dispensed units in *Quick Stock* (even offline in 2G mode). Upon reconnect, clicks *Sync Queued* to push batch updates.
2. **Community Health Worker (ASHA):** Submits a *Field Intel* report (e.g., febrile cluster or road blockage).
3. **District Authority:** Reviews and clicks *Verify Field Signal*, immediately elevating outbreak risk in the ML forecaster, then inspects the *Early Warning* queue and *Explainable AI* breakdown.
4. **Supply Chain Coordinator:** Opens *Geo & Redistribution*, views the district topology map, and clicks *Approve & Dispatch* on a FEFO-prioritized transfer from a surplus hospital to the at-risk PHC—updating both facilities' live stock immediately.
5. **Authority Stress-Testing:** Uses *Digital Twin* sliders to simulate a 5-day delivery delay + 1.8x outbreak surge and receives concrete pre-positioning guidance.

---

## 5. Database Schema & API Design
### Core Tables (`backend/app/models.py`)
- `facilities`: geo-coordinates, type, population served, `cold_chain_capable`, `transport_available`, `connectivity_tier`.
- `medicines`: `criticality_tier`, `requires_cold_chain`, `reorder_lead_time_days`, `seasonal_profile`.
- `inventory_batches`: batch-level quantity, `expiry_date`, `reserved_quantity` (supports FEFO).
- `consumption_records`: daily `quantity_dispensed`, `patient_visits`, `outbreak_signal_index`.
- `community_reports`: field signals with `severity`, `report_type`, `verified` flag.
- `redistribution_orders`: source/destination facilities, quantity, `distance_km`, `expiry_risk_saved`, `estimated_savings_usd`, `status`.
- `audit_logs`: immutable security trail for logins, stock changes, verifications, and dispatches.

### Key API Endpoints (`backend/app/main.py`)
- `POST /api/auth/login` & `GET /api/auth/me`
- `GET /api/dashboard/summary`
- `GET /api/predictions`
- `POST /api/simulator/what-if`
- `GET /api/redistribution/recommendations` & `POST /api/redistribution/orders`
- `GET /api/community-reports`, `POST /api/community-reports`, `PATCH /api/community-reports/{id}/verify`
- `POST /api/inventory/adjust` & `POST /api/sync/offline-batch`

---

## 6. AI/ML Model Selection & Prediction Methodology
- **Model:** `GradientBoostingRegressor` (60 estimators, depth 3, learning rate 0.08) chosen for fast CPU inference (<50ms per series), robustness to non-linear seasonal + outbreak interactions, and zero GPU dependency.
- **Features:** Cyclical day-of-week (`sin`/`cos`), cyclical day-of-year (`sin`/`cos`), 7-day & 14-day rolling means, patient visit volume, and outbreak signal index boosted by verified community reports.
- **Explainability:** Risk (0–100) is transparently decomposed into Lead-Time Coverage Gap (0–50), Demand Velocity (0–22), Outbreak/Field Signal (0–18), and Expiry Pressure (0–10).

---

## 7. Security & Testing Strategy
- **Security:** `bcrypt` password hashing, HS256 JWT tokens, strict RBAC (`require_roles` dependency), Pydantic v2 input validation, FEFO stock-deduction guards against negative inventory, and `AuditLog` tracking.
- **Testing:** Automated `pytest` suite (`backend/tests/test_api.py`) covering health checks, Haversine math, JWT auth & RBAC 401/403 enforcement, ML prediction & explainability structure, Digital Twin simulation, redistribution execution, and offline batch sync.

---

## 8. Deployment Instructions (AWS / Docker Ready)
1. Provision PostgreSQL RDS and set `DATABASE_URL=postgresql://user:pass@host:5432/rxsentinel` and `RXSENTINEL_SECRET_KEY`.
2. Deploy FastAPI backend on AWS ECS Fargate / App Runner behind ALB (TLS 1.3).
3. Build frontend (`npm run build`) and serve static assets via AWS S3 + CloudFront CDN for low-latency rural edge caching.

---

## 9. Compelling Judge Demonstration Scenario (3-Minute Script)
1. **Login as District Authority (`district` / `demo123`)**: Show the *Early Warning* queue—Kalyanpur PHC's **Oxytocin 10 IU** has only ~3.2 days of stock left vs. a 6-day supplier lead time.
2. **Inspect Explainable AI**: Click Oxytocin to show the 21-day ML forecast band and 4-factor risk breakdown.
3. **Verify Community Signal**: Switch to *Field Intel* and verify the pending nurse report about the highway bridge delay. Watch the risk score react.
4. **Execute Smart Redistribution**: Open *Geo & Redistribution*, inspect the District Map, and click *Approve & Dispatch* on a transfer from Nandipur District Hub / Rampur Hospital (including an expiring-soon FEFO batch).
5. **Run Digital Twin**: Open *Digital Twin*, simulate a +5 day delay & 1.8x outbreak surge, and show the mitigation plan.
6. **Demonstrate Offline-First**: Toggle *Offline / 2G Mode*, log a clinic stock update in *Quick Stock*, toggle back Online, and click *Sync Queued*.

---

## 10. Measurable Impact Framework (Pilot Evaluation Metrics)
*Note: Because this is a pre-deployment prototype, no real-world clinical outcomes are claimed. During a district pilot, impact would be measured against baseline using:*
1. **Stockout Incidence Rate:** % reduction in essential-medicine stockout days per facility per quarter.
2. **Mean Lead-Time Buffer:** Average days of advance warning before stock reaches zero.
3. **Expiry Wastage Reduction:** % of near-expiry units successfully redistributed via FEFO before expiration.
4. **Emergency Procurement Cost Avoidance:** Dollar savings from planned redistribution vs. ad-hoc emergency spot purchases.
5. **Offline Sync Reliability:** % of rural facility transactions captured offline and reconciled without data loss.

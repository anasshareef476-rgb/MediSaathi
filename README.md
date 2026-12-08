# MediSaathi
### *Predict. Prevent. Protect. — Zero-Stockout Intelligence for Last-Mile Healthcare*

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-05B084?style=flat-square)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript-05B084?style=flat-square)](https://react.dev/)
[![Scikit-Learn](https://img.shields.io/badge/ML-Scikit--Learn-05B084?style=flat-square)](https://scikit-learn.org/)
[![Leaflet](https://img.shields.io/badge/Map-Leaflet%20OpenStreetMap-05B084?style=flat-square)](https://leafletjs.com/)

![MediSaathi Dashboard](docs/medisaathi-dashboard.svg)

**MediSaathi** is an AI-powered, offline-first healthcare supply chain intelligence platform built to prevent essential medicine stockouts before they happen across Indian Primary Health Centres (PHCs), Community Hospitals, District Hubs, and Rural Sub-Centres.

---

## Key Capabilities

1. **Predictive Medicine Intelligence (21-Day ML Forecasting)**
   - Uses `GradientBoostingRegressor` trained on historical dispensing, cyclical calendar features, rolling 7/14-day consumption windows, patient visits, and verified community health worker signals.
2. **Explainable AI Risk Breakdown**
   - Decomposes every 0–100 risk score into 4 transparent drivers: *Lead-Time Coverage Gap*, *Demand Velocity & Seasonality*, *Outbreak & Field Intelligence*, and *Expiry & Cold-Chain Pressure*.
3. **Interactive India Redistribution Map (Leaflet + OpenStreetMap)**
   - Covers 9 major Indian cities (**Delhi, Mumbai, Jaipur, Ranchi, Hyderabad, Bengaluru, Chennai, Assam/Guwahati, Kochi**) plus **+ Add Location** (with live Indian city geocoding) and **+ Add Medicine**.
   - Supports medicine-specific filtering, city-to-city FEFO (First-Expired, First-Out) redistribution, and 1-click **Approve & dispatch** with savings in **INR (`₹`)**.
4. **Supply Chain Digital Twin (What-If Simulator)**
   - Stress-tests supplier delivery delays (`0–12 days`) and outbreak demand multipliers (`1x–3x`) with real-time 30-day stock depletion trajectories.
5. **Last-Mile Offline / 2G Sync & Community Intelligence**
   - Offline-first `localStorage` queue for clinic dispensing & frontline ASHA/nurse field reports with batch sync (`/api/sync/offline-batch`), Light/Dark liquid-glass UI (`#05B084` & `#F1EDEA`), and 1-click **Reset**.

---

## Indian Formulary & Network Seeded
- **Medicines:** Paracetamol 650mg (Dolo-650), ORS + Zinc (Electral), Amoxycillin + Clavulanate 625mg (Augmentin), Azithromycin 500mg (Azithral), Artemether-Lumefantrine (Falcigo), Metformin + Glimepiride (Glycomet), Oxytocin 10 IU/ml (Syntocinon), Salbutamol 100mcg Inhaler (Asthalin), Insulin Glargine 100 IU/ml (Basalog).
- **Cities:** Delhi, Mumbai, Jaipur, Ranchi, Hyderabad, Bengaluru, Chennai, Assam (Guwahati), Kochi.

---

## Quick Start (Local Development)

### 1. Backend (FastAPI + Scikit-Learn + SQLAlchemy)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API Swagger docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (React + TypeScript + Vite + Tailwind + Leaflet)
```powershell
cd frontend
npm install
npm run dev
```
Open: `http://localhost:5173`

### 3. Automated Tests
```powershell
cd backend
.\.venv\Scripts\pytest -v
```

---

## Deployment (Render + Vercel)

To view the site go through:https://frontend-pi-taupe-72.vercel.app/
- **Backend on Render:** Root Directory `backend`, Build `pip install -r requirements.txt`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- **Frontend on Vercel:** Root Directory `frontend`, Framework `Vite`, Build `npm run build`, Output `dist`, Env `VITE_API_URL=https://<your-render-service>.onrender.com`.

See [docs/ARCHITECTURE_AND_DELIVERABLES.md](docs/ARCHITECTURE_AND_DELIVERABLES.md) for the full system architecture and competition deliverables.

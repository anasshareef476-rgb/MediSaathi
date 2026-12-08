"""Predictive Medicine Intelligence, Explainable Risk Scoring & Digital Twin Simulator."""
from datetime import date, timedelta
import math
from typing import Dict, List, Optional, Tuple

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor
from sqlalchemy.orm import Session

from ..models import CommunityReport, ConsumptionRecord, Facility, InventoryBatch, Medicine
from ..schemas import (
    ForecastPoint,
    MedicineRiskPrediction,
    RiskFactorContribution,
    WhatIfSimulationRequest,
    WhatIfSimulationResponse,
)

CRITICALITY_WEIGHTS = {
    "critical_life_saving": 1.40,
    "essential": 1.15,
    "standard": 0.90,
}

SEVERITY_BOOST = {
    "low": 0.05,
    "medium": 0.15,
    "high": 0.30,
    "critical": 0.50,
}


def _build_feature_row(
    rec_date: date,
    rolling_7: float,
    rolling_14: float,
    patient_visits: float,
    outbreak_idx: float,
) -> List[float]:
    dow = rec_date.weekday()
    doy = rec_date.timetuple().tm_yday
    return [
        math.sin(2 * math.pi * dow / 7.0),
        math.cos(2 * math.pi * dow / 7.0),
        math.sin(2 * math.pi * doy / 365.0),
        math.cos(2 * math.pi * doy / 365.0),
        rolling_7,
        rolling_14,
        patient_visits,
        outbreak_idx,
    ]


def _get_community_outbreak_boost(
    db: Session, facility_id: int, medicine_id: int, owner_id: Optional[int] = None
) -> Tuple[float, List[str]]:
    """Aggregate verified (and recent unverified) community reports into an outbreak boost."""
    cutoff = date.today() - timedelta(days=14)
    q = db.query(CommunityReport).filter(CommunityReport.facility_id == facility_id)
    if owner_id is not None:
        q = q.filter(CommunityReport.owner_id == owner_id)
    reports = q.all()
    boost = 0.0
    notes: List[str] = []
    for r in reports:
        if r.created_at and r.created_at.date() < cutoff:
            continue
        if r.medicine_id is not None and r.medicine_id != medicine_id:
            continue
        weight = 1.0 if r.verified else 0.45
        val = SEVERITY_BOOST.get(r.severity, 0.1) * weight
        boost += val
        status_label = "Verified" if r.verified else "Unverified"
        notes.append(f"{status_label} {r.report_type.replace('_', ' ')} ({r.severity})")
    return min(boost, 0.85), notes


def _fit_and_forecast(
    records: List[ConsumptionRecord],
    community_boost: float,
    horizon_days: int = 21,
    demand_multiplier: float = 1.0,
) -> Tuple[np.ndarray, float, float]:
    """Train GradientBoostingRegressor on historical consumption and forecast horizon."""
    records_sorted = sorted(records, key=lambda r: r.record_date)
    quantities = np.array([r.quantity_dispensed for r in records_sorted], dtype=float)
    avg_daily = float(np.mean(quantities)) if len(quantities) > 0 else 5.0

    if len(records_sorted) < 14:
        base = max(avg_daily * (1.0 + community_boost) * demand_multiplier, 0.5)
        preds = np.full(horizon_days, base)
        return preds, avg_daily, max(base * 0.18, 0.5)

    X, y = [], []
    for i, rec in enumerate(records_sorted):
        w7 = quantities[max(0, i - 7) : i] if i > 0 else quantities[:1]
        w14 = quantities[max(0, i - 14) : i] if i > 0 else quantities[:1]
        X.append(
            _build_feature_row(
                rec.record_date,
                float(np.mean(w7)),
                float(np.mean(w14)),
                float(rec.patient_visits),
                float(rec.outbreak_signal_index),
            )
        )
        y.append(rec.quantity_dispensed)

    X_arr = np.array(X, dtype=float)
    y_arr = np.array(y, dtype=float)

    model = GradientBoostingRegressor(
        n_estimators=25,
        max_depth=3,
        learning_rate=0.12,
        random_state=42,
    )
    model.fit(X_arr, y_arr)
    residuals = y_arr - model.predict(X_arr)
    residual_std = float(np.std(residuals)) if len(residuals) > 2 else max(avg_daily * 0.15, 0.5)

    # Autoregressive multi-step forecast
    last_date = records_sorted[-1].record_date
    recent_window = list(quantities[-14:])
    last_visits = float(np.mean([r.patient_visits for r in records_sorted[-7:]]))
    last_outbreak = float(np.mean([r.outbreak_signal_index for r in records_sorted[-7:]]))
    effective_outbreak = min(1.0, last_outbreak + community_boost)

    preds: List[float] = []
    for step in range(1, horizon_days + 1):
        f_date = last_date + timedelta(days=step)
        r7 = float(np.mean(recent_window[-7:]))
        r14 = float(np.mean(recent_window[-14:]))
        feat = np.array(
            [_build_feature_row(f_date, r7, r14, last_visits, effective_outbreak)],
            dtype=float,
        )
        raw_pred = float(model.predict(feat)[0])
        # Apply community outbreak & what-if multipliers smoothly
        adjusted = max(0.5, raw_pred * (1.0 + community_boost * 0.45) * demand_multiplier)
        preds.append(adjusted)
        recent_window.append(adjusted)

    return np.array(preds, dtype=float), avg_daily, max(residual_std, 0.5)


def predict_facility_medicine_risk(
    db: Session,
    facility: Facility,
    medicine: Medicine,
    batches: List[InventoryBatch],
    records: List[ConsumptionRecord],
    horizon_days: int = 21,
    owner_id: Optional[int] = None,
) -> MedicineRiskPrediction:
    """Compute full predictive risk, explainability, and reorder recommendation."""
    today = date.today()
    current_stock = sum(max(0, b.quantity - b.reserved_quantity) for b in batches)
    expiring_soon_stock = sum(
        max(0, b.quantity - b.reserved_quantity)
        for b in batches
        if (b.expiry_date - today).days <= 30
    )
    future_expiries = [(b.expiry_date - today).days for b in batches if b.quantity > 0]
    earliest_expiry_days = min(future_expiries) if future_expiries else None

    community_boost, community_notes = _get_community_outbreak_boost(db, facility.id, medicine.id, owner_id=owner_id)
    preds, avg_daily, residual_std = _fit_and_forecast(records, community_boost, horizon_days=horizon_days)
    predicted_daily = float(np.mean(preds[:7]))

    # Simulate days until stockout
    stock_remaining = float(current_stock)
    days_until_stockout = 0.0
    if stock_remaining <= 0:
        days_until_stockout = 0.0
    else:
        for idx in range(60):
            daily = preds[idx] if idx < len(preds) else predicted_daily
            if stock_remaining <= daily:
                days_until_stockout += stock_remaining / max(daily, 0.1)
                stock_remaining = 0.0
                break
            stock_remaining -= daily
            days_until_stockout += 1.0
        if stock_remaining > 0:
            days_until_stockout += stock_remaining / max(predicted_daily, 0.1)
    days_until_stockout = round(min(days_until_stockout, 180.0), 1)

    # Explainable Risk Score Decomposition (0 - 100)
    lead_time = medicine.reorder_lead_time_days
    coverage_ratio = days_until_stockout / max(lead_time + 5.0, 1.0)
    lead_time_risk = max(0.0, min(50.0, (1.0 - min(coverage_ratio, 1.0)) * 50.0))

    demand_ratio = predicted_daily / max(avg_daily, 0.5)
    velocity_risk = max(0.0, min(22.0, (demand_ratio - 0.95) * 35.0))

    outbreak_risk = max(0.0, min(18.0, community_boost * 24.0))

    expiry_ratio = expiring_soon_stock / max(current_stock, 1)
    expiry_risk = max(0.0, min(10.0, expiry_ratio * 10.0))

    raw_risk = lead_time_risk + velocity_risk + outbreak_risk + expiry_risk
    risk_score = round(min(100.0, max(2.0, raw_risk)), 1)

    if risk_score >= 75:
        risk_level = "critical"
    elif risk_score >= 52:
        risk_level = "high"
    elif risk_score >= 28:
        risk_level = "moderate"
    else:
        risk_level = "low"

    # Emergency Priority Score (combines risk, medical criticality, population)
    crit_weight = CRITICALITY_WEIGHTS.get(medicine.criticality_tier, 1.0)
    pop_factor = min(1.25, 0.85 + (facility.population_served / 50000.0))
    emergency_priority_score = round(min(100.0, risk_score * crit_weight * pop_factor * 0.78), 1)

    # Confidence score based on sample size & low residual variance
    sample_factor = min(1.0, len(records) / 45.0)
    cv = residual_std / max(avg_daily, 1.0)
    confidence_score = round(max(0.55, min(0.96, 0.65 + 0.25 * sample_factor - 0.12 * min(cv, 1.0))), 2)

    # Reorder recommendation (cover lead time + 14 day safety stock)
    target_stock = math.ceil((lead_time + 14) * predicted_daily)
    recommended_reorder_qty = max(0, target_stock - current_stock)
    recommended_reorder_by_days = max(0, int(math.floor(days_until_stockout - lead_time - 2)))

    # Build factor contributions normalized to 100%
    total_component = max(lead_time_risk + velocity_risk + outbreak_risk + expiry_risk, 1.0)
    risk_factors = [
        RiskFactorContribution(
            factor="Lead-Time Coverage Gap",
            impact_pct=round((lead_time_risk / total_component) * 100, 1),
            detail=f"{days_until_stockout}d stock vs {lead_time}d supplier lead time",
        ),
        RiskFactorContribution(
            factor="Demand Velocity & Seasonality",
            impact_pct=round((velocity_risk / total_component) * 100, 1),
            detail=f"Predicted {predicted_daily:.1f}/day vs {avg_daily:.1f}/day baseline",
        ),
        RiskFactorContribution(
            factor="Outbreak & Field Intelligence",
            impact_pct=round((outbreak_risk / total_component) * 100, 1),
            detail=", ".join(community_notes) if community_notes else "No active field alerts",
        ),
        RiskFactorContribution(
            factor="Expiry & Cold-Chain Pressure",
            impact_pct=round((expiry_risk / total_component) * 100, 1),
            detail=f"{expiring_soon_stock} {medicine.unit} expiring within 30 days",
        ),
    ]

    if risk_level in ("critical", "high"):
        explanation_summary = (
            f"{medicine.name} at {facility.name} has {days_until_stockout} days of stock left "
            f"(lead time: {lead_time}d). Predicted demand is {predicted_daily:.1f} {medicine.unit}/day. "
            f"Reorder {recommended_reorder_qty} {medicine.unit} within {recommended_reorder_by_days} days "
            f"or trigger inter-facility redistribution."
        )
    else:
        explanation_summary = (
            f"Stock healthy for {days_until_stockout} days at {predicted_daily:.1f} {medicine.unit}/day. "
            f"Next routine replenishment suggested in {recommended_reorder_by_days} days."
        )

    # Build forecast horizon series
    forecast_horizon: List[ForecastPoint] = []
    proj_stock = float(current_stock)
    for idx, pred in enumerate(preds):
        f_date = (today + timedelta(days=idx + 1)).isoformat()
        proj_stock = max(0.0, proj_stock - float(pred))
        margin = 1.64 * residual_std * (1.0 + idx * 0.02)
        forecast_horizon.append(
            ForecastPoint(
                date=f_date,
                predicted_demand=round(float(pred), 2),
                lower_bound=round(max(0.0, float(pred) - margin), 2),
                upper_bound=round(float(pred) + margin, 2),
                projected_stock=round(proj_stock, 1),
            )
        )

    recent_hist = sorted(records, key=lambda r: r.record_date)[-21:]
    historical_demand = [
        {"date": r.record_date.isoformat(), "quantity": round(float(r.quantity_dispensed), 1)}
        for r in recent_hist
    ]

    return MedicineRiskPrediction(
        facility_id=facility.id,
        facility_name=facility.name,
        facility_type=facility.facility_type,
        medicine_id=medicine.id,
        medicine_name=medicine.name,
        criticality_tier=medicine.criticality_tier,
        unit=medicine.unit,
        current_stock=current_stock,
        expiring_soon_stock=expiring_soon_stock,
        earliest_expiry_days=earliest_expiry_days,
        avg_daily_demand=round(avg_daily, 2),
        predicted_daily_demand=round(predicted_daily, 2),
        days_until_stockout=days_until_stockout,
        risk_score=risk_score,
        risk_level=risk_level,
        emergency_priority_score=emergency_priority_score,
        confidence_score=confidence_score,
        recommended_reorder_qty=recommended_reorder_qty,
        recommended_reorder_by_days=recommended_reorder_by_days,
        explanation_summary=explanation_summary,
        risk_factors=risk_factors,
        forecast_horizon=forecast_horizon,
        historical_demand=historical_demand,
    )


def run_what_if_simulation(
    db: Session,
    req: WhatIfSimulationRequest,
    owner_id: Optional[int] = None,
) -> WhatIfSimulationResponse:
    """Digital Twin What-If Simulator for supply delays, demand spikes & transport disruptions."""
    facility = db.query(Facility).filter(Facility.id == req.facility_id).first()
    medicine = db.query(Medicine).filter(Medicine.id == req.medicine_id).first()
    if not facility or not medicine:
        raise ValueError("Facility or Medicine not found")

    bq = db.query(InventoryBatch).filter(
        InventoryBatch.facility_id == facility.id, InventoryBatch.medicine_id == medicine.id
    )
    rq = db.query(ConsumptionRecord).filter(
        ConsumptionRecord.facility_id == facility.id, ConsumptionRecord.medicine_id == medicine.id
    )
    if owner_id is not None:
        bq = bq.filter(InventoryBatch.owner_id == owner_id)
        rq = rq.filter(ConsumptionRecord.owner_id == owner_id)
    batches = bq.all()
    records = rq.all()

    baseline = predict_facility_medicine_risk(
        db, facility, medicine, batches, records, horizon_days=req.horizon_days, owner_id=owner_id
    )
    community_boost, _ = _get_community_outbreak_boost(db, facility.id, medicine.id, owner_id=owner_id)
    sim_preds, _, _ = _fit_and_forecast(
        records,
        community_boost,
        horizon_days=req.horizon_days,
        demand_multiplier=req.outbreak_demand_multiplier,
    )

    # Simulate stock trajectory under shock
    today = date.today()
    current_stock = float(baseline.current_stock)
    effective_delay = req.delivery_delay_days + (4 if req.transport_disrupted else 0)
    lead_time = medicine.reorder_lead_time_days + effective_delay

    # Assume a scheduled replenishment of reorder_qty arrives at lead_time if > 0
    replenishment_qty = max(baseline.recommended_reorder_qty, int(baseline.predicted_daily_demand * 14))
    base_arrival_day = medicine.reorder_lead_time_days
    sim_arrival_day = lead_time

    base_stock = current_stock
    sim_stock = current_stock
    sim_days_to_stockout = 0.0
    stockout_hit = False
    trajectory: List[Dict[str, float | str]] = []

    for day_idx in range(1, req.horizon_days + 1):
        d_str = (today + timedelta(days=day_idx)).isoformat()
        base_d = baseline.forecast_horizon[day_idx - 1].predicted_demand if day_idx - 1 < len(baseline.forecast_horizon) else baseline.predicted_daily_demand
        sim_d = float(sim_preds[day_idx - 1])

        if day_idx == base_arrival_day:
            base_stock += replenishment_qty
        if day_idx == sim_arrival_day:
            sim_stock += replenishment_qty

        base_stock = max(0.0, base_stock - base_d)
        if not stockout_hit:
            if sim_stock <= sim_d:
                sim_days_to_stockout += sim_stock / max(sim_d, 0.1)
                sim_stock = 0.0
                stockout_hit = True
            else:
                sim_stock -= sim_d
                sim_days_to_stockout += 1.0
        else:
            sim_stock = max(0.0, sim_stock - sim_d)

        trajectory.append(
            {
                "day": f"D+{day_idx}",
                "date": d_str,
                "baseline_stock": round(base_stock, 1),
                "simulated_stock": round(sim_stock, 1),
                "simulated_demand": round(sim_d, 1),
            }
        )

    if not stockout_hit:
        sim_days_to_stockout = round(sim_days_to_stockout + sim_stock / max(float(np.mean(sim_preds)), 0.5), 1)
    else:
        sim_days_to_stockout = round(sim_days_to_stockout, 1)

    sim_risk = round(
        min(
            100.0,
            max(
                baseline.risk_score,
                baseline.risk_score + effective_delay * 2.8 + (req.outbreak_demand_multiplier - 1.0) * 28.0,
            ),
        ),
        1,
    )
    shift_days = round(baseline.days_until_stockout - sim_days_to_stockout, 1)

    if sim_risk >= 75:
        mitigation = (
            f"URGENT: Combined shock reduces stock runway to {sim_days_to_stockout} days. "
            f"Pre-position {int(replenishment_qty * req.outbreak_demand_multiplier)} {medicine.unit} via nearby hub "
            f"before day {max(1, int(sim_days_to_stockout) - 2)}."
        )
    else:
        mitigation = (
            f"Buffer holds for {sim_days_to_stockout} days under simulated stress. "
            f"Monitor community reports and maintain safety stock."
        )

    return WhatIfSimulationResponse(
        facility_name=facility.name,
        medicine_name=medicine.name,
        baseline_days_to_stockout=baseline.days_until_stockout,
        simulated_days_to_stockout=sim_days_to_stockout,
        baseline_risk_score=baseline.risk_score,
        simulated_risk_score=sim_risk,
        stockout_date_shift_days=shift_days,
        mitigation_recommendation=mitigation,
        trajectory=trajectory,
    )

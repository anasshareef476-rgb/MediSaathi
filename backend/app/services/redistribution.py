"""Smart Redistribution Network Optimizer (distance, urgency, expiry & transport aware)."""
from datetime import date
import math
from typing import Dict, List, Tuple

from sqlalchemy.orm import Session

from ..models import ConsumptionRecord, Facility, InventoryBatch, Medicine
from ..schemas import MedicineRiskPrediction, RedistributionRecommendationOut
from .forecasting import predict_facility_medicine_risk


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance in kilometers between two coordinates."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lam = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lam / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


_PRED_CACHE: Dict[int | None, List[MedicineRiskPrediction]] = {}


def invalidate_prediction_cache(owner_id: int | None = None) -> None:
    """Clear cached predictions for a user (or all users) after state mutations."""
    if owner_id is None:
        _PRED_CACHE.clear()
    else:
        _PRED_CACHE.pop(owner_id, None)


def compute_all_predictions(db: Session, owner_id: int | None = None) -> List[MedicineRiskPrediction]:
    """Compute risk predictions across all facility-medicine pairs for a user workspace."""
    if owner_id in _PRED_CACHE:
        return _PRED_CACHE[owner_id]

    facilities = db.query(Facility).all()
    medicines = db.query(Medicine).all()
    bq = db.query(InventoryBatch)
    rq = db.query(ConsumptionRecord)
    if owner_id is not None:
        bq = bq.filter(InventoryBatch.owner_id == owner_id)
        rq = rq.filter(ConsumptionRecord.owner_id == owner_id)
    all_batches = bq.all()
    all_records = rq.all()

    batch_map: Dict[Tuple[int, int], List[InventoryBatch]] = {}
    for b in all_batches:
        batch_map.setdefault((b.facility_id, b.medicine_id), []).append(b)

    rec_map: Dict[Tuple[int, int], List[ConsumptionRecord]] = {}
    for r in all_records:
        rec_map.setdefault((r.facility_id, r.medicine_id), []).append(r)

    predictions: List[MedicineRiskPrediction] = []
    for fac in facilities:
        for med in medicines:
            batches = batch_map.get((fac.id, med.id), [])
            records = rec_map.get((fac.id, med.id), [])
            if not batches and not records:
                continue
            predictions.append(
                predict_facility_medicine_risk(db, fac, med, batches, records, owner_id=owner_id)
            )

    predictions.sort(key=lambda p: p.emergency_priority_score, reverse=True)
    _PRED_CACHE[owner_id] = predictions
    return predictions


def generate_redistribution_recommendations(
    db: Session,
    predictions: List[MedicineRiskPrediction] | None = None,
    owner_id: int | None = None,
) -> List[RedistributionRecommendationOut]:
    """Match deficit facilities with nearby surplus or expiry-at-risk facilities."""
    if predictions is None:
        predictions = compute_all_predictions(db, owner_id=owner_id)

    facilities_by_id = {f.id: f for f in db.query(Facility).all()}
    medicines_by_id = {m.id: m for m in db.query(Medicine).all()}
    today = date.today()

    # Group predictions by medicine
    by_med: Dict[int, List[MedicineRiskPrediction]] = {}
    for p in predictions:
        by_med.setdefault(p.medicine_id, []).append(p)

    recommendations: List[RedistributionRecommendationOut] = []

    for med_id, med_preds in by_med.items():
        med = medicines_by_id.get(med_id)
        if not med:
            continue

        # Deficits: high/critical risk or < 10 days stock
        deficits = [
            p for p in med_preds if p.risk_score >= 50.0 or p.days_until_stockout <= med.reorder_lead_time_days + 4
        ]
        # Surpluses: > 22 days stock OR has expiring-soon stock that exceeds 14 days local demand
        surpluses = [
            p for p in med_preds if p.days_until_stockout >= 22.0 or p.expiring_soon_stock > int(p.predicted_daily_demand * 14)
        ]

        # Track remaining transferable stock per surplus facility
        available_surplus: Dict[int, int] = {}
        for s in surpluses:
            safe_reserve = int(math.ceil(s.predicted_daily_demand * 14))
            excess = max(0, s.current_stock - safe_reserve)
            if excess > 0:
                available_surplus[s.facility_id] = excess

        for d in sorted(deficits, key=lambda x: x.emergency_priority_score, reverse=True):
            needed = max(10, int(math.ceil(d.predicted_daily_demand * 10)) - d.current_stock)
            if needed <= 0:
                continue

            to_fac = facilities_by_id.get(d.facility_id)
            if not to_fac:
                continue
            if med.requires_cold_chain and not to_fac.cold_chain_capable:
                continue

            candidates = []
            for s in surpluses:
                if s.facility_id == d.facility_id:
                    continue
                avail = available_surplus.get(s.facility_id, 0)
                if avail < 5:
                    continue
                from_fac = facilities_by_id.get(s.facility_id)
                if not from_fac or not from_fac.transport_available:
                    continue

                dist = haversine_km(from_fac.latitude, from_fac.longitude, to_fac.latitude, to_fac.longitude)
                expiry_bonus = 25.0 if s.expiring_soon_stock > 0 else 0.0
                score = d.emergency_priority_score + expiry_bonus - (dist * 0.35)
                candidates.append((score, dist, s, from_fac, avail))

            if not candidates:
                continue

            candidates.sort(key=lambda c: c[0], reverse=True)
            _, dist, best_s, from_fac, avail = candidates[0]
            transfer_qty = min(needed, avail)
            if transfer_qty < 5:
                continue

            # Pick earliest-expiring batch from source facility (FEFO)
            sbq = db.query(InventoryBatch).filter(
                InventoryBatch.facility_id == from_fac.id,
                InventoryBatch.medicine_id == med_id,
                InventoryBatch.quantity > 0,
            )
            if owner_id is not None:
                sbq = sbq.filter(InventoryBatch.owner_id == owner_id)
            source_batches = sbq.order_by(InventoryBatch.expiry_date.asc()).all()
            chosen_batch = source_batches[0] if source_batches else None
            batch_no = chosen_batch.batch_number if chosen_batch else "BATCH-FEFO"
            expiry_saved = bool(
                chosen_batch and (chosen_batch.expiry_date - today).days <= 45
            )

            # Emergency procurement typically costs ~1.6x unit cost + wastage savings
            savings = round(transfer_qty * med.unit_cost_usd * (1.4 if expiry_saved else 0.65), 2)
            rationale = (
                f"{to_fac.name} faces stockout in {d.days_until_stockout}d. "
                f"{from_fac.name} ({dist} km away) holds {best_s.days_until_stockout}d supply"
                + (" with near-expiry batch prioritized (FEFO)." if expiry_saved else ".")
            )

            available_surplus[from_fac.id] -= transfer_qty
            recommendations.append(
                RedistributionRecommendationOut(
                    from_facility_id=from_fac.id,
                    from_facility_name=from_fac.name,
                    to_facility_id=to_fac.id,
                    to_facility_name=to_fac.name,
                    medicine_id=med_id,
                    medicine_name=med.name,
                    unit=med.unit,
                    batch_number=batch_no,
                    quantity=transfer_qty,
                    distance_km=dist,
                    urgency_score=d.emergency_priority_score,
                    expiry_risk_saved=expiry_saved,
                    estimated_savings_usd=savings,
                    status="recommended",
                    rationale=rationale,
                )
            )

    recommendations.sort(key=lambda r: r.urgency_score, reverse=True)
    return recommendations

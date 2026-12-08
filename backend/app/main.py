"""FastAPI entrypoint for MediSaathi Last-Mile Healthcare Supply Chain Platform."""
from contextlib import asynccontextmanager
from datetime import date, timedelta
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from .config import settings
from .database import Base, SessionLocal, engine, get_db
from .models import (
    AuditLog,
    CommunityReport,
    ConsumptionRecord,
    Facility,
    InventoryBatch,
    Medicine,
    RedistributionOrder,
    User,
)
from .schemas import (
    CommunityReportCreate,
    CommunityReportOut,
    FacilityCreate,
    FacilityOut,
    InventoryAdjustmentRequest,
    LoginRequest,
    MedicineCreate,
    MedicineOut,
    MedicineRiskPrediction,
    OfflineSyncBatchRequest,
    RedistributionActionRequest,
    RedistributionRecommendationOut,
    RedistributionStatusUpdate,
    RegisterRequest,
    TokenResponse,
    UserOut,
    WhatIfSimulationRequest,
    WhatIfSimulationResponse,
)
from .security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from .seed import seed_database, seed_user_workspace
from .services.forecasting import run_what_if_simulation
from .services.redistribution import (
    compute_all_predictions,
    generate_redistribution_recommendations,
    invalidate_prediction_cache,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="MediSaathi API",
    version=settings.APP_VERSION,
    description="AI-powered predictive medicine stockout prevention & smart redistribution platform.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _log_audit(db: Session, username: str, action: str, resource_type: str, resource_id: str = "", details: str = "") -> None:
    db.add(
        AuditLog(
            username=username,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            details=details,
        )
    )


@app.get("/api/health")
def health_check():
    return {"status": "healthy", "service": "MediSaathi API", "version": settings.APP_VERSION}


@app.get("/api/public/overview")
def public_overview(db: Session = Depends(get_db)):
    """Public summary metrics for the landing page."""
    return {
        "facilities_count": db.query(Facility).count(),
        "medicines_count": db.query(Medicine).count(),
    }


# --- Authentication & Registration ---
@app.post("/api/auth/register", response_model=TokenResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(
        (User.username == payload.username) | (User.email == payload.email)
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already exists. Please sign in to restore your workspace.",
        )

    default_fac = db.query(Facility).order_by(Facility.id.asc()).first()
    new_user = User(
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        facility_id=default_fac.id if default_fac else None,
        preferred_language="en",
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Every new user gets a fresh, reset baseline dataset
    seed_user_workspace(db, new_user.id)
    _log_audit(db, new_user.username, "REGISTER", "User", str(new_user.id), f"Role={new_user.role}")
    db.commit()

    token = create_access_token({"sub": new_user.username, "role": new_user.role})
    return TokenResponse(access_token=token, user=UserOut.model_validate(new_user))


@app.post("/api/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username, User.is_active == True).first()  # noqa: E712
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    token = create_access_token({"sub": user.username, "role": user.role})
    _log_audit(db, user.username, "LOGIN", "User", str(user.id), f"Role={user.role}")
    db.commit()
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@app.post("/api/workspace/reset")
def reset_workspace(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Reset workspace data, removing newly added cities/medicines while keeping built-in ones."""
    # Remove current user's working records first
    db.query(RedistributionOrder).filter(RedistributionOrder.owner_id == current_user.id).delete()
    db.query(CommunityReport).filter(CommunityReport.owner_id == current_user.id).delete()
    db.query(InventoryBatch).filter(InventoryBatch.owner_id == current_user.id).delete()
    db.query(ConsumptionRecord).filter(ConsumptionRecord.owner_id == current_user.id).delete()

    # Delete newly added facilities (LOC-*) and any dependent records
    added_facs = db.query(Facility).filter(Facility.code.like("LOC-%")).all()
    for fac in added_facs:
        db.query(InventoryBatch).filter(InventoryBatch.facility_id == fac.id).delete()
        db.query(ConsumptionRecord).filter(ConsumptionRecord.facility_id == fac.id).delete()
        db.query(CommunityReport).filter(CommunityReport.facility_id == fac.id).delete()
        db.query(RedistributionOrder).filter(
            (RedistributionOrder.from_facility_id == fac.id)
            | (RedistributionOrder.to_facility_id == fac.id)
        ).delete()
        db.delete(fac)

    # Delete newly added custom medicines (MED-*-<num>)
    builtin_codes = {
        "MED-DOLO", "MED-ORS", "MED-AMX", "MED-AZI",
        "MED-ACT", "MED-MET", "MED-OXY", "MED-SAL", "MED-INS",
    }
    added_meds = db.query(Medicine).filter(~Medicine.code.in_(builtin_codes)).all()
    for med in added_meds:
        db.query(InventoryBatch).filter(InventoryBatch.medicine_id == med.id).delete()
        db.query(ConsumptionRecord).filter(ConsumptionRecord.medicine_id == med.id).delete()
        db.query(CommunityReport).filter(CommunityReport.medicine_id == med.id).delete()
        db.query(RedistributionOrder).filter(RedistributionOrder.medicine_id == med.id).delete()
        db.delete(med)

    db.commit()
    seed_user_workspace(db, current_user.id)
    invalidate_prediction_cache()
    _log_audit(db, current_user.username, "RESET_WORKSPACE", "Workspace", str(current_user.id))
    db.commit()

    # Pre-warm prediction cache & return fresh baseline in one round trip
    preds = compute_all_predictions(db, owner_id=current_user.id)
    recs = generate_redistribution_recommendations(db, preds, owner_id=current_user.id)
    facs = db.query(Facility).order_by(Facility.id.asc()).all()
    meds = db.query(Medicine).order_by(Medicine.id.asc()).all()
    reps = (
        db.query(CommunityReport)
        .filter(CommunityReport.owner_id == current_user.id)
        .order_by(CommunityReport.created_at.desc())
        .all()
    )
    fac_names = {f.id: f.name for f in facs}
    med_names = {m.id: m.name for m in meds}

    return {
        "status": "reset",
        "message": "Workspace reset to built-in 9 Indian cities & medicines",
        "facilities": [FacilityOut.model_validate(f) for f in facs],
        "medicines": [MedicineOut.model_validate(m) for m in meds],
        "predictions": preds,
        "recommendations": recs,
        "orders": [],
        "reports": [
            CommunityReportOut(
                id=r.id,
                facility_id=r.facility_id,
                facility_name=fac_names.get(r.facility_id),
                medicine_id=r.medicine_id,
                medicine_name=med_names.get(r.medicine_id) if r.medicine_id else None,
                reporter_name=r.reporter_name,
                reporter_role=r.reporter_role,
                report_type=r.report_type,
                severity=r.severity,
                description=r.description,
                verified=r.verified,
                verified_by=r.verified_by,
                created_at=r.created_at,
            )
            for r in reps
        ],
        "summary": {
            "total_monitored_lines": len(preds),
            "critical_alerts": sum(1 for p in preds if p.risk_level == "critical"),
            "high_risk_alerts": sum(1 for p in preds if p.risk_level == "high"),
            "expiring_soon_units": sum(p.expiring_soon_stock for p in preds),
            "redistribution_opportunities": len(recs),
            "potential_savings_usd": round(sum(r.estimated_savings_usd for r in recs), 2),
            "pending_community_reports": sum(1 for r in reps if not r.verified),
            "facilities_count": len(facs),
        },
    }


@app.get("/api/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


# --- Core Reference Data ---
@app.get("/api/facilities", response_model=List[FacilityOut])
def list_facilities(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return db.query(Facility).order_by(Facility.id.asc()).all()


import json
import urllib.parse
import urllib.request

INDIA_GEO_LOOKUP = {
    "kolkata": (22.5726, 88.3639),
    "west bengal": (22.5726, 88.3639),
    "ahmedabad": (23.0225, 72.5714),
    "gujarat": (23.0225, 72.5714),
    "pune": (18.5204, 73.8567),
    "nagpur": (21.1458, 79.0882),
    "patna": (25.5941, 85.1376),
    "bihar": (25.5941, 85.1376),
    "lucknow": (26.8467, 80.9462),
    "uttar pradesh": (26.8467, 80.9462),
    "bhopal": (23.2599, 77.4126),
    "madhya pradesh": (23.2599, 77.4126),
    "chandigarh": (30.7333, 76.7794),
    "punjab": (30.7333, 76.7794),
    "surat": (21.1702, 72.8311),
    "indore": (22.7196, 75.8577),
    "bhubaneswar": (20.2961, 85.8245),
    "odisha": (20.2961, 85.8245),
    "srinagar": (34.0837, 74.7973),
    "jammu": (32.7266, 74.8570),
    "shimla": (31.1048, 77.1734),
    "dehradun": (30.3165, 78.0322),
    "thiruvananthapuram": (8.5241, 76.9366),
    "visakhapatnam": (17.6868, 83.2185),
    "coimbatore": (11.0168, 76.9558),
    "varanasi": (25.3176, 82.9739),
    "guwahati": (26.1445, 91.7362),
    "assam": (26.1445, 91.7362),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "jaipur": (26.9124, 75.7873),
    "ranchi": (23.3441, 85.3096),
    "hyderabad": (17.3850, 78.4867),
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "chennai": (13.0827, 80.2707),
    "kochi": (9.9312, 76.2673),
    "udaipur": (24.5854, 73.7125),
    "jodhpur": (26.2389, 73.0243),
    "mysuru": (12.2958, 76.6394),
    "mysore": (12.2958, 76.6394),
    "madurai": (9.9252, 78.1198),
    "vijayawada": (16.5062, 80.6480),
    "raipur": (21.2514, 81.6296),
    "kanpur": (26.4499, 80.3319),
    "agra": (27.1767, 78.0081),
    "amritsar": (31.6340, 74.8723),
    "ludhiana": (30.9010, 75.8573),
    "vadodara": (22.3072, 73.1812),
    "rajkot": (22.3039, 70.8022),
    "nashik": (19.9975, 73.7898),
    "aurangabad": (19.8762, 75.3433),
    "mangaluru": (12.9141, 74.8560),
    "mangalore": (12.9141, 74.8560),
    "imphal": (24.8170, 93.9368),
    "shillong": (25.5788, 91.8933),
    "gangtok": (27.3314, 88.6138),
    "agartala": (23.8315, 91.2868),
    "itanagar": (27.0844, 93.6053),
    "kohima": (25.6751, 94.1086),
    "aizawl": (23.7271, 92.7176),
    "dispur": (26.1433, 91.7898),
}


def _resolve_india_coords(name: str, district: str, lat: Optional[float], lon: Optional[float]):
    if lat is not None and lon is not None:
        return lat, lon
    combined = f"{name} {district}".lower()
    # Check specific city/town names first (exact word/substring match)
    for key, coords in INDIA_GEO_LOOKUP.items():
        if key in name.lower():
            return coords
    # Live OpenStreetMap Nominatim geocoding for any Indian town/city/district
    try:
        query = urllib.parse.quote(f"{name}, {district}, India")
        url = f"https://nominatim.openstreetmap.org/search?q={query}&format=json&limit=1&countrycodes=in"
        req = urllib.request.Request(url, headers={"User-Agent": "MediSaathi/1.0"})
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            results = json.loads(resp.read().decode())
            if results:
                return round(float(results[0]["lat"]), 4), round(float(results[0]["lon"]), 4)
    except Exception:
        pass
    # Fallback to district/state match if Nominatim unavailable
    for key, coords in INDIA_GEO_LOOKUP.items():
        if key in combined:
            return coords
    return 22.9734, 78.6569


@app.post("/api/facilities", response_model=FacilityOut, status_code=201)
def create_facility(
    payload: FacilityCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    prefix = payload.name.split()[0][:3].upper()
    code = f"LOC-{prefix}-{db.query(Facility).count() + 1}"
    lat, lon = _resolve_india_coords(payload.name, payload.district, payload.latitude, payload.longitude)
    fac = Facility(
        code=code,
        name=payload.name,
        facility_type=payload.facility_type,
        district=payload.district,
        latitude=lat,
        longitude=lon,
        population_served=payload.population_served,
        connectivity_tier="low_bandwidth",
        transport_available=payload.transport_available,
        cold_chain_capable=payload.cold_chain_capable,
        contact_worker=payload.contact_worker,
    )
    db.add(fac)
    db.flush()

    # Seed baseline batches & 20-day consumption for existing medicines in current user's workspace
    today = date.today()
    meds = db.query(Medicine).all()
    for med in meds:
        if med.requires_cold_chain and not fac.cold_chain_capable:
            continue
        db.add(
            InventoryBatch(
                owner_id=current_user.id,
                facility_id=fac.id,
                medicine_id=med.id,
                batch_number=f"{med.code}-{code}-INIT",
                quantity=140,
                reserved_quantity=0,
                expiry_date=today + timedelta(days=180),
                received_at=today,
            )
        )
        for d in range(20, 0, -1):
            db.add(
                ConsumptionRecord(
                    owner_id=current_user.id,
                    facility_id=fac.id,
                    medicine_id=med.id,
                    record_date=today - timedelta(days=d),
                    quantity_dispensed=8.0,
                    patient_visits=20,
                    outbreak_signal_index=0.1,
                )
            )

    _log_audit(db, current_user.username, "CREATE_FACILITY", "Facility", str(fac.id), fac.name)
    db.commit()
    db.refresh(fac)
    invalidate_prediction_cache(current_user.id)
    return fac


@app.get("/api/medicines", response_model=List[MedicineOut])
def list_medicines(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return db.query(Medicine).order_by(Medicine.id.asc()).all()


@app.post("/api/medicines", response_model=MedicineOut, status_code=201)
def create_medicine(
    payload: MedicineCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    code = f"MED-{payload.name[:3].upper()}-{db.query(Medicine).count() + 1}"
    med = Medicine(
        code=code,
        name=payload.name,
        generic_name=payload.generic_name,
        category=payload.category,
        criticality_tier=payload.criticality_tier,
        unit=payload.unit,
        unit_cost_usd=payload.unit_cost_usd,
        requires_cold_chain=payload.requires_cold_chain,
        reorder_lead_time_days=payload.reorder_lead_time_days,
        seasonal_profile="year_round",
    )
    db.add(med)
    db.flush()

    today = date.today()
    facs = db.query(Facility).all()
    for idx, fac in enumerate(facs):
        if med.requires_cold_chain and not fac.cold_chain_capable:
            continue
        qty = max(10, payload.initial_stock // 3) if idx % 3 == 0 else payload.initial_stock
        db.add(
            InventoryBatch(
                owner_id=current_user.id,
                facility_id=fac.id,
                medicine_id=med.id,
                batch_number=f"{code}-{fac.code}-26A",
                quantity=qty,
                reserved_quantity=0,
                expiry_date=today + timedelta(days=190),
                received_at=today,
            )
        )
        for d in range(20, 0, -1):
            db.add(
                ConsumptionRecord(
                    owner_id=current_user.id,
                    facility_id=fac.id,
                    medicine_id=med.id,
                    record_date=today - timedelta(days=d),
                    quantity_dispensed=7.5,
                    patient_visits=18,
                    outbreak_signal_index=0.1,
                )
            )

    _log_audit(db, current_user.username, "CREATE_MEDICINE", "Medicine", str(med.id), med.name)
    db.commit()
    db.refresh(med)
    invalidate_prediction_cache(current_user.id)
    return med


# --- Predictive Medicine Intelligence & Early-Warning Dashboard ---
@app.get("/api/predictions", response_model=List[MedicineRiskPrediction])
def get_predictions(
    facility_id: Optional[int] = Query(default=None),
    risk_level: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    preds = compute_all_predictions(db, owner_id=current_user.id)
    if facility_id is not None:
        preds = [p for p in preds if p.facility_id == facility_id]
    if risk_level is not None:
        preds = [p for p in preds if p.risk_level == risk_level]
    return preds


@app.get("/api/dashboard/summary")
def get_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    preds = compute_all_predictions(db, owner_id=current_user.id)
    recs = generate_redistribution_recommendations(db, preds, owner_id=current_user.id)
    critical_count = sum(1 for p in preds if p.risk_level == "critical")
    high_count = sum(1 for p in preds if p.risk_level == "high")
    expiring_units = sum(p.expiring_soon_stock for p in preds)
    potential_savings = round(sum(r.estimated_savings_usd for r in recs), 2)
    unverified_reports = (
        db.query(CommunityReport)
        .filter(CommunityReport.owner_id == current_user.id, CommunityReport.verified == False)  # noqa: E712
        .count()
    )

    return {
        "total_monitored_lines": len(preds),
        "critical_alerts": critical_count,
        "high_risk_alerts": high_count,
        "expiring_soon_units": expiring_units,
        "redistribution_opportunities": len(recs),
        "potential_savings_usd": potential_savings,
        "pending_community_reports": unverified_reports,
        "facilities_count": db.query(Facility).count(),
    }


# --- Digital Twin / What-If Simulator ---
@app.post("/api/simulator/what-if", response_model=WhatIfSimulationResponse)
def simulate_what_if(
    payload: WhatIfSimulationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return run_what_if_simulation(db, payload, owner_id=current_user.id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


# --- Inventory Adjustments & Offline-First Sync ---
def _apply_inventory_adjustment(db: Session, adj: InventoryAdjustmentRequest, user: User) -> int:
    fac = db.query(Facility).filter(Facility.id == adj.facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == adj.medicine_id).first()
    if not fac or not med:
        raise HTTPException(status_code=404, detail="Facility or medicine not found")

    if adj.delta_quantity >= 0:
        batch_no = adj.batch_number or f"{med.code}-{fac.code}-SYNC"
        exp = adj.expiry_date or (date.today() + timedelta(days=180))
        batch = InventoryBatch(
            owner_id=user.id,
            facility_id=fac.id,
            medicine_id=med.id,
            batch_number=batch_no,
            quantity=adj.delta_quantity,
            reserved_quantity=0,
            expiry_date=exp,
            received_at=date.today(),
        )
        db.add(batch)
    else:
        to_deduct = abs(adj.delta_quantity)
        batches = (
            db.query(InventoryBatch)
            .filter(
                InventoryBatch.owner_id == user.id,
                InventoryBatch.facility_id == fac.id,
                InventoryBatch.medicine_id == med.id,
                InventoryBatch.quantity > 0,
            )
            .order_by(InventoryBatch.expiry_date.asc())
            .all()
        )
        total_avail = sum(b.quantity for b in batches)
        if total_avail < to_deduct:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient stock ({total_avail} {med.unit}) to dispense {to_deduct}",
            )
        remaining = to_deduct
        for b in batches:
            take = min(b.quantity, remaining)
            b.quantity -= take
            remaining -= take
            if remaining == 0:
                break

        today = date.today()
        existing = (
            db.query(ConsumptionRecord)
            .filter(
                ConsumptionRecord.owner_id == user.id,
                ConsumptionRecord.facility_id == fac.id,
                ConsumptionRecord.medicine_id == med.id,
                ConsumptionRecord.record_date == today,
            )
            .first()
        )
        if existing:
            existing.quantity_dispensed += to_deduct
        else:
            db.add(
                ConsumptionRecord(
                    owner_id=user.id,
                    facility_id=fac.id,
                    medicine_id=med.id,
                    record_date=today,
                    quantity_dispensed=float(to_deduct),
                    patient_visits=max(5, int(to_deduct * 2)),
                    outbreak_signal_index=0.1,
                )
            )

    _log_audit(
        db,
        user.username,
        "INVENTORY_ADJUST",
        "InventoryBatch",
        f"{fac.id}:{med.id}",
        f"delta={adj.delta_quantity}; reason={adj.reason}",
    )
    remaining_total = sum(
        b.quantity
        for b in db.query(InventoryBatch)
        .filter(
            InventoryBatch.owner_id == user.id,
            InventoryBatch.facility_id == fac.id,
            InventoryBatch.medicine_id == med.id,
        )
        .all()
    )
    return remaining_total


@app.post("/api/inventory/adjust")
def adjust_inventory(
    payload: InventoryAdjustmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(["facility_admin", "inventory_manager", "supply_coordinator", "district_authority"])
    ),
):
    new_total = _apply_inventory_adjustment(db, payload, current_user)
    db.commit()
    invalidate_prediction_cache(current_user.id)
    return {"status": "updated", "new_stock_quantity": new_total}


@app.post("/api/sync/offline-batch")
def sync_offline_batch(
    payload: OfflineSyncBatchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    synced_adjustments = 0
    synced_reports = 0
    for adj in payload.adjustments:
        _apply_inventory_adjustment(db, adj, current_user)
        synced_adjustments += 1

    for rep in payload.reports:
        db.add(
            CommunityReport(
                owner_id=current_user.id,
                facility_id=rep.facility_id,
                medicine_id=rep.medicine_id,
                reporter_name=rep.reporter_name,
                reporter_role=rep.reporter_role,
                report_type=rep.report_type,
                severity=rep.severity,
                description=rep.description,
                verified=False,
            )
        )
        synced_reports += 1

    _log_audit(
        db,
        current_user.username,
        "OFFLINE_SYNC",
        "SyncBatch",
        details=f"adjustments={synced_adjustments}, reports={synced_reports}",
    )
    db.commit()
    invalidate_prediction_cache(current_user.id)
    return {
        "status": "synced",
        "synced_adjustments": synced_adjustments,
        "synced_reports": synced_reports,
    }


# --- Smart Redistribution Network ---
@app.get("/api/redistribution/recommendations", response_model=List[RedistributionRecommendationOut])
def get_redistribution_recommendations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return generate_redistribution_recommendations(db, owner_id=current_user.id)


@app.get("/api/redistribution/orders", response_model=List[RedistributionRecommendationOut])
def list_redistribution_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    orders = (
        db.query(RedistributionOrder)
        .filter(RedistributionOrder.owner_id == current_user.id)
        .order_by(RedistributionOrder.created_at.desc())
        .all()
    )
    facs = {f.id: f.name for f in db.query(Facility).all()}
    meds = {m.id: m for m in db.query(Medicine).all()}
    result = []
    for o in orders:
        m = meds.get(o.medicine_id)
        result.append(
            RedistributionRecommendationOut(
                id=o.id,
                from_facility_id=o.from_facility_id,
                from_facility_name=facs.get(o.from_facility_id, "Unknown"),
                to_facility_id=o.to_facility_id,
                to_facility_name=facs.get(o.to_facility_id, "Unknown"),
                medicine_id=o.medicine_id,
                medicine_name=m.name if m else "Unknown",
                unit=m.unit if m else "units",
                batch_number=o.batch_number,
                quantity=o.quantity,
                distance_km=o.distance_km,
                urgency_score=o.urgency_score,
                expiry_risk_saved=o.expiry_risk_saved,
                estimated_savings_usd=o.estimated_savings_usd,
                status=o.status,
                rationale=o.rationale,
            )
        )
    return result


@app.post("/api/redistribution/orders", response_model=RedistributionRecommendationOut)
def create_and_approve_redistribution(
    payload: RedistributionActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["supply_coordinator", "district_authority", "facility_admin"])),
):
    if payload.from_facility_id == payload.to_facility_id:
        raise HTTPException(status_code=400, detail="Source and destination facilities must differ")

    _apply_inventory_adjustment(
        db,
        InventoryAdjustmentRequest(
            facility_id=payload.from_facility_id,
            medicine_id=payload.medicine_id,
            delta_quantity=-payload.quantity,
            reason=f"Redistribution dispatch to facility #{payload.to_facility_id}",
        ),
        current_user,
    )
    _apply_inventory_adjustment(
        db,
        InventoryAdjustmentRequest(
            facility_id=payload.to_facility_id,
            medicine_id=payload.medicine_id,
            delta_quantity=payload.quantity,
            batch_number=payload.batch_number,
            reason=f"Redistribution receipt from facility #{payload.from_facility_id}",
        ),
        current_user,
    )

    order = RedistributionOrder(
        owner_id=current_user.id,
        from_facility_id=payload.from_facility_id,
        to_facility_id=payload.to_facility_id,
        medicine_id=payload.medicine_id,
        batch_number=payload.batch_number,
        quantity=payload.quantity,
        distance_km=payload.distance_km,
        urgency_score=payload.urgency_score,
        expiry_risk_saved=payload.expiry_risk_saved,
        estimated_savings_usd=payload.estimated_savings_usd,
        status="completed",
        rationale=payload.rationale,
        created_by=current_user.full_name,
    )
    db.add(order)
    _log_audit(db, current_user.username, "REDISTRIBUTION_DISPATCH", "RedistributionOrder", details=payload.rationale)
    db.commit()
    db.refresh(order)
    invalidate_prediction_cache(current_user.id)

    from_f = db.query(Facility).filter(Facility.id == order.from_facility_id).first()
    to_f = db.query(Facility).filter(Facility.id == order.to_facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == order.medicine_id).first()

    return RedistributionRecommendationOut(
        id=order.id,
        from_facility_id=order.from_facility_id,
        from_facility_name=from_f.name if from_f else "",
        to_facility_id=order.to_facility_id,
        to_facility_name=to_f.name if to_f else "",
        medicine_id=order.medicine_id,
        medicine_name=med.name if med else "",
        unit=med.unit if med else "units",
        batch_number=order.batch_number,
        quantity=order.quantity,
        distance_km=order.distance_km,
        urgency_score=order.urgency_score,
        expiry_risk_saved=order.expiry_risk_saved,
        estimated_savings_usd=order.estimated_savings_usd,
        status=order.status,
        rationale=order.rationale,
    )


@app.patch("/api/redistribution/orders/{order_id}", response_model=dict)
def update_redistribution_status(
    order_id: int,
    payload: RedistributionStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["supply_coordinator", "district_authority"])),
):
    order = (
        db.query(RedistributionOrder)
        .filter(RedistributionOrder.id == order_id, RedistributionOrder.owner_id == current_user.id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Redistribution order not found")
    order.status = payload.status
    _log_audit(db, current_user.username, "REDISTRIBUTION_STATUS", "RedistributionOrder", str(order_id), payload.status)
    db.commit()
    return {"id": order.id, "status": order.status}


# --- Community Intelligence ---
@app.get("/api/community-reports", response_model=List[CommunityReportOut])
def list_community_reports(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    reports = (
        db.query(CommunityReport)
        .filter(CommunityReport.owner_id == current_user.id)
        .order_by(CommunityReport.created_at.desc())
        .all()
    )
    facs = {f.id: f.name for f in db.query(Facility).all()}
    meds = {m.id: m.name for m in db.query(Medicine).all()}
    return [
        CommunityReportOut(
            id=r.id,
            facility_id=r.facility_id,
            facility_name=facs.get(r.facility_id),
            medicine_id=r.medicine_id,
            medicine_name=meds.get(r.medicine_id) if r.medicine_id else None,
            reporter_name=r.reporter_name,
            reporter_role=r.reporter_role,
            report_type=r.report_type,
            severity=r.severity,
            description=r.description,
            verified=r.verified,
            verified_by=r.verified_by,
            created_at=r.created_at,
        )
        for r in reports
    ]


@app.post("/api/community-reports", response_model=CommunityReportOut, status_code=201)
def create_community_report(
    payload: CommunityReportCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fac = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found")
    rep = CommunityReport(
        owner_id=current_user.id,
        facility_id=payload.facility_id,
        medicine_id=payload.medicine_id,
        reporter_name=payload.reporter_name,
        reporter_role=payload.reporter_role,
        report_type=payload.report_type,
        severity=payload.severity,
        description=payload.description,
        verified=False,
    )
    db.add(rep)
    _log_audit(db, current_user.username, "CREATE_REPORT", "CommunityReport", details=payload.report_type)
    db.commit()
    db.refresh(rep)
    invalidate_prediction_cache(current_user.id)
    med = db.query(Medicine).filter(Medicine.id == rep.medicine_id).first() if rep.medicine_id else None
    return CommunityReportOut(
        id=rep.id,
        facility_id=rep.facility_id,
        facility_name=fac.name,
        medicine_id=rep.medicine_id,
        medicine_name=med.name if med else None,
        reporter_name=rep.reporter_name,
        reporter_role=rep.reporter_role,
        report_type=rep.report_type,
        severity=rep.severity,
        description=rep.description,
        verified=rep.verified,
        verified_by=rep.verified_by,
        created_at=rep.created_at,
    )


@app.patch("/api/community-reports/{report_id}/verify", response_model=CommunityReportOut)
def verify_community_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["district_authority", "supply_coordinator", "facility_admin"])),
):
    rep = (
        db.query(CommunityReport)
        .filter(CommunityReport.id == report_id, CommunityReport.owner_id == current_user.id)
        .first()
    )
    if not rep:
        raise HTTPException(status_code=404, detail="Report not found")
    rep.verified = True
    rep.verified_by = current_user.full_name
    _log_audit(db, current_user.username, "VERIFY_REPORT", "CommunityReport", str(report_id))
    db.commit()
    db.refresh(rep)
    invalidate_prediction_cache(current_user.id)
    fac = db.query(Facility).filter(Facility.id == rep.facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == rep.medicine_id).first() if rep.medicine_id else None
    return CommunityReportOut(
        id=rep.id,
        facility_id=rep.facility_id,
        facility_name=fac.name if fac else None,
        medicine_id=rep.medicine_id,
        medicine_name=med.name if med else None,
        reporter_name=rep.reporter_name,
        reporter_role=rep.reporter_role,
        report_type=rep.report_type,
        severity=rep.severity,
        description=rep.description,
        verified=rep.verified,
        verified_by=rep.verified_by,
        created_at=rep.created_at,
    )

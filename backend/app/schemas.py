"""Pydantic v2 request and response schemas with input validation."""
from datetime import date, datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64, pattern="^[a-zA-Z0-9_.-]+$")
    email: str = Field(..., min_length=5, max_length=160)
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=4, max_length=128)
    role: str = Field(
        default="district_authority",
        pattern="^(facility_admin|inventory_manager|district_authority|supply_coordinator)$",
    )


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    role: str
    facility_id: Optional[int]
    preferred_language: str

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class FacilityOut(BaseModel):
    id: int
    code: str
    name: str
    facility_type: str
    district: str
    latitude: float
    longitude: float
    population_served: int
    connectivity_tier: str
    transport_available: bool
    cold_chain_capable: bool
    contact_worker: str

    model_config = {"from_attributes": True}


class FacilityCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    facility_type: str = Field(default="PHC", pattern="^(PHC|Community Hospital|District Hub|Rural Clinic)$")
    district: str = Field(..., min_length=2, max_length=80)
    latitude: Optional[float] = Field(default=None, ge=6.0, le=38.0)
    longitude: Optional[float] = Field(default=None, ge=67.0, le=98.0)
    population_served: int = Field(default=15000, ge=500, le=5000000)
    cold_chain_capable: bool = True
    transport_available: bool = True
    contact_worker: str = Field(default="Medical Officer", max_length=120)


class MedicineOut(BaseModel):
    id: int
    code: str
    name: str
    generic_name: str
    category: str
    criticality_tier: str
    unit: str
    unit_cost_usd: float
    requires_cold_chain: bool
    reorder_lead_time_days: int
    seasonal_profile: str

    model_config = {"from_attributes": True}


class MedicineCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    generic_name: str = Field(..., min_length=2, max_length=160)
    category: str = Field(default="Essential", min_length=2, max_length=80)
    criticality_tier: str = Field(
        default="essential", pattern="^(critical_life_saving|essential|standard)$"
    )
    unit: str = Field(default="strips", min_length=1, max_length=32)
    unit_cost_usd: float = Field(default=1.0, gt=0, le=500)
    requires_cold_chain: bool = False
    reorder_lead_time_days: int = Field(default=5, ge=1, le=30)
    initial_stock: int = Field(default=120, ge=5, le=10000)


class InventoryAdjustmentRequest(BaseModel):
    facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    delta_quantity: int = Field(..., description="Positive for receipt, negative for dispensing")
    batch_number: Optional[str] = Field(default=None, max_length=64)
    expiry_date: Optional[date] = None
    reason: str = Field(default="Routine dispensing", min_length=2, max_length=200)


class OfflineSyncBatchRequest(BaseModel):
    adjustments: List[InventoryAdjustmentRequest] = Field(default_factory=list)
    reports: List["CommunityReportCreate"] = Field(default_factory=list)


class RiskFactorContribution(BaseModel):
    factor: str
    impact_pct: float
    detail: str


class ForecastPoint(BaseModel):
    date: str
    predicted_demand: float
    lower_bound: float
    upper_bound: float
    projected_stock: float


class MedicineRiskPrediction(BaseModel):
    facility_id: int
    facility_name: str
    facility_type: str
    medicine_id: int
    medicine_name: str
    criticality_tier: str
    unit: str
    current_stock: int
    expiring_soon_stock: int
    earliest_expiry_days: Optional[int]
    avg_daily_demand: float
    predicted_daily_demand: float
    days_until_stockout: float
    risk_score: float  # 0 to 100
    risk_level: str  # critical, high, moderate, low
    emergency_priority_score: float
    confidence_score: float  # 0 to 1
    recommended_reorder_qty: int
    recommended_reorder_by_days: int
    explanation_summary: str
    risk_factors: List[RiskFactorContribution]
    forecast_horizon: List[ForecastPoint]
    historical_demand: List[Dict[str, float | str]]


class WhatIfSimulationRequest(BaseModel):
    facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    delivery_delay_days: int = Field(default=0, ge=0, le=30)
    outbreak_demand_multiplier: float = Field(default=1.0, ge=0.5, le=4.0)
    transport_disrupted: bool = False
    horizon_days: int = Field(default=30, ge=7, le=60)


class WhatIfSimulationResponse(BaseModel):
    facility_name: str
    medicine_name: str
    baseline_days_to_stockout: float
    simulated_days_to_stockout: float
    baseline_risk_score: float
    simulated_risk_score: float
    stockout_date_shift_days: float
    mitigation_recommendation: str
    trajectory: List[Dict[str, float | str]]


class RedistributionRecommendationOut(BaseModel):
    id: Optional[int] = None
    from_facility_id: int
    from_facility_name: str
    to_facility_id: int
    to_facility_name: str
    medicine_id: int
    medicine_name: str
    unit: str
    batch_number: str
    quantity: int
    distance_km: float
    urgency_score: float
    expiry_risk_saved: bool
    estimated_savings_usd: float
    status: str
    rationale: str


class RedistributionActionRequest(BaseModel):
    from_facility_id: int = Field(..., gt=0)
    to_facility_id: int = Field(..., gt=0)
    medicine_id: int = Field(..., gt=0)
    batch_number: str = Field(..., min_length=2, max_length=64)
    quantity: int = Field(..., gt=0)
    distance_km: float = Field(..., ge=0)
    urgency_score: float = Field(..., ge=0, le=100)
    expiry_risk_saved: bool = False
    estimated_savings_usd: float = Field(default=0.0, ge=0)
    rationale: str = Field(..., min_length=5, max_length=500)


class RedistributionStatusUpdate(BaseModel):
    status: str = Field(..., pattern="^(approved|in_transit|completed|cancelled)$")


class CommunityReportCreate(BaseModel):
    facility_id: int = Field(..., gt=0)
    medicine_id: Optional[int] = None
    reporter_name: str = Field(..., min_length=2, max_length=120)
    reporter_role: str = Field(default="ASHA / Community Health Worker", max_length=64)
    report_type: str = Field(..., pattern="^(demand_surge|disease_cluster|delivery_delay|cold_chain_issue)$")
    severity: str = Field(..., pattern="^(low|medium|high|critical)$")
    description: str = Field(..., min_length=5, max_length=1000)


class CommunityReportOut(BaseModel):
    id: int
    facility_id: int
    facility_name: Optional[str] = None
    medicine_id: Optional[int]
    medicine_name: Optional[str] = None
    reporter_name: str
    reporter_role: str
    report_type: str
    severity: str
    description: str
    verified: bool
    verified_by: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}

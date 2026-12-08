"""Relational database models for RxSentinel (PostgreSQL & SQLite compatible)."""
from datetime import datetime, date, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from .database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Facility(Base):
    __tablename__ = "facilities"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(32), unique=True, nullable=False, index=True)
    name = Column(String(160), nullable=False)
    facility_type = Column(String(48), nullable=False)  # PHC, Community Hospital, District Hub, Rural Clinic
    district = Column(String(80), nullable=False, index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    population_served = Column(Integer, nullable=False, default=5000)
    connectivity_tier = Column(String(32), nullable=False, default="low_bandwidth")
    transport_available = Column(Boolean, nullable=False, default=True)
    cold_chain_capable = Column(Boolean, nullable=False, default=True)
    contact_worker = Column(String(120), nullable=False, default="Medical Officer")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    batches = relationship("InventoryBatch", back_populates="facility", cascade="all, delete-orphan")
    consumption_records = relationship("ConsumptionRecord", back_populates="facility", cascade="all, delete-orphan")
    reports = relationship("CommunityReport", back_populates="facility", cascade="all, delete-orphan")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    email = Column(String(160), unique=True, nullable=False)
    full_name = Column(String(120), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(48), nullable=False)  # facility_admin, inventory_manager, district_authority, supply_coordinator
    facility_id = Column(Integer, ForeignKey("facilities.id"), nullable=True)
    preferred_language = Column(String(12), nullable=False, default="en")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class Medicine(Base):
    __tablename__ = "medicines"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(32), unique=True, nullable=False, index=True)
    name = Column(String(160), nullable=False)
    generic_name = Column(String(160), nullable=False)
    category = Column(String(80), nullable=False)
    criticality_tier = Column(String(32), nullable=False)  # critical_life_saving, essential, standard
    unit = Column(String(32), nullable=False, default="units")
    unit_cost_usd = Column(Float, nullable=False, default=1.5)
    requires_cold_chain = Column(Boolean, nullable=False, default=False)
    reorder_lead_time_days = Column(Integer, nullable=False, default=5)
    seasonal_profile = Column(String(48), nullable=False, default="year_round")

    batches = relationship("InventoryBatch", back_populates="medicine", cascade="all, delete-orphan")
    consumption_records = relationship("ConsumptionRecord", back_populates="medicine", cascade="all, delete-orphan")


class InventoryBatch(Base):
    __tablename__ = "inventory_batches"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id"), nullable=False, index=True)
    batch_number = Column(String(64), nullable=False, index=True)
    quantity = Column(Integer, nullable=False, default=0)
    reserved_quantity = Column(Integer, nullable=False, default=0)
    expiry_date = Column(Date, nullable=False)
    received_at = Column(Date, nullable=False, default=date.today)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    facility = relationship("Facility", back_populates="batches")
    medicine = relationship("Medicine", back_populates="batches")


class ConsumptionRecord(Base):
    __tablename__ = "consumption_records"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id"), nullable=False, index=True)
    record_date = Column(Date, nullable=False, index=True)
    quantity_dispensed = Column(Float, nullable=False)
    patient_visits = Column(Integer, nullable=False, default=20)
    outbreak_signal_index = Column(Float, nullable=False, default=0.0)  # 0.0 to 1.0

    facility = relationship("Facility", back_populates="consumption_records")
    medicine = relationship("Medicine", back_populates="consumption_records")


class CommunityReport(Base):
    __tablename__ = "community_reports"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id"), nullable=True)
    reporter_name = Column(String(120), nullable=False)
    reporter_role = Column(String(64), nullable=False, default="ASHA / Community Health Worker")
    report_type = Column(String(48), nullable=False)  # demand_surge, disease_cluster, delivery_delay, cold_chain_issue
    severity = Column(String(24), nullable=False, default="medium")  # low, medium, high, critical
    description = Column(Text, nullable=False)
    verified = Column(Boolean, nullable=False, default=False)
    verified_by = Column(String(120), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    facility = relationship("Facility", back_populates="reports")


class RedistributionOrder(Base):
    __tablename__ = "redistribution_orders"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    from_facility_id = Column(Integer, ForeignKey("facilities.id"), nullable=False)
    to_facility_id = Column(Integer, ForeignKey("facilities.id"), nullable=False)
    medicine_id = Column(Integer, ForeignKey("medicines.id"), nullable=False)
    batch_number = Column(String(64), nullable=False)
    quantity = Column(Integer, nullable=False)
    distance_km = Column(Float, nullable=False)
    urgency_score = Column(Float, nullable=False)
    expiry_risk_saved = Column(Boolean, nullable=False, default=False)
    estimated_savings_usd = Column(Float, nullable=False, default=0.0)
    status = Column(String(32), nullable=False, default="recommended")  # recommended, approved, in_transit, completed, cancelled
    rationale = Column(Text, nullable=False)
    created_by = Column(String(120), nullable=False, default="RxSentinel Optimizer")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), nullable=False)
    action = Column(String(80), nullable=False)
    resource_type = Column(String(64), nullable=False)
    resource_id = Column(String(64), nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

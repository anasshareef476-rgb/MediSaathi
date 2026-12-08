"""Realistic synthetic demonstration seed data for MediSaathi (India cities & Indian essential medicines)."""
from datetime import date, timedelta
import math
import random
from sqlalchemy.orm import Session

from .models import (
    CommunityReport,
    ConsumptionRecord,
    Facility,
    InventoryBatch,
    Medicine,
    User,
)
from .security import hash_password


def seed_user_workspace(db: Session, owner_id: int) -> None:
    """Create a fresh, reset baseline dataset (batches, consumption, reports) for a user."""
    facilities = db.query(Facility).order_by(Facility.id.asc()).all()
    medicines = db.query(Medicine).order_by(Medicine.id.asc()).all()
    if not facilities or not medicines:
        return

    rng = random.Random(2026)
    today = date.today()

    base_demand_by_type = {
        "District Hub": 24.0,
        "Community Hospital": 16.0,
        "PHC": 10.0,
        "Rural Clinic": 6.0,
    }

    # Strategic deficits & surpluses across the 9 Indian cities so every medicine has clear redistribution routes
    stock_scenario_days = {
        ("PHC-JAI", "MED-DOLO"): 3.1,   # Jaipur low on Paracetamol (Dolo-650)
        ("RC-RAN", "MED-ORS"): 2.6,     # Ranchi critical on ORS + Zinc (Electral)
        ("PHC-ASM", "MED-OXY"): 3.4,    # Assam critical on Oxytocin
        ("PHC-KOC", "MED-ACT"): 3.8,    # Kochi low on Antimalarial
        ("PHC-JAI", "MED-AMX"): 4.5,    # Jaipur low on Augmentin 625
        ("CH-HYD", "MED-MET"): 5.2,     # Hyderabad watch on Metformin (Glycomet)
        ("RC-RAN", "MED-AZI"): 4.8,     # Ranchi watch on Azithromycin
        ("PHC-ASM", "MED-SAL"): 5.0,    # Assam watch on Asthalin Inhaler
        ("HUB-DEL", "MED-DOLO"): 42.0,  # Delhi surplus
        ("HUB-MUM", "MED-ORS"): 40.0,   # Mumbai surplus
        ("HUB-DEL", "MED-OXY"): 38.0,   # Delhi surplus
        ("CH-BLR", "MED-ACT"): 39.0,    # Bengaluru surplus (with FEFO near-expiry batch)
        ("CH-CHE", "MED-AMX"): 36.0,    # Chennai surplus (with FEFO near-expiry batch)
        ("HUB-MUM", "MED-MET"): 38.0,   # Mumbai surplus
        ("CH-BLR", "MED-AZI"): 35.0,    # Bengaluru surplus
        ("CH-CHE", "MED-SAL"): 37.0,    # Chennai surplus
        ("HUB-MUM", "MED-INS"): 34.0,   # Mumbai surplus
    }

    consumption_rows = []
    batch_rows = []

    for fac in facilities:
        for med in medicines:
            if med.requires_cold_chain and not fac.cold_chain_capable:
                continue

            base_d = base_demand_by_type.get(fac.facility_type, 9.0)
            if med.code in {"MED-DOLO", "MED-ORS"}:
                base_d *= 1.35
            elif med.code == "MED-INS":
                base_d *= 0.65

            is_surge_pair = (fac.code, med.code) in {
                ("PHC-JAI", "MED-DOLO"),
                ("RC-RAN", "MED-ORS"),
                ("PHC-ASM", "MED-OXY"),
                ("PHC-KOC", "MED-ACT"),
            }

            for day_offset in range(45, 0, -1):
                rec_date = today - timedelta(days=day_offset)
                weekly_wave = 1.0 + 0.14 * math.sin(2 * math.pi * rec_date.weekday() / 7.0)
                trend = 1.0 + (0.012 * (45 - day_offset) if is_surge_pair else 0.001 * (45 - day_offset))
                outbreak_idx = 0.42 if (is_surge_pair and day_offset <= 10) else 0.08
                qty = max(1.0, round(base_d * weekly_wave * trend * rng.uniform(0.85, 1.18), 1))
                visits = int(max(10, round(qty * rng.uniform(2.2, 3.5))))
                consumption_rows.append(
                    ConsumptionRecord(
                        owner_id=owner_id,
                        facility_id=fac.id,
                        medicine_id=med.id,
                        record_date=rec_date,
                        quantity_dispensed=qty,
                        patient_visits=visits,
                        outbreak_signal_index=outbreak_idx,
                    )
                )

            days_cover = stock_scenario_days.get((fac.code, med.code), rng.uniform(15.0, 28.0))
            stock_qty = max(6, int(round(base_d * days_cover)))

            if (fac.code, med.code) in {("CH-BLR", "MED-ACT"), ("CH-CHE", "MED-AMX"), ("HUB-MUM", "MED-ORS")}:
                exp_soon_qty = int(stock_qty * 0.45)
                normal_qty = stock_qty - exp_soon_qty
                batch_rows.append(
                    InventoryBatch(
                        owner_id=owner_id,
                        facility_id=fac.id,
                        medicine_id=med.id,
                        batch_number=f"{med.code}-{fac.code}-EXP24",
                        quantity=exp_soon_qty,
                        reserved_quantity=0,
                        expiry_date=today + timedelta(days=24),
                        received_at=today - timedelta(days=150),
                    )
                )
                batch_rows.append(
                    InventoryBatch(
                        owner_id=owner_id,
                        facility_id=fac.id,
                        medicine_id=med.id,
                        batch_number=f"{med.code}-{fac.code}-26B",
                        quantity=normal_qty,
                        reserved_quantity=0,
                        expiry_date=today + timedelta(days=240),
                        received_at=today - timedelta(days=20),
                    )
                )
            else:
                batch_rows.append(
                    InventoryBatch(
                        owner_id=owner_id,
                        facility_id=fac.id,
                        medicine_id=med.id,
                        batch_number=f"{med.code}-{fac.code}-26A",
                        quantity=stock_qty,
                        reserved_quantity=0,
                        expiry_date=today + timedelta(days=190),
                        received_at=today - timedelta(days=30),
                    )
                )

    db.add_all(consumption_rows)
    db.add_all(batch_rows)

    fac_by_code = {f.code: f for f in facilities}
    med_by_code = {m.code: m for m in medicines}

    reports = [
        CommunityReport(
            owner_id=owner_id,
            facility_id=fac_by_code["PHC-JAI"].id,
            medicine_id=med_by_code["MED-DOLO"].id,
            reporter_name="ASHA Meena Kumari",
            reporter_role="Community Health Worker",
            report_type="disease_cluster",
            severity="high",
            description="Seasonal viral fever cluster in Jaipur rural block; Dolo-650 / Paracetamol strips depleting rapidly.",
            verified=True,
            verified_by="Dr. Arvind Mehta",
        ),
        CommunityReport(
            owner_id=owner_id,
            facility_id=fac_by_code["RC-RAN"].id,
            medicine_id=med_by_code["MED-ORS"].id,
            reporter_name="ASHA Kavita Bai",
            reporter_role="Sub-Centre Health Worker",
            report_type="demand_surge",
            severity="critical",
            description="Pediatric dehydration cases rising in Ranchi tribal belt; Electral ORS + Zinc kits critically low.",
            verified=True,
            verified_by="Dr. Priya Nair",
        ),
        CommunityReport(
            owner_id=owner_id,
            facility_id=fac_by_code["PHC-ASM"].id,
            medicine_id=med_by_code["MED-OXY"].id,
            reporter_name="Nurse Sunita Devi",
            reporter_role="PHC Maternity Lead",
            report_type="delivery_delay",
            severity="high",
            description="Brahmaputra valley highway landslide delayed cold-chain van by 3 days; Oxytocin stock critical in Assam.",
            verified=False,
        ),
    ]
    db.add_all(reports)
    db.commit()


def seed_database(db: Session) -> None:
    """Populate 9 major Indian cities, widely used Indian medicines, and demo users."""
    if db.query(Facility).count() > 0:
        return

    facilities = [
        Facility(
            code="HUB-DEL",
            name="Delhi Central Depot",
            facility_type="District Hub",
            district="Delhi NCR",
            latitude=28.6139,
            longitude=77.2090,
            population_served=95000,
            connectivity_tier="broadband",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Dr. Arvind Mehta",
        ),
        Facility(
            code="HUB-MUM",
            name="Mumbai Western Hub",
            facility_type="District Hub",
            district="Maharashtra",
            latitude=19.0760,
            longitude=72.8777,
            population_served=92000,
            connectivity_tier="broadband",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Dr. Sneha Kulkarni",
        ),
        Facility(
            code="PHC-JAI",
            name="Jaipur Rural PHC",
            facility_type="PHC",
            district="Rajasthan",
            latitude=26.9124,
            longitude=75.7873,
            population_served=18500,
            connectivity_tier="offline_first",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Nurse Sunita Devi",
        ),
        Facility(
            code="RC-RAN",
            name="Ranchi Tribal Sub-Centre",
            facility_type="Rural Clinic",
            district="Jharkhand",
            latitude=23.3441,
            longitude=85.3096,
            population_served=9800,
            connectivity_tier="offline_first",
            transport_available=False,
            cold_chain_capable=False,
            contact_worker="ASHA Kavita Bai",
        ),
        Facility(
            code="CH-HYD",
            name="Hyderabad Deccan Hospital",
            facility_type="Community Hospital",
            district="Telangana",
            latitude=17.3850,
            longitude=78.4867,
            population_served=44000,
            connectivity_tier="low_bandwidth",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Dr. Karthik Reddy",
        ),
        Facility(
            code="CH-BLR",
            name="Bengaluru South Hospital",
            facility_type="Community Hospital",
            district="Karnataka",
            latitude=12.9716,
            longitude=77.5946,
            population_served=48000,
            connectivity_tier="broadband",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Dr. Priya Nair",
        ),
        Facility(
            code="CH-CHE",
            name="Chennai Coastal Centre",
            facility_type="Community Hospital",
            district="Tamil Nadu",
            latitude=13.0827,
            longitude=80.2707,
            population_served=41000,
            connectivity_tier="low_bandwidth",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Dr. Arun Subramanian",
        ),
        Facility(
            code="PHC-ASM",
            name="Assam (Guwahati) PHC",
            facility_type="PHC",
            district="Assam",
            latitude=26.1445,
            longitude=91.7362,
            population_served=16400,
            connectivity_tier="offline_first",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Bikash Bora (Pharmacist)",
        ),
        Facility(
            code="PHC-KOC",
            name="Kochi Malabar PHC",
            facility_type="PHC",
            district="Kerala",
            latitude=9.9312,
            longitude=76.2673,
            population_served=15200,
            connectivity_tier="low_bandwidth",
            transport_available=True,
            cold_chain_capable=True,
            contact_worker="Nurse Lakshmi Menon",
        ),
    ]
    db.add_all(facilities)
    db.flush()

    medicines = [
        Medicine(
            code="MED-DOLO",
            name="Paracetamol 650mg (Dolo-650)",
            generic_name="Paracetamol IP",
            category="Fever & Analgesic",
            criticality_tier="critical_life_saving",
            unit="strips",
            unit_cost_usd=0.45,
            requires_cold_chain=False,
            reorder_lead_time_days=4,
            seasonal_profile="monsoon_surge",
        ),
        Medicine(
            code="MED-ORS",
            name="ORS + Zinc (Electral Co-Pack)",
            generic_name="Oral Rehydration Salts IP + Zinc",
            category="Pediatric & Diarrheal",
            criticality_tier="critical_life_saving",
            unit="sachets",
            unit_cost_usd=0.35,
            requires_cold_chain=False,
            reorder_lead_time_days=5,
            seasonal_profile="monsoon_surge",
        ),
        Medicine(
            code="MED-AMX",
            name="Amoxycillin + Clavulanate 625mg (Augmentin)",
            generic_name="Amoxycillin + Clavulanic Acid IP",
            category="Antibiotic",
            criticality_tier="essential",
            unit="strips",
            unit_cost_usd=1.25,
            requires_cold_chain=False,
            reorder_lead_time_days=5,
            seasonal_profile="winter_respiratory",
        ),
        Medicine(
            code="MED-AZI",
            name="Azithromycin 500mg (Azithral)",
            generic_name="Azithromycin IP",
            category="Respiratory Antibiotic",
            criticality_tier="essential",
            unit="strips",
            unit_cost_usd=1.10,
            requires_cold_chain=False,
            reorder_lead_time_days=5,
            seasonal_profile="winter_respiratory",
        ),
        Medicine(
            code="MED-ACT",
            name="Artemether-Lumefantrine (Falcigo Kit)",
            generic_name="Artemether + Lumefantrine IP",
            category="Antimalarial",
            criticality_tier="critical_life_saving",
            unit="blister packs",
            unit_cost_usd=1.40,
            requires_cold_chain=False,
            reorder_lead_time_days=6,
            seasonal_profile="vector_borne",
        ),
        Medicine(
            code="MED-MET",
            name="Metformin 500mg + Glimepiride (Glycomet)",
            generic_name="Metformin + Glimepiride IP",
            category="Diabetes Care",
            criticality_tier="critical_life_saving",
            unit="strips",
            unit_cost_usd=0.80,
            requires_cold_chain=False,
            reorder_lead_time_days=5,
            seasonal_profile="year_round",
        ),
        Medicine(
            code="MED-OXY",
            name="Oxytocin 10 IU/ml (Syntocinon)",
            generic_name="Oxytocin IP",
            category="Maternal Health",
            criticality_tier="critical_life_saving",
            unit="ampoules",
            unit_cost_usd=0.85,
            requires_cold_chain=True,
            reorder_lead_time_days=6,
            seasonal_profile="year_round",
        ),
        Medicine(
            code="MED-SAL",
            name="Salbutamol 100mcg Inhaler (Asthalin)",
            generic_name="Salbutamol IP",
            category="Respiratory",
            criticality_tier="essential",
            unit="inhalers",
            unit_cost_usd=2.10,
            requires_cold_chain=False,
            reorder_lead_time_days=6,
            seasonal_profile="winter_respiratory",
        ),
        Medicine(
            code="MED-INS",
            name="Insulin Glargine 100 IU/ml (Basalog)",
            generic_name="Insulin Glargine IP",
            category="Chronic Endocrine",
            criticality_tier="critical_life_saving",
            unit="vials",
            unit_cost_usd=5.80,
            requires_cold_chain=True,
            reorder_lead_time_days=7,
            seasonal_profile="year_round",
        ),
    ]
    db.add_all(medicines)
    db.flush()

    users = [
        User(
            username="admin",
            email="admin@medisaathi.org",
            full_name="Nurse Sunita Devi",
            hashed_password=hash_password("demo123"),
            role="facility_admin",
            facility_id=facilities[2].id,
            preferred_language="en",
        ),
        User(
            username="inventory",
            email="inventory@medisaathi.org",
            full_name="Bikash Bora",
            hashed_password=hash_password("demo123"),
            role="inventory_manager",
            facility_id=facilities[7].id,
            preferred_language="en",
        ),
        User(
            username="district",
            email="district@medisaathi.org",
            full_name="Dr. Arvind Mehta",
            hashed_password=hash_password("demo123"),
            role="district_authority",
            facility_id=facilities[0].id,
            preferred_language="en",
        ),
        User(
            username="coordinator",
            email="coordinator@medisaathi.org",
            full_name="Dr. Priya Nair",
            hashed_password=hash_password("demo123"),
            role="supply_coordinator",
            facility_id=facilities[5].id,
            preferred_language="en",
        ),
    ]
    db.add_all(users)
    db.commit()

    for u in users:
        seed_user_workspace(db, u.id)

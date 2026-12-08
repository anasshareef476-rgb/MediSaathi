"""Comprehensive unit and integration tests for RxSentinel Backend."""
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure backend package is importable and use isolated test DB
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))
os.environ["DATABASE_URL"] = "sqlite:///./test_rxsentinel.db"

from app.database import engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services.redistribution import haversine_km  # noqa: E402


@pytest.fixture(scope="module")
def client():
    test_db = Path("test_rxsentinel.db")
    if test_db.exists():
        test_db.unlink()
    with TestClient(app) as c:
        yield c
    engine.dispose()
    if test_db.exists():
        test_db.unlink()


def _login(client: TestClient, username: str, password: str = "demo123") -> dict:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_endpoint(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"


def test_haversine_distance():
    dist = haversine_km(23.2599, 77.4126, 23.4100, 77.5200)
    assert 18.0 < dist < 22.0


def test_auth_and_rbac_enforcement(client: TestClient):
    # Unauthenticated request rejected
    res = client.get("/api/predictions")
    assert res.status_code == 401

    # Invalid password rejected
    res_bad = client.post("/api/auth/login", json={"username": "admin", "password": "wrong"})
    assert res_bad.status_code == 401

    # Inventory manager cannot verify community reports (RBAC)
    inv_headers = _login(client, "inventory")
    reports = client.get("/api/community-reports", headers=inv_headers).json()
    assert len(reports) >= 1
    unverified_id = next(r["id"] for r in reports if not r["verified"])
    res_forbidden = client.patch(f"/api/community-reports/{unverified_id}/verify", headers=inv_headers)
    assert res_forbidden.status_code == 403

    # District authority can verify community reports in its own workspace
    dist_headers = _login(client, "district")
    dist_reports = client.get("/api/community-reports", headers=dist_headers).json()
    dist_unverified_id = next(r["id"] for r in dist_reports if not r["verified"])
    res_ok = client.patch(f"/api/community-reports/{dist_unverified_id}/verify", headers=dist_headers)
    assert res_ok.status_code == 200
    assert res_ok.json()["verified"] is True


def test_predictions_and_explainability(client: TestClient):
    headers = _login(client, "district")
    res = client.get("/api/predictions", headers=headers)
    assert res.status_code == 200
    preds = res.json()
    assert len(preds) > 10

    top = preds[0]
    assert 0 <= top["risk_score"] <= 100
    assert 0 <= top["confidence_score"] <= 1
    assert len(top["risk_factors"]) == 4
    assert len(top["forecast_horizon"]) == 21
    assert top["explanation_summary"]


def test_what_if_digital_twin_simulator(client: TestClient):
    headers = _login(client, "coordinator")
    preds = client.get("/api/predictions", headers=headers).json()
    sample = preds[0]

    res = client.post(
        "/api/simulator/what-if",
        headers=headers,
        json={
            "facility_id": sample["facility_id"],
            "medicine_id": sample["medicine_id"],
            "delivery_delay_days": 5,
            "outbreak_demand_multiplier": 1.8,
            "transport_disrupted": True,
            "horizon_days": 30,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["simulated_risk_score"] >= data["baseline_risk_score"]
    assert len(data["trajectory"]) == 30


def test_redistribution_and_offline_sync(client: TestClient):
    headers = _login(client, "coordinator")
    recs = client.get("/api/redistribution/recommendations", headers=headers).json()
    assert len(recs) >= 1
    first = recs[0]

    # Execute redistribution
    res_exec = client.post(
        "/api/redistribution/orders",
        headers=headers,
        json={
            "from_facility_id": first["from_facility_id"],
            "to_facility_id": first["to_facility_id"],
            "medicine_id": first["medicine_id"],
            "batch_number": first["batch_number"],
            "quantity": first["quantity"],
            "distance_km": first["distance_km"],
            "urgency_score": first["urgency_score"],
            "expiry_risk_saved": first["expiry_risk_saved"],
            "estimated_savings_usd": first["estimated_savings_usd"],
            "rationale": first["rationale"],
        },
    )
    assert res_exec.status_code == 200
    assert res_exec.json()["status"] == "completed"

    # Offline batch sync
    res_sync = client.post(
        "/api/sync/offline-batch",
        headers=headers,
        json={
            "adjustments": [
                {
                    "facility_id": first["to_facility_id"],
                    "medicine_id": first["medicine_id"],
                    "delta_quantity": -2,
                    "reason": "Offline clinic dispensing sync",
                }
            ],
            "reports": [
                {
                    "facility_id": first["to_facility_id"],
                    "medicine_id": first["medicine_id"],
                    "reporter_name": "ASHA Offline Worker",
                    "reporter_role": "Community Health Worker",
                    "report_type": "demand_surge",
                    "severity": "medium",
                    "description": "Queued offline report synced upon 2G reconnect.",
                }
            ],
        },
    )
    assert res_sync.status_code == 200
    assert res_sync.json()["synced_adjustments"] == 1
    assert res_sync.json()["synced_reports"] == 1


def test_new_user_reset_and_existing_user_persistence(client: TestClient):
    # Register new user A -> gets fresh baseline workspace (0 executed orders)
    res_reg_a = client.post(
        "/api/auth/register",
        json={
            "username": "newdoc_a",
            "email": "newdoc_a@medisaathi.org",
            "full_name": "Dr. Ananya Rao",
            "password": "password123",
            "role": "district_authority",
        },
    )
    assert res_reg_a.status_code == 201
    headers_a = {"Authorization": f"Bearer {res_reg_a.json()['access_token']}"}
    assert len(client.get("/api/redistribution/orders", headers=headers_a).json()) == 0

    # User A executes a redistribution
    recs_a = client.get("/api/redistribution/recommendations", headers=headers_a).json()
    assert len(recs_a) >= 1
    r0 = recs_a[0]
    res_order = client.post(
        "/api/redistribution/orders",
        headers=headers_a,
        json={
            "from_facility_id": r0["from_facility_id"],
            "to_facility_id": r0["to_facility_id"],
            "medicine_id": r0["medicine_id"],
            "batch_number": r0["batch_number"],
            "quantity": r0["quantity"],
            "distance_km": r0["distance_km"],
            "urgency_score": r0["urgency_score"],
            "expiry_risk_saved": r0["expiry_risk_saved"],
            "estimated_savings_usd": r0["estimated_savings_usd"],
            "rationale": r0["rationale"],
        },
    )
    assert res_order.status_code == 200

    # Register new user B -> gets completely reset workspace (0 executed orders)
    res_reg_b = client.post(
        "/api/auth/register",
        json={
            "username": "newdoc_b",
            "email": "newdoc_b@medisaathi.org",
            "full_name": "Dr. Vikram Singh",
            "password": "password123",
            "role": "district_authority",
        },
    )
    assert res_reg_b.status_code == 201
    headers_b = {"Authorization": f"Bearer {res_reg_b.json()['access_token']}"}
    assert len(client.get("/api/redistribution/orders", headers=headers_b).json()) == 0

    # Existing user A logs back in -> previous worked data (1 order) is preserved!
    headers_a2 = _login(client, "newdoc_a", "password123")
    assert len(client.get("/api/redistribution/orders", headers=headers_a2).json()) == 1

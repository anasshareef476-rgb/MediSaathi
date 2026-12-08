import {
  CommunityReport,
  DashboardSummary,
  Facility,
  Medicine,
  MedicineRiskPrediction,
  RedistributionRecommendation,
  User,
  WhatIfResponse,
} from './types';

const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api`
  : '/api';

export class ApiClient {
  private token: string | null = localStorage.getItem('rxsentinel_token');

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('rxsentinel_token', token);
    } else {
      localStorage.removeItem('rxsentinel_token');
    }
  }

  getToken() {
    return this.token;
  }

  private async request<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });

    if (res.status === 401 && !retried && !path.startsWith('/auth/login')) {
      try {
        await this.login('district', 'demo123');
        return this.request<T>(path, options, true);
      } catch {
        // Fall through to normal error handling
      }
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const detail = errBody?.detail;
      const msg =
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail)
            ? detail.map((d: { msg?: string }) => d.msg || JSON.stringify(d)).join(', ')
            : detail
              ? JSON.stringify(detail)
              : `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return res.json();
  }

  async login(username: string, password: string): Promise<{ access_token: string; user: User }> {
    const data = await this.request<{ access_token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    this.setToken(data.access_token);
    return data;
  }

  async register(payload: {
    username: string;
    email: string;
    full_name: string;
    password: string;
    role: string;
  }): Promise<{ access_token: string; user: User }> {
    const data = await this.request<{ access_token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    this.setToken(data.access_token);
    return data;
  }

  getPublicOverview(): Promise<{ facilities_count: number; medicines_count: number }> {
    return this.request<{ facilities_count: number; medicines_count: number }>('/public/overview');
  }

  getMe(): Promise<User> {
    return this.request<User>('/auth/me');
  }

  resetWorkspace(): Promise<{
    status: string;
    message: string;
    facilities: Facility[];
    medicines: Medicine[];
    predictions: MedicineRiskPrediction[];
    recommendations: RedistributionRecommendation[];
    orders: RedistributionRecommendation[];
    reports: CommunityReport[];
    summary: DashboardSummary;
  }> {
    return this.request('/workspace/reset', {
      method: 'POST',
    });
  }

  getSummary(): Promise<DashboardSummary> {
    return this.request<DashboardSummary>('/dashboard/summary');
  }

  getFacilities(): Promise<Facility[]> {
    return this.request<Facility[]>('/facilities');
  }

  createFacility(payload: {
    name: string;
    facility_type: string;
    district: string;
    latitude?: number;
    longitude?: number;
    population_served?: number;
    cold_chain_capable?: boolean;
    transport_available?: boolean;
    contact_worker?: string;
  }): Promise<Facility> {
    return this.request<Facility>('/facilities', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getMedicines(): Promise<Medicine[]> {
    return this.request<Medicine[]>('/medicines');
  }

  createMedicine(payload: {
    name: string;
    generic_name: string;
    category: string;
    criticality_tier: string;
    unit: string;
    unit_cost_usd?: number;
    requires_cold_chain?: boolean;
    reorder_lead_time_days?: number;
    initial_stock?: number;
  }): Promise<Medicine> {
    return this.request<Medicine>('/medicines', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getPredictions(facilityId?: number): Promise<MedicineRiskPrediction[]> {
    const q = facilityId ? `?facility_id=${facilityId}` : '';
    return this.request<MedicineRiskPrediction[]>(`/predictions${q}`);
  }

  getRedistributionRecommendations(): Promise<RedistributionRecommendation[]> {
    return this.request<RedistributionRecommendation[]>('/redistribution/recommendations');
  }

  getRedistributionOrders(): Promise<RedistributionRecommendation[]> {
    return this.request<RedistributionRecommendation[]>('/redistribution/orders');
  }

  dispatchRedistribution(rec: RedistributionRecommendation): Promise<RedistributionRecommendation> {
    return this.request<RedistributionRecommendation>('/redistribution/orders', {
      method: 'POST',
      body: JSON.stringify({
        from_facility_id: rec.from_facility_id,
        to_facility_id: rec.to_facility_id,
        medicine_id: rec.medicine_id,
        batch_number: rec.batch_number,
        quantity: rec.quantity,
        distance_km: rec.distance_km,
        urgency_score: rec.urgency_score,
        expiry_risk_saved: rec.expiry_risk_saved,
        estimated_savings_usd: rec.estimated_savings_usd,
        rationale: rec.rationale,
      }),
    });
  }

  getCommunityReports(): Promise<CommunityReport[]> {
    return this.request<CommunityReport[]>('/community-reports');
  }

  createCommunityReport(payload: {
    facility_id: number;
    medicine_id?: number | null;
    reporter_name: string;
    reporter_role: string;
    report_type: string;
    severity: string;
    description: string;
  }): Promise<CommunityReport> {
    return this.request<CommunityReport>('/community-reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  verifyCommunityReport(id: number): Promise<CommunityReport> {
    return this.request<CommunityReport>(`/community-reports/${id}/verify`, {
      method: 'PATCH',
    });
  }

  adjustInventory(payload: {
    facility_id: number;
    medicine_id: number;
    delta_quantity: number;
    reason: string;
  }): Promise<{ status: string; new_stock_quantity: number }> {
    return this.request('/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  syncOfflineBatch(payload: {
    adjustments: Record<string, unknown>[];
    reports: Record<string, unknown>[];
  }): Promise<{ status: string; synced_adjustments: number; synced_reports: number }> {
    return this.request('/sync/offline-batch', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  runWhatIf(payload: {
    facility_id: number;
    medicine_id: number;
    delivery_delay_days: number;
    outbreak_demand_multiplier: number;
    transport_disrupted: boolean;
    horizon_days: number;
  }): Promise<WhatIfResponse> {
    return this.request<WhatIfResponse>('/simulator/what-if', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}

export const api = new ApiClient();

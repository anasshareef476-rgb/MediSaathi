export type UserRole =
  | 'facility_admin'
  | 'inventory_manager'
  | 'district_authority'
  | 'supply_coordinator';

export type Language = 'en' | 'hi' | 'es';

export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  facility_id: number | null;
  preferred_language: string;
}

export interface Facility {
  id: number;
  code: string;
  name: string;
  facility_type: string;
  district: string;
  latitude: number;
  longitude: number;
  population_served: number;
  connectivity_tier: string;
  transport_available: boolean;
  cold_chain_capable: boolean;
  contact_worker: string;
}

export interface Medicine {
  id: number;
  code: string;
  name: string;
  generic_name: string;
  category: string;
  criticality_tier: string;
  unit: string;
  unit_cost_usd: number;
  requires_cold_chain: boolean;
  reorder_lead_time_days: number;
  seasonal_profile: string;
}

export interface RiskFactorContribution {
  factor: string;
  impact_pct: number;
  detail: string;
}

export interface ForecastPoint {
  date: string;
  predicted_demand: number;
  lower_bound: number;
  upper_bound: number;
  projected_stock: number;
}

export interface MedicineRiskPrediction {
  facility_id: number;
  facility_name: string;
  facility_type: string;
  medicine_id: number;
  medicine_name: string;
  criticality_tier: string;
  unit: string;
  current_stock: number;
  expiring_soon_stock: number;
  earliest_expiry_days: number | null;
  avg_daily_demand: number;
  predicted_daily_demand: number;
  days_until_stockout: number;
  risk_score: number;
  risk_level: 'critical' | 'high' | 'moderate' | 'low';
  emergency_priority_score: number;
  confidence_score: number;
  recommended_reorder_qty: number;
  recommended_reorder_by_days: number;
  explanation_summary: string;
  risk_factors: RiskFactorContribution[];
  forecast_horizon: ForecastPoint[];
  historical_demand: { date: string; quantity: number }[];
}

export interface RedistributionRecommendation {
  id?: number;
  from_facility_id: number;
  from_facility_name: string;
  to_facility_id: number;
  to_facility_name: string;
  medicine_id: number;
  medicine_name: string;
  unit: string;
  batch_number: string;
  quantity: number;
  distance_km: number;
  urgency_score: number;
  expiry_risk_saved: boolean;
  estimated_savings_usd: number;
  status: string;
  rationale: string;
}

export interface CommunityReport {
  id: number;
  facility_id: number;
  facility_name?: string;
  medicine_id: number | null;
  medicine_name?: string | null;
  reporter_name: string;
  reporter_role: string;
  report_type: string;
  severity: string;
  description: string;
  verified: boolean;
  verified_by: string | null;
  created_at: string;
}

export interface DashboardSummary {
  total_monitored_lines: number;
  critical_alerts: number;
  high_risk_alerts: number;
  expiring_soon_units: number;
  redistribution_opportunities: number;
  potential_savings_usd: number;
  pending_community_reports: number;
  facilities_count: number;
}

export interface WhatIfResponse {
  facility_name: string;
  medicine_name: string;
  baseline_days_to_stockout: number;
  simulated_days_to_stockout: number;
  baseline_risk_score: number;
  simulated_risk_score: number;
  stockout_date_shift_days: number;
  mitigation_recommendation: string;
  trajectory: {
    day: string;
    date: string;
    baseline_stock: number;
    simulated_stock: number;
    simulated_demand: number;
  }[];
}

export interface OfflineQueueItem {
  id: string;
  kind: 'adjustment' | 'report';
  payload: Record<string, unknown>;
  createdAt: string;
}

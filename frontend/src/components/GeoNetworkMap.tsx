import React from 'react';
import { Facility, MedicineRiskPrediction, RedistributionRecommendation } from '../types';

interface Props {
  facilities: Facility[];
  predictions: MedicineRiskPrediction[];
  recommendations: RedistributionRecommendation[];
  selectedFacilityId: number | null;
  onSelectFacility: (id: number | null) => void;
}

export const GeoNetworkMap: React.FC<Props> = ({
  facilities,
  predictions,
  recommendations,
  selectedFacilityId,
  onSelectFacility,
}) => {
  if (facilities.length === 0) return null;

  const lats = facilities.map((f) => f.latitude);
  const lons = facilities.map((f) => f.longitude);
  const minLat = Math.min(...lats) - 0.05;
  const maxLat = Math.max(...lats) + 0.05;
  const minLon = Math.min(...lons) - 0.06;
  const maxLon = Math.max(...lons) + 0.06;

  const W = 620;
  const H = 340;
  const pad = 42;

  const project = (lat: number, lon: number) => {
    const x = pad + ((lon - minLon) / Math.max(0.01, maxLon - minLon)) * (W - pad * 2);
    const y = H - pad - ((lat - minLat) / Math.max(0.01, maxLat - minLat)) * (H - pad * 2);
    return { x, y };
  };

  const facilityRisk = (facId: number) => {
    const fp = predictions.filter((p) => p.facility_id === facId);
    if (fp.length === 0) return { level: 'low', maxScore: 0 };
    const maxScore = Math.max(...fp.map((p) => p.risk_score));
    const level = maxScore >= 75 ? 'critical' : maxScore >= 52 ? 'high' : maxScore >= 28 ? 'moderate' : 'low';
    return { level, maxScore };
  };

  const colorMap: Record<string, string> = {
    critical: '#ef4444',
    high: '#f97316',
    moderate: '#eab308',
    low: '#10b981',
  };

  const coordsById = Object.fromEntries(facilities.map((f) => [f.id, project(f.latitude, f.longitude)]));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Nandipur District Supply & Redistribution Topology
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any facility node to filter predictions. Dashed cyan arcs show AI-recommended stock transfers.
          </p>
        </div>
        {selectedFacilityId && (
          <button
            onClick={() => onSelectFacility(null)}
            className="text-xs px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:opacity-90"
          >
            Show All Facilities
          </button>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-72 rounded-lg bg-white dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800">
        {/* Subtle geo grid */}
        {[0.25, 0.5, 0.75].map((t) => (
          <g key={t}>
            <line x1={0} y1={H * t} x2={W} y2={H * t} stroke="currentColor" className="text-slate-100 dark:text-slate-800/80" />
            <line x1={W * t} y1={0} x2={W * t} y2={H} stroke="currentColor" className="text-slate-100 dark:text-slate-800/80" />
          </g>
        ))}

        {/* Redistribution arcs */}
        {recommendations.map((rec, idx) => {
          const from = coordsById[rec.from_facility_id];
          const to = coordsById[rec.to_facility_id];
          if (!from || !to) return null;
          const mx = (from.x + to.x) / 2;
          const my = (from.y + to.y) / 2 - 22;
          return (
            <g key={`${rec.from_facility_id}-${rec.to_facility_id}-${idx}`}>
              <path
                d={`M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`}
                fill="none"
                stroke="#06b6d4"
                strokeWidth="2.4"
                strokeDasharray="6 4"
                opacity={0.85}
              />
              <circle cx={mx} cy={my + 11} r={9} fill="#0891b2" />
              <text x={mx} y={my + 14} textAnchor="middle" className="fill-white text-[9px] font-bold">
                {rec.quantity}
              </text>
            </g>
          );
        })}

        {/* Facility nodes */}
        {facilities.map((fac) => {
          const { x, y } = coordsById[fac.id];
          const { level, maxScore } = facilityRisk(fac.id);
          const fill = colorMap[level];
          const isSelected = selectedFacilityId === fac.id;
          const radius = fac.facility_type === 'District Hub' ? 14 : fac.facility_type === 'Community Hospital' ? 11 : 9;

          return (
            <g
              key={fac.id}
              className="cursor-pointer"
              onClick={() => onSelectFacility(isSelected ? null : fac.id)}
            >
              {level === 'critical' && (
                <circle cx={x} cy={y} r={radius + 8} fill={fill} opacity={0.18} />
              )}
              {isSelected && (
                <circle cx={x} cy={y} r={radius + 5} fill="none" stroke="#06b6d4" strokeWidth="2.5" />
              )}
              <circle cx={x} cy={y} r={radius} fill={fill} stroke="#ffffff" strokeWidth="2" />
              <text
                x={x}
                y={y + radius + 14}
                textAnchor="middle"
                className="fill-slate-800 dark:fill-slate-200 text-[10px] font-semibold"
              >
                {fac.code} · {fac.name.split(' ')[0]}
              </text>
              <text x={x} y={y + 3} textAnchor="middle" className="fill-white text-[8px] font-bold">
                {Math.round(maxScore)}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-4 mt-3 text-xs text-slate-600 dark:text-slate-300">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Critical Risk (&ge;75)</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> High Risk (52-74)</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-yellow-500" /> Moderate (28-51)</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Healthy (&lt;28)</span>
      </div>
    </div>
  );
};

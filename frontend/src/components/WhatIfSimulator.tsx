import React, { useState } from 'react';
import { Activity, AlertTriangle, Play } from 'lucide-react';
import { api } from '../api';
import { Facility, Medicine, WhatIfResponse } from '../types';

interface Props {
  facilities: Facility[];
  medicines: Medicine[];
  runLabel: string;
}

export const WhatIfSimulator: React.FC<Props> = ({ facilities, medicines, runLabel }) => {
  const [facilityId, setFacilityId] = useState<number>(facilities[2]?.id ?? facilities[0]?.id ?? 1);
  const [medicineId, setMedicineId] = useState<number>(medicines[0]?.id ?? 1);
  const [delayDays, setDelayDays] = useState<number>(4);
  const [multiplier, setMultiplier] = useState<number>(1.6);
  const [transportDisrupted, setTransportDisrupted] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<WhatIfResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.runWhatIf({
        facility_id: facilityId,
        medicine_id: medicineId,
        delivery_delay_days: delayDays,
        outbreak_demand_multiplier: multiplier,
        transport_disrupted: transportDisrupted,
        horizon_days: 30,
      });
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Simulation failed');
    } finally {
      setLoading(false);
    }
  };

  const renderTrajectory = (res: WhatIfResponse) => {
    const pts = res.trajectory;
    const maxS = Math.max(10, ...pts.map((p) => Math.max(p.baseline_stock, p.simulated_stock))) * 1.1;
    const W = 540;
    const H = 200;
    const padL = 38;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const xAt = (i: number) => padL + (i / Math.max(1, pts.length - 1)) * (W - padL - padR);
    const yAt = (v: number) => padT + (H - padT - padB) * (1 - v / maxS);

    const basePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(p.baseline_stock)}`).join(' ');
    const simPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(p.simulated_stock)}`).join(' ');

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-52 mt-3">
        {[0, 0.5, 1].map((t) => {
          const y = padT + (H - padT - padB) * (1 - t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px]">
                {Math.round(maxS * t)}
              </text>
            </g>
          );
        })}
        <path d={basePath} fill="none" stroke="#06b6d4" strokeWidth="2.4" />
        <path d={simPath} fill="none" stroke="#ef4444" strokeWidth="2.4" strokeDasharray="5 3" />
        <text x={padL} y={H - 6} className="fill-slate-400 text-[10px]">Day 1</text>
        <text x={W - padR} y={H - 6} textAnchor="end" className="fill-slate-400 text-[10px]">Day 30</text>
      </svg>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Medicine Shortage Digital Twin
          </h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Stress-test facility inventory against supply chain delays, epidemic demand surges, and road/cold-chain disruptions.
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Target Facility</label>
            <select
              value={facilityId}
              onChange={(e) => setFacilityId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} — {f.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Essential Medicine</label>
            <select
              value={medicineId}
              onChange={(e) => setMedicineId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.criticality_tier.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600 dark:text-slate-300">Supplier Delivery Delay</span>
              <span className="font-semibold text-slate-900 dark:text-white">+{delayDays} days</span>
            </div>
            <input
              type="range"
              min={0}
              max={21}
              value={delayDays}
              onChange={(e) => setDelayDays(Number(e.target.value))}
              className="w-full accent-cyan-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600 dark:text-slate-300">Outbreak Demand Multiplier</span>
              <span className="font-semibold text-slate-900 dark:text-white">{multiplier.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={3.0}
              step={0.1}
              value={multiplier}
              onChange={(e) => setMultiplier(Number(e.target.value))}
              className="w-full accent-cyan-600"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={transportDisrupted}
              onChange={(e) => setTransportDisrupted(e.target.checked)}
              className="rounded accent-cyan-600"
            />
            Simulate Road / Cold-Chain Transport Disruption (+4d effective lead time)
          </label>
        </div>

        {error && <p className="text-xs text-red-500">{error}</p>}

        <button
          onClick={handleRun}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-medium py-2.5 text-sm transition disabled:opacity-50"
        >
          <Play className="w-4 h-4" />
          {loading ? 'Simulating...' : runLabel}
        </button>
      </div>

      <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5">
        {!result ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-12 text-slate-400">
            <Activity className="w-10 h-10 mb-2 opacity-40" />
            <p className="text-sm">Configure shock parameters and run the Digital Twin to compare baseline vs. disrupted stock trajectories.</p>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-white">{result.medicine_name}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">{result.facility_name}</p>
              </div>
              <div className="flex gap-3 text-xs">
                <div className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <span className="text-slate-500 block">Baseline Runway</span>
                  <span className="font-bold text-slate-900 dark:text-white">{result.baseline_days_to_stockout}d</span>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900">
                  <span className="text-red-600 dark:text-red-400 block">Simulated Runway</span>
                  <span className="font-bold text-red-700 dark:text-red-300">{result.simulated_days_to_stockout}d</span>
                </div>
              </div>
            </div>

            {renderTrajectory(result)}

            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-cyan-500 inline-block" /> Baseline Stock</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-red-500 inline-block" /> Disrupted Digital Twin</span>
            </div>

            <div className="mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">{result.mitigation_recommendation}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

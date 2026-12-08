import React from 'react';
import { MedicineRiskPrediction } from '../types';

interface Props {
  prediction: MedicineRiskPrediction;
}

export const ForecastChart: React.FC<Props> = ({ prediction }) => {
  const hist = prediction.historical_demand.slice(-14);
  const fc = prediction.forecast_horizon.slice(0, 14);
  const allDemand = [...hist.map((h) => h.quantity), ...fc.map((f) => f.upper_bound)];
  const maxVal = Math.max(10, ...allDemand) * 1.15;

  const width = 520;
  const height = 190;
  const padL = 36;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const totalPts = hist.length + fc.length;

  const xAt = (idx: number) => padL + (idx / Math.max(1, totalPts - 1)) * plotW;
  const yAt = (val: number) => padT + plotH - (Math.min(val, maxVal) / maxVal) * plotH;

  const histPath = hist
    .map((h, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(h.quantity).toFixed(1)}`)
    .join(' ');

  const fcStartIdx = Math.max(0, hist.length - 1);
  const fcPath = fc
    .map((f, i) => `${i === 0 ? 'M' : 'L'} ${xAt(hist.length + i).toFixed(1)} ${yAt(f.predicted_demand).toFixed(1)}`)
    .join(' ');

  const upperPts = fc.map((f, i) => `${xAt(hist.length + i).toFixed(1)},${yAt(f.upper_bound).toFixed(1)}`);
  const lowerPts = [...fc]
    .reverse()
    .map((f, i) => `${xAt(hist.length + (fc.length - 1 - i)).toFixed(1)},${yAt(f.lower_bound).toFixed(1)}`);
  const bandPath = fc.length > 0 ? `M ${upperPts.join(' L ')} L ${lowerPts.join(' L ')} Z` : '';

  const splitX = xAt(fcStartIdx);

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 select-none">
        {/* Horizontal grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          const label = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px]">
                {label}
              </text>
            </g>
          );
        })}

        {/* Today divider */}
        <line x1={splitX} y1={padT} x2={splitX} y2={height - padB} stroke="currentColor" className="text-amber-500/70" strokeDasharray="4 3" />
        <text x={splitX + 4} y={padT + 10} className="fill-amber-600 dark:fill-amber-400 text-[10px] font-medium">
          Forecast →
        </text>

        {/* Confidence Band */}
        {bandPath && <path d={bandPath} className="fill-cyan-500/15 dark:fill-cyan-400/15" />}

        {/* Historical line */}
        {histPath && <path d={histPath} fill="none" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" />}

        {/* Forecast line */}
        {fcPath && <path d={fcPath} fill="none" stroke="#06b6d4" strokeWidth="2.5" strokeDasharray="5 3" strokeLinecap="round" />}

        {/* Axis labels */}
        <text x={padL} y={height - 6} className="fill-slate-400 text-[10px]">
          -14d
        </text>
        <text x={splitX} y={height - 6} textAnchor="middle" className="fill-slate-500 dark:fill-slate-300 text-[10px] font-medium">
          Today
        </text>
        <text x={width - padR} y={height - 6} textAnchor="end" className="fill-slate-400 text-[10px]">
          +14d
        </text>
      </svg>
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mt-1 px-1">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-slate-500 inline-block" /> Historical Daily Use
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-cyan-500 inline-block" /> ML Predicted Demand (80% CI)
          </span>
        </div>
        <span>Confidence: {(prediction.confidence_score * 100).toFixed(0)}%</span>
      </div>
    </div>
  );
};

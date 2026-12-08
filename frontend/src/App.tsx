import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { IndiaLeafletMap } from './components/IndiaLeafletMap';
import {
  CommunityReport,
  DashboardSummary,
  Facility,
  Medicine,
  MedicineRiskPrediction,
  OfflineQueueItem,
  RedistributionRecommendation,
  User,
  WhatIfResponse,
} from './types';

type IconName =
  | 'grid'
  | 'map'
  | 'twin'
  | 'box'
  | 'alert'
  | 'arrow'
  | 'sun'
  | 'moon'
  | 'sync'
  | 'spark'
  | 'chevron'
  | 'close'
  | 'truck'
  | 'check'
  | 'clock';

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="2" />
        <rect x="14" y="3" width="7" height="7" rx="2" />
        <rect x="3" y="14" width="7" height="7" rx="2" />
        <rect x="14" y="14" width="7" height="7" rx="2" />
      </>
    ),
    map: (
      <>
        <path d="m3 6 5-3 8 3 5-3v15l-5 3-8-3-5 3Z" />
        <path d="M8 3v15M16 6v15" />
      </>
    ),
    twin: (
      <>
        <path d="M4 17c3.5-8 6-8 8-2s4.5 6 8-4" />
        <path d="M4 7c3 0 4-4 7-4 4 0 3 9 9 9" />
      </>
    ),
    box: (
      <>
        <path d="m4 7 8-4 8 4-8 4Z" />
        <path d="M4 7v10l8 4 8-4V7M12 11v10" />
      </>
    ),
    alert: (
      <>
        <path d="M12 3 2.8 20h18.4Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),
    arrow: <path d="M5 12h14M14 7l5 5-5 5" />,
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    ),
    moon: <path d="M20.5 15.2A8.7 8.7 0 0 1 8.8 3.5 8.8 8.8 0 1 0 20.5 15.2Z" />,
    sync: (
      <>
        <path d="M20 7h-5V2" />
        <path d="M20 7a9 9 0 0 0-15-2M4 17h5v5" />
        <path d="M4 17a9 9 0 0 0 15 2" />
      </>
    ),
    spark: (
      <>
        <path d="m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1-4.1-1.4 4.1-1.4Z" />
        <path d="m19 15 .7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7Z" />
      </>
    ),
    chevron: <path d="m9 6 6 6-6 6" />,
    close: <path d="M5 5l14 14M19 5 5 19" />,
    truck: (
      <>
        <path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z" />
        <circle cx="7" cy="19" r="2" />
        <circle cx="18" cy="19" r="2" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

const navItems: { id: string; label: string; icon: IconName }[] = [
  { id: 'command', label: 'Command center', icon: 'grid' },
  { id: 'map', label: 'Redistribution map', icon: 'map' },
  { id: 'twin', label: 'Digital twin', icon: 'twin' },
];

const opsItems: { id: string; label: string; icon: IconName }[] = [
  { id: 'inventory', label: 'Inventory health', icon: 'box' },
  { id: 'transfers', label: 'Transfers & intel', icon: 'truck' },
];

const DEMO_ROLES = [
  { username: 'district', label: 'District coordinator' },
  { username: 'coordinator', label: 'Supply coordinator' },
  { username: 'admin', label: 'Facility admin' },
  { username: 'inventory', label: 'Inventory manager' },
];

const LANG_COPY: Record<string, { commandTitle: string; mapTitle: string; twinTitle: string; briefBtn: string }> = {
  EN: {
    commandTitle: 'Early-warning command center',
    mapTitle: 'Smart redistribution map',
    twinTitle: 'Digital twin simulator',
    briefBtn: 'Generate morning brief',
  },
  हिन्दी: {
    commandTitle: 'प्रारंभिक चेतावनी कमांड सेंटर',
    mapTitle: 'स्मार्ट पुनर्वितरण मानचित्र',
    twinTitle: 'डिजिटल ट्विन सिम्युलेटर',
    briefBtn: 'मॉर्निंग ब्रीफ बनाएं',
  },
  ES: {
    commandTitle: 'Centro de alerta temprana',
    mapTitle: 'Mapa de redistribución inteligente',
    twinTitle: 'Simulador gemelo digital',
    briefBtn: 'Generar informe matutino',
  },
};

const QUEUE_KEY = 'rxsentinel_offline_queue';

function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / 700, 1);
      setShown(Math.round(value * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      {shown}
      {suffix}
    </>
  );
}

function CommandCenter({
  predictions,
  summary,
  title,
  briefBtn,
  onExplain,
  onOpenBrief,
}: {
  predictions: MedicineRiskPrediction[];
  summary: DashboardSummary | null;
  title: string;
  briefBtn: string;
  onExplain: (item: MedicineRiskPrediction) => void;
  onOpenBrief: () => void;
}) {
  const [filter, setFilter] = useState<'all' | 'critical' | 'watch'>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    return predictions.filter((p) => {
      const matchesFilter =
        filter === 'all'
          ? true
          : filter === 'critical'
            ? p.risk_level === 'critical'
            : p.risk_level === 'high' || p.risk_level === 'moderate';
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q || p.medicine_name.toLowerCase().includes(q) || p.facility_name.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [predictions, filter, search]);

  const criticalCount = summary?.critical_alerts ?? predictions.filter((p) => p.risk_level === 'critical').length;
  const highCount = summary?.high_risk_alerts ?? predictions.filter((p) => p.risk_level === 'high').length;
  const facCount = summary?.facilities_count ?? 6;
  const savingsCount = Math.round((summary?.potential_savings_usd ?? 124) * 84);
  const avgConfidence =
    predictions.length > 0
      ? Math.round((predictions.reduce((acc, p) => acc + p.confidence_score, 0) / predictions.length) * 100)
      : 92;

  return (
    <div className="view-enter">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> Live intelligence · {predictions.length} lines monitored
          </div>
          <h1>{title}</h1>
          <p>Anticipate shortages across the district before they interrupt care.</p>
        </div>
        <button className="primary-btn" onClick={onOpenBrief}>
          <Icon name="spark" size={17} /> {briefBtn}
        </button>
      </div>

      <section className="kpi-grid">
        {[
          {
            label: 'Facilities monitored',
            value: facCount,
            hint: '100% reporting',
            tone: 'cyan',
            icon: 'box' as IconName,
          },
          {
            label: 'Stockout risks',
            value: criticalCount + highCount,
            hint: `${criticalCount} critical today`,
            tone: 'red',
            icon: 'alert' as IconName,
          },
          {
            label: 'Savings projected',
            value: savingsCount,
            suffix: '₹',
            hint: `${summary?.redistribution_opportunities ?? 0} smart transfers`,
            tone: 'green',
            icon: 'clock' as IconName,
          },
          {
            label: 'Model confidence',
            value: avgConfidence,
            suffix: '%',
            hint: 'GBR time-series',
            tone: 'cyan',
            icon: 'twin' as IconName,
          },
        ].map((card, i) => (
          <article className={`kpi-card delay-${i}`} key={card.label}>
            <div className={`kpi-icon ${card.tone}`}>
              <Icon name={card.icon} />
            </div>
            <span className="kpi-label">{card.label}</span>
            <strong>
              <CountUp value={card.value} suffix={card.suffix} />
            </strong>
            <span className={`kpi-hint ${card.tone}`}>{card.hint}</span>
          </article>
        ))}
      </section>

      <section className="panel risk-panel">
        <div className="panel-head">
          <div>
            <div className="section-kicker">PRIORITY QUEUE</div>
            <h2>Medicines at risk</h2>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search medicine or facility..."
              style={{
                height: 30,
                padding: '0 10px',
                borderRadius: 7,
                border: '1px solid var(--border)',
                background: 'var(--surface-2)',
                fontSize: 11,
                color: 'var(--text)',
              }}
            />
            <div className="segmented">
              <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
                All risks
              </button>
              <button className={filter === 'critical' ? 'active' : ''} onClick={() => setFilter('critical')}>
                Critical
              </button>
              <button className={filter === 'watch' ? 'active' : ''} onClick={() => setFilter('watch')}>
                Watch
              </button>
            </div>
          </div>
        </div>
        <div className="medicine-header">
          <span>Medicine & facility</span>
          <span>On hand</span>
          <span>Coverage</span>
          <span>Risk score</span>
          <span />
        </div>
        <div className="medicine-list">
          {filtered.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>
              No matching medicine lines found.
            </div>
          ) : (
            filtered.slice(0, 12).map((item) => {
              const isCrit = item.risk_level === 'critical';
              const isWatch = item.risk_level === 'high' || item.risk_level === 'moderate';
              return (
                <button
                  className="medicine-row"
                  key={`${item.facility_id}-${item.medicine_id}`}
                  onClick={() => onExplain(item)}
                >
                  <span className="medicine-name">
                    <span className={`status-ring ${isCrit ? 'critical' : isWatch ? 'watch' : 'ok'}`}>
                      <i />
                    </span>
                    <span>
                      <strong>{item.medicine_name}</strong>
                      <small>{item.facility_name}</small>
                    </span>
                  </span>
                  <span>
                    <strong>{item.current_stock}</strong>
                    <small>{item.unit}</small>
                  </span>
                  <span>
                    <strong>{item.days_until_stockout} days</strong>
                    <small>{item.predicted_daily_demand}/day demand</small>
                  </span>
                  <span className="risk-score">
                    <b className={isCrit ? 'high' : isWatch ? 'medium' : 'low'}>{Math.round(item.risk_score)}</b>
                    <small style={{ textTransform: 'capitalize' }}>{item.risk_level}</small>
                  </span>
                  <span className="row-arrow">
                    <Icon name="chevron" size={17} />
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

function ExplainDrawer({
  item,
  onClose,
  onReviewTransfer,
}: {
  item: MedicineRiskPrediction | null;
  onClose: () => void;
  onReviewTransfer: (item: MedicineRiskPrediction) => void;
}) {
  if (!item) return null;
  const confPct = Math.round(item.confidence_score * 100);

  // Build real forecast depletion curve from item.forecast_horizon (next 14 days)
  const pts = item.forecast_horizon.slice(0, 14);
  const startStock = Math.max(1, item.current_stock);
  const maxY = Math.max(startStock, ...pts.map((p) => p.projected_stock), 10);
  const xAt = (idx: number) => 15 + (idx / Math.max(1, pts.length)) * 390;
  const yAt = (stock: number) => 148 - (Math.max(0, stock) / maxY) * 116;

  const lineCoords = [{ x: 15, y: yAt(startStock) }, ...pts.map((p, i) => ({ x: xAt(i + 1), y: yAt(p.projected_stock) }))];
  const linePath = lineCoords.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L405 152 L15 152 Z`;

  // Position red dot on exact stockout day (clamped to 14-day chart)
  const stockoutX = 15 + (Math.min(14, Math.max(0.3, item.days_until_stockout)) / 14) * 390;
  const stockoutY = yAt(0);

  return (
    <div className="drawer-wrap">
      <button className="drawer-backdrop" onClick={onClose} aria-label="Close explanation" />
      <aside className="drawer" aria-label="AI risk explanation">
        <div className="drawer-head">
          <span className="ai-mark">
            <Icon name="spark" />
          </span>
          <div>
            <span>MediSaathi AI</span>
            <strong>Risk explanation</strong>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer-body">
          <span className="critical-tag">
            {item.risk_level.toUpperCase()} · {Math.round(item.risk_score)}% RISK
          </span>
          <h2>{item.medicine_name}</h2>
          <p>
            {item.facility_name} · {item.facility_type}
          </p>
          <div className="forecast-card">
            <div className="forecast-head">
              <div>
                <span>Forecasted stock</span>
                <strong>Stockout in {item.days_until_stockout} days</strong>
              </div>
              <span className="confidence">{confPct}% confidence</span>
            </div>
            <svg className="forecast-chart" viewBox="0 0 420 180" role="img" aria-label="Stock level forecast">
              <defs>
                <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#05B084" stopOpacity=".28" />
                  <stop offset="1" stopColor="#05B084" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path className="grid-line" d="M15 32H405M15 90H405M15 148H405" />
              <path className="forecast-area" d={areaPath} />
              <path className="forecast-line" d={linePath} />
              <path className="threshold" d="M15 140H405" />
              <circle cx={stockoutX} cy={stockoutY} r="5" />
              <text x="15" y="176">
                Today ({item.current_stock} {item.unit})
              </text>
              <text x="197" y="176">
                +7 days
              </text>
              <text x="365" y="176">
                +14 days
              </text>
            </svg>
          </div>
          <div className="factor-section">
            <div className="section-kicker">WHAT'S DRIVING THIS RISK</div>
            {item.risk_factors.map((rf, i) => (
              <div className="factor" key={rf.factor}>
                <div>
                  <strong>{rf.factor}</strong>
                  <span>{rf.detail}</span>
                </div>
                <div className="factor-track">
                  <i style={{ width: `${Math.min(100, Math.round(rf.impact_pct))}%`, animationDelay: `${150 + i * 100}ms` }} />
                </div>
                <b>{Math.round(rf.impact_pct)}%</b>
              </div>
            ))}
          </div>
          <div className="recommendation">
            <span>
              <Icon name="spark" />
            </span>
            <div>
              <strong>
                Recommended action: Order {item.recommended_reorder_qty} {item.unit} within {item.recommended_reorder_by_days}d
              </strong>
              <p>{item.explanation_summary}</p>
            </div>
          </div>
          <button className="primary-btn full" onClick={() => onReviewTransfer(item)}>
            Review transfer plan <Icon name="arrow" />
          </button>
        </div>
      </aside>
    </div>
  );
}

const INDIA_CITY_PRESETS = [
  { name: 'Kolkata Regional Hub', district: 'West Bengal', lat: 22.5726, lon: 88.3639, type: 'Community Hospital' },
  { name: 'Ahmedabad West PHC', district: 'Gujarat', lat: 23.0225, lon: 72.5714, type: 'PHC' },
  { name: 'Pune Sahyadri Hospital', district: 'Maharashtra', lat: 18.5204, lon: 73.8567, type: 'Community Hospital' },
  { name: 'Patna Ganga PHC', district: 'Bihar', lat: 25.5941, lon: 85.1376, type: 'PHC' },
  { name: 'Lucknow Gomti Hub', district: 'Uttar Pradesh', lat: 26.8467, lon: 80.9462, type: 'District Hub' },
  { name: 'Bhopal Central PHC', district: 'Madhya Pradesh', lat: 23.2599, lon: 77.4126, type: 'PHC' },
  { name: 'Chandigarh North Clinic', district: 'Punjab', lat: 30.7333, lon: 76.7794, type: 'Rural Clinic' },
];

function NetworkMap({
  facilities,
  medicines,
  predictions,
  recommendations,
  dark,
  title,
  initialFocus,
  onDispatch,
  onAddFacility,
  onRefresh,
  onNotify,
}: {
  facilities: Facility[];
  medicines: Medicine[];
  predictions: MedicineRiskPrediction[];
  recommendations: RedistributionRecommendation[];
  dark: boolean;
  title: string;
  initialFocus?: { facilityId: number; medicineId: number } | null;
  onDispatch: (rec: RedistributionRecommendation) => Promise<void>;
  onAddFacility: (fac: Facility) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [dispatchedId, setDispatchedId] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string>('PHC-JAI');
  const [selectedMedicineId, setSelectedMedicineId] = useState<number | null>(null);
  const [mode, setMode] = useState<'network' | 'heatmap'>('network');

  // Add Location modal state
  const [showAddLoc, setShowAddLoc] = useState(false);
  const [locName, setLocName] = useState('');
  const [locDistrict, setLocDistrict] = useState('');
  const [locType, setLocType] = useState('PHC');
  const [savingLoc, setSavingLoc] = useState(false);

  // Add Medicine modal state
  const [showAddMed, setShowAddMed] = useState(false);
  const [medName, setMedName] = useState('');
  const [medGeneric, setMedGeneric] = useState('');
  const [medCategory, setMedCategory] = useState('Essential');
  const [medTier, setMedTier] = useState('critical_life_saving');
  const [medUnit, setMedUnit] = useState('strips');
  const [medStock, setMedStock] = useState(120);
  const [savingMed, setSavingMed] = useState(false);

  useEffect(() => {
    if (initialFocus) {
      setCustomToId(initialFocus.facilityId);
      setCustomMedId(initialFocus.medicineId);
      setSelectedMedicineId(initialFocus.medicineId);
      const dest = facilities.find((f) => f.id === initialFocus.facilityId);
      if (dest) setSelectedCode(dest.code);
      const hub = facilities.find((f) => f.id !== initialFocus.facilityId);
      if (hub) setCustomFromId(hub.id);
    }
  }, [initialFocus, facilities]);

  const selectedFacility = facilities.find((f) => f.code === selectedCode) || facilities[0];

  // Match AI recommendation for clicked city and/or selected medicine
  const matchedRec =
    recommendations.find(
      (r) =>
        (selectedFacility ? r.to_facility_id === selectedFacility.id : true) &&
        (selectedMedicineId === null || r.medicine_id === selectedMedicineId),
    ) ||
    recommendations.find((r) => selectedMedicineId === null || r.medicine_id === selectedMedicineId) ||
    recommendations[0] ||
    null;

  const [customFromId, setCustomFromId] = useState<number>(() => facilities[1]?.id ?? facilities[0]?.id ?? 1);
  const [customToId, setCustomToId] = useState<number>(() => facilities[2]?.id ?? facilities[0]?.id ?? 3);
  const [customMedId, setCustomMedId] = useState<number>(() => medicines[0]?.id ?? 1);
  const [customQty, setCustomQty] = useState<number>(30);
  const initializedRef = React.useRef(false);

  useEffect(() => {
    if (!initializedRef.current && facilities.length > 1 && medicines.length > 0) {
      initializedRef.current = true;
      if (matchedRec) {
        setCustomFromId(matchedRec.from_facility_id);
        setCustomToId(matchedRec.to_facility_id);
        setCustomMedId(matchedRec.medicine_id);
        setCustomQty(matchedRec.quantity);
        const dest = facilities.find((f) => f.id === matchedRec.to_facility_id);
        if (dest) setSelectedCode(dest.code);
      } else {
        setCustomFromId(facilities[0].id);
        setCustomToId(facilities[2]?.id ?? facilities[1].id);
        setCustomMedId(medicines[0].id);
      }
    }
  }, [facilities, medicines, matchedRec]);

  const handleMapSelectCity = (code: string) => {
    setSelectedCode(code);
    setDispatchedId(null);
    const fac = facilities.find((f) => f.code === code);
    if (!fac) return;
    setCustomToId(fac.id);
    if (customFromId === fac.id) {
      const alt = facilities.find((f) => f.id !== fac.id);
      if (alt) setCustomFromId(alt.id);
    }
  };

  const fromFac = facilities.find((f) => f.id === customFromId);
  const toFac = facilities.find((f) => f.id === customToId);
  const chosenMed = medicines.find((m) => m.id === customMedId);

  const activeOrder: RedistributionRecommendation | null =
    fromFac && toFac && chosenMed && fromFac.id !== toFac.id
      ? {
          from_facility_id: fromFac.id,
          from_facility_name: fromFac.name,
          to_facility_id: toFac.id,
          to_facility_name: toFac.name,
          medicine_id: chosenMed.id,
          medicine_name: chosenMed.name,
          unit: chosenMed.unit,
          batch_number: matchedRec?.batch_number || `${chosenMed.code}-DIRECT`,
          quantity: customQty,
          distance_km: matchedRec?.distance_km ?? 680,
          urgency_score: matchedRec?.urgency_score ?? 82,
          expiry_risk_saved: matchedRec?.expiry_risk_saved ?? false,
          estimated_savings_usd: matchedRec?.estimated_savings_usd ?? Number((customQty * chosenMed.unit_cost_usd * 0.7).toFixed(2)),
          status: 'recommended',
          rationale:
            matchedRec && matchedRec.to_facility_id === toFac.id && matchedRec.medicine_id === chosenMed.id
              ? matchedRec.rationale
              : `Direct dispatch of ${customQty} ${chosenMed.unit} of ${chosenMed.name} from ${fromFac.name} to ${toFac.name}.`,
        }
      : null;

  const recKey = activeOrder ? `${activeOrder.from_facility_id}-${activeOrder.to_facility_id}-${activeOrder.medicine_id}-${activeOrder.quantity}` : '';
  const isDispatched = Boolean(recKey && dispatchedId === recKey);

  const handleDispatchClick = async () => {
    if (!activeOrder || dispatching || isDispatched) return;
    setDispatching(true);
    try {
      await onDispatch(activeOrder);
      setDispatchedId(recKey);
    } finally {
      setDispatching(false);
    }
  };

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locName.trim() || !locDistrict.trim()) return;
    setSavingLoc(true);
    try {
      const created = await api.createFacility({
        name: locName.trim(),
        facility_type: locType,
        district: locDistrict.trim(),
      });
      onAddFacility(created);
      setSelectedCode(created.code);
      setCustomToId(created.id);
      setShowAddLoc(false);
      setLocName('');
      setLocDistrict('');
      onNotify(`Added ${created.name} to India map!`);
      void onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add location');
    } finally {
      setSavingLoc(false);
    }
  };

  const handleCreateMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim() || !medGeneric.trim()) return;
    setSavingMed(true);
    try {
      const created = await api.createMedicine({
        name: medName.trim(),
        generic_name: medGeneric.trim(),
        category: medCategory,
        criticality_tier: medTier,
        unit: medUnit,
        initial_stock: medStock,
      });
      await onRefresh();
      setSelectedMedicineId(created.id);
      setCustomMedId(created.id);
      setShowAddMed(false);
      setMedName('');
      setMedGeneric('');
      onNotify(`Added ${created.name} across all facilities!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add medicine');
    } finally {
      setSavingMed(false);
    }
  };

  return (
    <div className="view-enter">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> {recommendations.length} AI transfer opportunities across India
          </div>
          <h1>{title}</h1>
          <p>Click any Indian city on the map, or add a new location / medicine below.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button className="secondary-btn" style={{ height: 36, fontSize: 11 }} onClick={() => setShowAddLoc(true)}>
            + Add Location
          </button>
          <button className="secondary-btn" style={{ height: 36, fontSize: 11 }} onClick={() => setShowAddMed(true)}>
            + Add Medicine
          </button>
          <select
            value={selectedMedicineId ?? ''}
            onChange={(e) => {
              const val = e.target.value ? Number(e.target.value) : null;
              setSelectedMedicineId(val);
              if (val) setCustomMedId(val);
              setDispatchedId(null);
            }}
            aria-label="Filter by Indian medicine"
            style={{
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text)',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            <option value="">All Indian Medicines</option>
            {medicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <div className="map-legend">
            <span><i className="green" />Surplus</span>
            <span><i className="red" />Critical</span>
            <span><i className="cyan" />Balanced</span>
          </div>
        </div>
      </div>
      <section className="map-layout">
        <div className="panel map-canvas" style={{ padding: 12 }}>
          <div className="map-tools" style={{ left: 24, top: 24, zIndex: 400 }}>
            <button className={mode === 'network' ? 'active' : ''} onClick={() => setMode('network')}>
              Network
            </button>
            <button className={mode === 'heatmap' ? 'active' : ''} onClick={() => setMode('heatmap')}>
              Risk heatmap
            </button>
          </div>
          <IndiaLeafletMap
            facilities={facilities}
            predictions={predictions}
            recommendations={recommendations}
            dark={dark}
            mode={mode}
            selectedCode={selectedCode}
            selectedMedicineId={selectedMedicineId}
            onSelectFacility={handleMapSelectCity}
          />
          <div className="map-summary" style={{ zIndex: 400 }}>
            <strong>{facilities.length}</strong>
            <span>Indian cities connected</span>
            <i />
            <strong>{selectedFacility?.name.split(' ')[0] || 'Jaipur'}</strong>
            <span>selected</span>
          </div>
        </div>

        <aside className="panel transfer-card">
          <div className="section-kicker">CITY &amp; MEDICINE DISPATCH</div>
          <h2>{toFac ? `Send to ${toFac.name.split(' ')[0]}` : 'Select destination'}</h2>
          <p className="transfer-intro">{activeOrder?.rationale || 'Choose source, destination city, and medicine.'}</p>

          <div style={{ display: 'grid', gap: 9, margin: '14px 0' }}>
            <div>
              <label style={{ display: 'block', fontSize: 9, fontWeight: 700, color: 'var(--muted)', marginBottom: 3 }}>
                FROM CITY (SURPLUS HUB)
              </label>
              <select
                value={customFromId}
                onChange={(e) => {
                  setCustomFromId(Number(e.target.value));
                  setDispatchedId(null);
                }}
                style={{ width: '100%', padding: '7px 9px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 11 }}
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.district})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 9, fontWeight: 700, color: 'var(--muted)', marginBottom: 3 }}>
                TO CITY (DESTINATION)
              </label>
              <select
                value={customToId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setCustomToId(id);
                  const f = facilities.find((x) => x.id === id);
                  if (f) setSelectedCode(f.code);
                  setDispatchedId(null);
                }}
                style={{ width: '100%', padding: '7px 9px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 11 }}
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.district})
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 8 }}>
              <div>
                <label style={{ display: 'block', fontSize: 9, fontWeight: 700, color: 'var(--muted)', marginBottom: 3 }}>
                  MEDICINE
                </label>
                <select
                  value={customMedId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setCustomMedId(id);
                    setSelectedMedicineId(id);
                    setDispatchedId(null);
                  }}
                  style={{ width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 11 }}
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 9, fontWeight: 700, color: 'var(--muted)', marginBottom: 3 }}>
                  QUANTITY
                </label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={customQty}
                  onChange={(e) => {
                    setCustomQty(Math.max(5, Number(e.target.value)));
                    setDispatchedId(null);
                  }}
                  style={{ width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 11 }}
                />
              </div>
            </div>
          </div>

          {activeOrder ? (
            <>
              <div className="stock-change" style={{ paddingTop: 6 }}>
                <div>
                  <span>Coverage after transfer</span>
                  <strong className={isDispatched ? 'changed' : ''}>{isDispatched ? '10.5' : '3.2'} days</strong>
                </div>
                <div className="stock-track">
                  <i className={isDispatched ? 'dispatched' : ''} />
                </div>
                <small>Target: 7 day minimum</small>
              </div>
              <div className="impact-grid">
                <div>
                  <span>Unit</span>
                  <strong>{activeOrder.quantity} {activeOrder.unit}</strong>
                </div>
                <div>
                  <span>Est. savings</span>
                  <strong>₹{Math.round(activeOrder.estimated_savings_usd * 84).toLocaleString('en-IN')}</strong>
                </div>
              </div>
              <button
                className={`dispatch-btn ${isDispatched ? 'done' : ''}`}
                onClick={handleDispatchClick}
                disabled={dispatching}
              >
                <span className="dispatch-icon">
                  <Icon name={isDispatched ? 'check' : 'truck'} />
                </span>
                {dispatching ? 'Dispatching...' : isDispatched ? 'Dispatch approved' : 'Approve & dispatch'}
              </button>
              {isDispatched && (
                <div className="confetti" aria-hidden="true">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <i key={i} />
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="transfer-intro" style={{ color: '#e11d48' }}>
              Source and destination cities must be different.
            </p>
          )}
        </aside>
      </section>

      {showAddLoc && (
        <div className="drawer-wrap">
          <button className="drawer-backdrop" onClick={() => setShowAddLoc(false)} aria-label="Close add location" />
          <aside className="drawer">
            <div className="drawer-head">
              <span className="ai-mark"><Icon name="map" /></span>
              <div><span>India Network</span><strong>Add New City / Facility</strong></div>
              <button className="icon-btn" onClick={() => setShowAddLoc(false)} aria-label="Close"><Icon name="close" /></button>
            </div>
            <div className="drawer-body">
              <p style={{ marginTop: 0 }}>Pick a preset Indian city or enter any city &amp; state—it will appear on the India map automatically.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {INDIA_CITY_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    className="secondary-btn"
                    style={{ height: 28, fontSize: 10, padding: '0 10px' }}
                    onClick={() => {
                      setLocName(p.name);
                      setLocDistrict(p.district);
                      setLocType(p.type);
                    }}
                  >
                    {p.name.split(' ')[0]}
                  </button>
                ))}
              </div>
              <form onSubmit={handleCreateLocation} style={{ display: 'grid', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>City / Facility Name</label>
                  <input required value={locName} onChange={(e) => setLocName(e.target.value)} placeholder="e.g., Kolkata Regional Hub" style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>State / District</label>
                    <input required value={locDistrict} onChange={(e) => setLocDistrict(e.target.value)} placeholder="e.g., West Bengal" style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Facility Type</label>
                    <select value={locType} onChange={(e) => setLocType(e.target.value)} style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }}>
                      <option value="PHC">PHC</option>
                      <option value="Community Hospital">Community Hospital</option>
                      <option value="District Hub">District Hub</option>
                      <option value="Rural Clinic">Rural Clinic</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="primary-btn full" disabled={savingLoc}>
                  {savingLoc ? 'Adding to India Map...' : 'Add Location to Map'}
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {showAddMed && (
        <div className="drawer-wrap">
          <button className="drawer-backdrop" onClick={() => setShowAddMed(false)} aria-label="Close add medicine" />
          <aside className="drawer">
            <div className="drawer-head">
              <span className="ai-mark"><Icon name="box" /></span>
              <div><span>Indian Formulary</span><strong>Add New Medicine</strong></div>
              <button className="icon-btn" onClick={() => setShowAddMed(false)} aria-label="Close"><Icon name="close" /></button>
            </div>
            <div className="drawer-body">
              <p style={{ marginTop: 0 }}>Register a new essential medicine across your healthcare network.</p>
              <form onSubmit={handleCreateMedicine} style={{ display: 'grid', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Medicine Name (Brand / Strength)</label>
                  <input required value={medName} onChange={(e) => setMedName(e.target.value)} placeholder="e.g., Pantoprazole 40mg (Pan-40)" style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Generic Name (IP)</label>
                  <input required value={medGeneric} onChange={(e) => setMedGeneric(e.target.value)} placeholder="e.g., Pantoprazole Sodium IP" style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Category</label>
                    <input required value={medCategory} onChange={(e) => setMedCategory(e.target.value)} style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Criticality Tier</label>
                    <select value={medTier} onChange={(e) => setMedTier(e.target.value)} style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }}>
                      <option value="critical_life_saving">Critical Life-Saving</option>
                      <option value="essential">Essential</option>
                      <option value="standard">Standard</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Unit</label>
                    <input required value={medUnit} onChange={(e) => setMedUnit(e.target.value)} placeholder="strips / vials / sachets" style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Initial Stock / Facility</label>
                    <input type="number" min={10} max={5000} required value={medStock} onChange={(e) => setMedStock(Number(e.target.value))} style={{ width: '100%', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-2)', fontSize: 12 }} />
                  </div>
                </div>
                <button type="submit" className="primary-btn full" disabled={savingMed}>
                  {savingMed ? 'Saving Medicine...' : 'Add Medicine to Network'}
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function DigitalTwin({
  facilities,
  medicines,
  title,
}: {
  facilities: Facility[];
  medicines: Medicine[];
  title: string;
}) {
  const [facilityId, setFacilityId] = useState<number>(facilities[2]?.id ?? facilities[0]?.id ?? 1);
  const [medicineId, setMedicineId] = useState<number>(medicines[0]?.id ?? 1);
  const [delay, setDelay] = useState(4);
  const [outbreak, setOutbreak] = useState(1.4);
  const [simResult, setSimResult] = useState<WhatIfResponse | null>(null);

  useEffect(() => {
    if (facilities.length === 0 || medicines.length === 0) return;
    let cancelled = false;
    api
      .runWhatIf({
        facility_id: facilityId,
        medicine_id: medicineId,
        delivery_delay_days: delay,
        outbreak_demand_multiplier: outbreak,
        transport_disrupted: delay >= 4,
        horizon_days: 30,
      })
      .then((res) => {
        if (!cancelled) setSimResult(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [facilityId, medicineId, delay, outbreak, facilities.length, medicines.length]);

  const dangerDay = simResult
    ? Math.max(1, Math.min(30, Math.round(simResult.simulated_days_to_stockout)))
    : Math.max(2, Math.round(13 - delay * 0.7 - outbreak * 3));

  const chartData = useMemo(() => {
    const pts = simResult?.trajectory ?? [];
    if (pts.length === 0) {
      const impact = delay * 3 + (outbreak - 1) * 22;
      return {
        maxStock: 100,
        baselinePath: 'M25 58 C150 62 245 75 340 85 S485 100 580 105',
        disruptedPath: `M25 58 C130 61 165 70 220 ${75 + impact * 0.25} S330 ${90 + impact * 0.65} 400 ${118 + impact * 0.8} S500 ${145 + impact} 580 175`,
        dangerX: Math.min(590, 25 + ((dangerDay - 1) / 29) * 565),
        dangerY: 165,
      };
    }

    const maxStock = Math.max(
      10,
      ...pts.map((p) => Math.max(p.baseline_stock, p.simulated_stock)),
    );
    const xAt = (i: number) => 25 + (i / Math.max(1, pts.length - 1)) * 565;
    const yAt = (val: number) => 200 - (Math.max(0, val) / maxStock) * 180;

    const baselinePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)} ${yAt(p.baseline_stock).toFixed(1)}`)
      .join(' ');
    const disruptedPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)} ${yAt(p.simulated_stock).toFixed(1)}`)
      .join(' ');

    const dIdx = Math.min(pts.length - 1, Math.max(0, dangerDay - 1));
    return {
      maxStock: Math.round(maxStock),
      baselinePath,
      disruptedPath,
      dangerX: xAt(dIdx),
      dangerY: yAt(pts[dIdx].simulated_stock),
    };
  }, [simResult, delay, outbreak, dangerDay]);

  return (
    <div className="view-enter twin-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <Icon name="twin" size={15} /> Scenario sandbox · live backend engine
          </div>
          <h1>{title}</h1>
          <p>Stress-test your supply network before the real world does.</p>
        </div>
        <button
          className="secondary-btn"
          onClick={() => {
            setDelay(4);
            setOutbreak(1.4);
          }}
        >
          Reset scenario
        </button>
      </div>
      <section className="twin-layout">
        <aside className="panel controls-panel">
          <div className="section-kicker">SCENARIO CONTROLS</div>
          <h2>Model disruption</h2>
          <p>Adjust conditions to see facility & network stock impact.</p>

          <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
            <select
              value={facilityId}
              onChange={(e) => setFacilityId(Number(e.target.value))}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--surface-2)',
                fontSize: 11,
                color: 'var(--text)',
              }}
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} — {f.name}
                </option>
              ))}
            </select>
            <select
              value={medicineId}
              onChange={(e) => setMedicineId(Number(e.target.value))}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--surface-2)',
                fontSize: 11,
                color: 'var(--text)',
              }}
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="slider-group">
            <div className="slider-head">
              <span>
                <Icon name="truck" /> Delivery delay
              </span>
              <strong>{delay} days</strong>
            </div>
            <input
              type="range"
              min="0"
              max="12"
              value={delay}
              onChange={(e) => setDelay(Number(e.target.value))}
              style={{ '--value': `${(delay / 12) * 100}%` } as React.CSSProperties}
            />
            <div className="range-labels">
              <span>On time</span>
              <span>+12 days</span>
            </div>
          </div>
          <div className="slider-group">
            <div className="slider-head">
              <span>
                <Icon name="alert" /> Outbreak multiplier
              </span>
              <strong>{outbreak.toFixed(1)}×</strong>
            </div>
            <input
              type="range"
              min="1"
              max="3"
              step=".1"
              value={outbreak}
              onChange={(e) => setOutbreak(Number(e.target.value))}
              style={{ '--value': `${((outbreak - 1) / 2) * 100}%` } as React.CSSProperties}
            />
            <div className="range-labels">
              <span>Baseline</span>
              <span>3× demand</span>
            </div>
          </div>
          <div className="scenario-note">
            <Icon name="spark" />
            <p>
              <strong>Digital Twin Guidance</strong>
              {simResult?.mitigation_recommendation ||
                'Delivery delay drives projected stockouts in this scenario.'}
            </p>
          </div>
        </aside>
        <div className="panel simulation-panel">
          <div className="simulation-head">
            <div>
              <div className="section-kicker">NETWORK STOCK PROJECTION</div>
              <h2>{simResult?.medicine_name || 'Essential medicines coverage'}</h2>
            </div>
            <div className="chart-legend">
              <span>
                <i className="base" />
                Baseline
              </span>
              <span>
                <i className="disrupt" />
                Disrupted
              </span>
            </div>
          </div>
          <div className="curve-wrap">
            <div className="y-labels">
              <span>{chartData.maxStock}</span>
              <span>{Math.round(chartData.maxStock * 0.75)}</span>
              <span>{Math.round(chartData.maxStock * 0.5)}</span>
              <span>{Math.round(chartData.maxStock * 0.25)}</span>
              <span>0</span>
            </div>
            <svg viewBox="0 0 610 220" className="twin-chart">
              <path className="chart-grid" d="M25 20H590M25 65H590M25 110H590M25 155H590M25 200H590" />
              <path className="baseline-line" d={chartData.baselinePath} />
              <path className="disrupted-line" d={chartData.disruptedPath} />
              <path className="danger-line" d={`M${chartData.dangerX.toFixed(1)} 20V200`} />
              <circle className="danger-point" cx={chartData.dangerX} cy={chartData.dangerY} r="6" />
            </svg>
            <div className="x-labels">
              <span>Day 1</span>
              <span>Day 8</span>
              <span>Day 15</span>
              <span>Day 22</span>
              <span>Day 30</span>
            </div>
          </div>
          <div className="impact-callout">
            <span className="impact-icon">
              <Icon name="alert" />
            </span>
            <div>
              <span>Simulated stockout threshold</span>
              <strong>
                Day {dangerDay} · {simResult?.facility_name || 'Target Facility'}
              </strong>
            </div>
            <b>
              {simResult ? Math.round(simResult.simulated_risk_score) : 78}
              <small>risk score</small>
            </b>
          </div>
          <div className="simulation-stats">
            <div>
              <span>Baseline runway</span>
              <strong>{simResult ? `${simResult.baseline_days_to_stockout}d` : '—'}</strong>
              <small>normal demand</small>
            </div>
            <div>
              <span>Simulated runway</span>
              <strong>{simResult ? `${simResult.simulated_days_to_stockout}d` : '—'}</strong>
              <small>under stress</small>
            </div>
            <div>
              <span>Runway shift</span>
              <strong className="green-text">
                {simResult ? `-${Math.max(0, simResult.stockout_date_shift_days)}d` : '—'}
              </strong>
              <small>advance warning</small>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function InventoryHealthView({
  facilities,
  medicines,
  predictions,
  offline,
  onQueueOffline,
  onRefresh,
  onNotify,
}: {
  facilities: Facility[];
  medicines: Medicine[];
  predictions: MedicineRiskPrediction[];
  offline: boolean;
  onQueueOffline: (item: OfflineQueueItem) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [facId, setFacId] = useState(facilities[2]?.id ?? facilities[0]?.id ?? 1);
  const [medId, setMedId] = useState(medicines[0]?.id ?? 1);
  const [delta, setDelta] = useState(-5);
  const [reason, setReason] = useState('Outpatient dispensing');

  const expiringLines = predictions.filter((p) => p.expiring_soon_stock > 0);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { facility_id: facId, medicine_id: medId, delta_quantity: delta, reason };
    if (offline) {
      onQueueOffline({ id: crypto.randomUUID(), kind: 'adjustment', payload, createdAt: new Date().toISOString() });
      onNotify('Saved to offline 2G queue — click Sync to upload.');
      return;
    }
    try {
      const res = await api.adjustInventory(payload);
      onNotify(`Inventory updated (${res.new_stock_quantity} units remaining).`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Stock adjustment failed');
    }
  };

  return (
    <div className="view-enter">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> FEFO Expiry Intelligence & Last-Mile Stock Log
          </div>
          <h1>Inventory health & expiry</h1>
          <p>Track expiring batches and record clinic dispensing even in offline 2G mode.</p>
        </div>
      </div>

      <section className="twin-layout">
        <aside className="panel controls-panel">
          <div className="section-kicker">QUICK STOCK LOG</div>
          <h2>Record dispensing / receipt</h2>
          <p>Automatically applies First-Expired, First-Out (FEFO) batch deduction.</p>
          <form onSubmit={handleAdjust} style={{ display: 'grid', gap: 12, marginTop: 16 }}>
            <select
              value={facId}
              onChange={(e) => setFacId(Number(e.target.value))}
              style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <select
              value={medId}
              onChange={(e) => setMedId(Number(e.target.value))}
              style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.unit})
                </option>
              ))}
            </select>
            <input
              type="number"
              value={delta}
              onChange={(e) => setDelta(Number(e.target.value))}
              style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
            />
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
            />
            <button type="submit" className="primary-btn full">
              {offline ? 'Queue Offline' : 'Update Stock'}
            </button>
          </form>
        </aside>

        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="section-kicker">EXPIRY INTELLIGENCE</div>
              <h2>Near-expiry batches (&le;30 days)</h2>
            </div>
          </div>
          <div className="medicine-header">
            <span>Medicine & facility</span>
            <span>Expiring</span>
            <span>Earliest expiry</span>
            <span>Status</span>
            <span />
          </div>
          <div>
            {expiringLines.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>
                No batches expiring within 30 days.
              </div>
            ) : (
              expiringLines.map((p) => (
                <div className="medicine-row" key={`exp-${p.facility_id}-${p.medicine_id}`}>
                  <span className="medicine-name">
                    <span className="status-ring watch">
                      <i />
                    </span>
                    <span>
                      <strong>{p.medicine_name}</strong>
                      <small>{p.facility_name}</small>
                    </span>
                  </span>
                  <span>
                    <strong>{p.expiring_soon_stock}</strong>
                    <small>{p.unit}</small>
                  </span>
                  <span>
                    <strong>{p.earliest_expiry_days ?? 24} days</strong>
                    <small>FEFO priority</small>
                  </span>
                  <span className="risk-score">
                    <b className="medium">Transfer</b>
                  </span>
                  <span />
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function TransfersAndIntelView({
  facilities,
  medicines,
  orders,
  reports,
  offline,
  user,
  onQueueOffline,
  onRefresh,
  onNotify,
}: {
  facilities: Facility[];
  medicines: Medicine[];
  orders: RedistributionRecommendation[];
  reports: CommunityReport[];
  offline: boolean;
  user: User;
  onQueueOffline: (item: OfflineQueueItem) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [facId, setFacId] = useState(facilities[2]?.id ?? facilities[0]?.id ?? 1);
  const [medId, setMedId] = useState(medicines[0]?.id ?? 1);
  const [repType, setRepType] = useState('demand_surge');
  const [severity, setSeverity] = useState('high');
  const [desc, setDesc] = useState('');

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim()) return;
    const payload = {
      facility_id: facId,
      medicine_id: medId,
      reporter_name: user.full_name,
      reporter_role: user.role.replace('_', ' '),
      report_type: repType,
      severity,
      description: desc,
    };
    if (offline) {
      onQueueOffline({ id: crypto.randomUUID(), kind: 'report', payload, createdAt: new Date().toISOString() });
      setDesc('');
      onNotify('Field report queued offline.');
      return;
    }
    try {
      await api.createCommunityReport(payload);
      setDesc('');
      onNotify('Community intelligence signal submitted.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Report failed');
    }
  };

  const handleVerify = async (id: number) => {
    try {
      await api.verifyCommunityReport(id);
      onNotify('Signal verified — ML outbreak forecasts updated.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Verification requires authority role');
    }
  };

  return (
    <div className="view-enter">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> Community Intelligence & Transfer Audit Log
          </div>
          <h1>Transfers & field intelligence</h1>
          <p>Verify frontline health worker signals and track executed redistributions.</p>
        </div>
      </div>

      <section className="twin-layout">
        <aside className="panel controls-panel">
          <div className="section-kicker">FIELD SIGNAL</div>
          <h2>Report local surge</h2>
          <p>Verified reports dynamically boost outbreak-aware ML demand forecasts.</p>
          <form onSubmit={submitReport} style={{ display: 'grid', gap: 10, marginTop: 14 }}>
            <select
              value={facId}
              onChange={(e) => setFacId(Number(e.target.value))}
              style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <select
              value={medId}
              onChange={(e) => setMedId(Number(e.target.value))}
              style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select
                value={repType}
                onChange={(e) => setRepType(e.target.value)}
                style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
              >
                <option value="demand_surge">Demand surge</option>
                <option value="disease_cluster">Disease cluster</option>
                <option value="delivery_delay">Delivery delay</option>
              </select>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                style={{ padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
              >
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <textarea
              rows={3}
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Describe local cluster or supply disruption..."
              style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: 11 }}
            />
            <button type="submit" className="primary-btn full">
              {offline ? 'Queue Signal Offline' : 'Submit Field Signal'}
            </button>
          </form>
        </aside>

        <div style={{ display: 'grid', gap: 16 }}>
          <div className="panel" style={{ padding: 20 }}>
            <div className="section-kicker">FRONTLINE REPORTS</div>
            <h2 style={{ marginBottom: 12 }}>Community intelligence stream</h2>
            <div style={{ display: 'grid', gap: 10 }}>
              {reports.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--surface-2)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700 }}>
                      {r.facility_name} · <span style={{ color: '#05B084' }}>{r.medicine_name || 'General'}</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{r.description}</div>
                    <div style={{ fontSize: 9, color: 'var(--faint)', marginTop: 4 }}>
                      {r.reporter_name} · {r.severity.toUpperCase()}
                    </div>
                  </div>
                  {r.verified ? (
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#059669', whiteSpace: 'nowrap' }}>✓ Verified</span>
                  ) : (
                    <button className="secondary-btn" style={{ height: 30, fontSize: 10 }} onClick={() => handleVerify(r.id)}>
                      Verify
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="panel" style={{ padding: 20 }}>
            <div className="section-kicker">AUDIT LOG</div>
            <h2 style={{ marginBottom: 12 }}>Executed redistributions ({orders.length})</h2>
            {orders.length === 0 ? (
              <p style={{ fontSize: 11, color: 'var(--muted)' }}>No transfers dispatched yet in this session.</p>
            ) : (
              orders.map((o) => (
                <div
                  key={o.id}
                  style={{
                    padding: 10,
                    borderBottom: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 11,
                  }}
                >
                  <span>
                    <strong>{o.medicine_name}</strong> ({o.quantity} {o.unit}) · {o.from_facility_name} → {o.to_facility_name}
                  </span>
                  <strong style={{ color: '#059669', textTransform: 'uppercase' }}>{o.status}</strong>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function LandingPage({
  summary,
  predictions,
  dark,
  language,
  onToggleTheme,
  onChangeLanguage,
  onNavigate,
}: {
  summary: DashboardSummary | null;
  predictions: MedicineRiskPrediction[];
  dark: boolean;
  language: string;
  onToggleTheme: () => void;
  onChangeLanguage: (lang: string) => void;
  onNavigate: (view: string) => void;
}) {
  const topCritical = predictions.find((p) => p.risk_level === 'critical') || predictions[0];
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const slideDuration = 7000;
  const totalSlides = 3;

  const faqs = [
    {
      q: 'How does MediSaathi predict medicine stockouts before they happen?',
      a: 'MediSaathi runs a scikit-learn Gradient Boosting Regressor on each facility’s historical dispensing records, cyclical calendar seasonality, rolling 7/14-day demand windows, patient visits, and verified community health worker outbreak signals to forecast 21 days ahead.',
    },
    {
      q: 'Does it work in rural PHCs with poor or no internet connectivity?',
      a: 'Yes. Health workers can toggle Offline / 2G Mode to log dispensing and submit field alerts into a local browser queue. When connectivity returns, one click on Sync reconciles the batch with the FastAPI backend.',
    },
    {
      q: 'How does Smart Redistribution prevent medicine expiry wastage?',
      a: 'Our optimizer pairs deficit clinics with nearby surplus hubs using Haversine distance, cold-chain compatibility, and First-Expired, First-Out (FEFO) batch prioritization—transferring near-expiry stock before it spoils.',
    },
    {
      q: 'Are AI predictions black-box, or can district authorities verify why an alert triggered?',
      a: 'Every prediction includes an Explainable AI breakdown showing the exact percentage contribution of four drivers: Lead-Time Coverage Gap, Demand Velocity & Seasonality, Outbreak & Field Intelligence, and Expiry Pressure.',
    },
    {
      q: 'Can authorities test supply chain shocks without modifying live inventory?',
      a: 'Yes. The Supply Chain Digital Twin sandbox lets authorities adjust supplier delivery delays and outbreak demand multipliers to simulate stockout dates and mitigation plans safely.',
    },
  ];

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => setSlide((s) => (s + 1) % totalSlides), slideDuration);
    return () => window.clearTimeout(t);
  }, [slide, paused]);

  useEffect(() => {
    const els = Array.from(document.querySelectorAll('.reveal'));
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: '0px 0px -30px 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const waveFill = dark ? '#071310' : '#F1EDEA';

  return (
    <div className="view-enter">
      {/* Floating Top Glass Navbar (ClinicaVoice style) */}
      <nav className="cv-nav-floating">
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <img src="/logo.png" alt="MediSaathi" style={{ width: 38, height: 38, objectFit: 'contain', filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.22))' }} />
          <div>
            <strong style={{ display: 'block', fontFamily: 'Manrope', fontSize: 17, fontWeight: 800, color: '#ffffff' }}>
              MediSaathi
            </strong>
            <small style={{ display: 'block', fontSize: 9, color: 'rgba(241, 237, 234, 0.8)' }}>
              Predict. Prevent. Protect.
            </small>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-6 text-xs font-semibold" style={{ color: 'rgba(241, 237, 234, 0.88)' }}>
          <a href="#stats-strip" style={{ color: 'inherit', textDecoration: 'none' }}>Highlights</a>
          <a href="#why-rxsentinel" style={{ color: 'inherit', textDecoration: 'none' }}>Why it matters</a>
          <a href="#workflow" style={{ color: 'inherit', textDecoration: 'none' }}>How it works</a>
          <a href="#faq" style={{ color: 'inherit', textDecoration: 'none' }}>FAQ</a>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <div className="language-switch" aria-label="Language selector">
            <button className={language === 'EN' ? 'active' : 'active'} onClick={() => onChangeLanguage('EN')}>{language}</button>
          </div>
          <button className="theme-btn" onClick={onToggleTheme} aria-label="Toggle theme">
            <Icon name={dark ? 'sun' : 'moon'} />
          </button>
          <button className="primary-btn" onClick={() => onNavigate('command')}>
            Open workspace <Icon name="arrow" size={15} />
          </button>
        </div>
      </nav>

      {/* FULL-VIEWPORT HERO CAROUSEL AT FIRST (ClinicaVoice exact layout) */}
      <section
        className="cv-hero"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        aria-roledescription="carousel"
        aria-label="MediSaathi highlights"
      >
        {/* Decorative spinning rings */}
        <div className="cv-ring-deco" style={{ width: 680, height: 680, right: -160, top: -160 }} />
        <div className="cv-ring-deco" style={{ width: 520, height: 520, left: -140, bottom: -140, animationDuration: '60s' }} />

        {/* SLIDE 1: Hero Headline + Floating Glass Metrics */}
        <div className={`cv-slide ${slide === 0 ? 'is-active' : 'is-hidden'}`} aria-hidden={slide !== 0}>
          <div
            style={{
              position: 'relative',
              maxWidth: 1220,
              margin: '0 auto',
              height: '100%',
              display: 'grid',
              alignItems: 'center',
              padding: '90px 28px 110px',
            }}
          >
            <div className={slide === 0 ? 'animate-rise' : ''} style={{ maxWidth: 660 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 14px',
                  borderRadius: 99,
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.28)',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.4px',
                }}
              >
                <span className="live-dot" style={{ background: '#ffffff' }} />
                Predictive AI for Rural Clinics &amp; District Hubs
              </span>

              <h1
                style={{
                  fontFamily: 'Manrope, sans-serif',
                  fontSize: 'clamp(42px, 5.4vw, 72px)',
                  lineHeight: 0.98,
                  letterSpacing: '-1.8px',
                  fontWeight: 800,
                  margin: '18px 0 18px',
                }}
              >
                Predict Stockouts.
                <br />
                Protect Every Clinic.
              </h1>

              <p style={{ fontSize: 16, lineHeight: 1.6, color: 'rgba(255,255,255,0.9)', maxWidth: 520, margin: '0 0 28px' }}>
                21-day machine learning demand forecasting, explainable risk alerts, and FEFO redistribution—built for
                last-mile primary health centres.
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <button
                  onClick={() => onNavigate('command')}
                  style={{
                    height: 48,
                    padding: '0 24px',
                    borderRadius: 12,
                    border: 0,
                    background: '#F1EDEA',
                    color: '#03694e',
                    fontWeight: 800,
                    fontSize: 13,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    boxShadow: '0 12px 28px rgba(0,0,0,0.18)',
                  }}
                >
                  Open workspace <Icon name="arrow" size={16} />
                </button>
                <button
                  onClick={() => onNavigate('twin')}
                  className="cv-glass-dark"
                  style={{
                    height: 48,
                    padding: '0 22px',
                    borderRadius: 12,
                    color: 'white',
                    fontWeight: 700,
                    fontSize: 13,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                >
                  <Icon name="twin" size={16} /> Try Digital Twin
                </button>
              </div>
            </div>

            {/* Floating Medicine Visual + Glass Card on Right (ClinicaVoice style) */}
            <div
              className={`hidden lg:block ${slide === 0 ? 'animate-rise' : ''}`}
              style={{
                position: 'absolute',
                right: 32,
                top: '18%',
                width: 360,
                animationDelay: '.22s',
              }}
            >
              <img
                src="/images/medicines.svg"
                alt="Essential medicines and sterile vials"
                className="cv-glass-dark"
                style={{ width: '100%', borderRadius: 24, padding: 10 }}
              />
              <div
                className="cv-glass-dark animate-float"
                style={{
                  marginTop: -42,
                  marginLeft: 24,
                  marginRight: 16,
                  borderRadius: 18,
                  padding: 16,
                  position: 'relative',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.2)',
                      display: 'grid',
                      placeItems: 'center',
                      flex: 'none',
                    }}
                  >
                    <strong style={{ fontSize: 18, fontFamily: 'Manrope' }}>94%</strong>
                  </div>
                  <div>
                    <strong style={{ fontSize: 15, fontFamily: 'Manrope', display: 'block' }}>Explainable AI</strong>
                    <p style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.88)', margin: '3px 0 0', lineHeight: 1.4 }}>
                      Every alert shows its exact 4 drivers—never a black box.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SLIDE 2: Split 2-Column Live Stockout Readiness Card + Headline */}
        <div className={`cv-slide ${slide === 1 ? 'is-active' : 'is-hidden'}`} aria-hidden={slide !== 1}>
          <div
            style={{
              position: 'relative',
              maxWidth: 1220,
              margin: '0 auto',
              height: '100%',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              alignItems: 'center',
              gap: 32,
              padding: '90px 28px 110px',
            }}
          >
            <div className={`cv-glass-dark ${slide === 1 ? 'animate-rise' : ''}`} style={{ borderRadius: 22, padding: 20 }}>
              <img
                src="/images/coldchain.svg"
                alt="Cold chain medicine carrier"
                style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 14, marginBottom: 14 }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <span style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 1, opacity: 0.85 }}>
                    LIVE STOCKOUT CHECK
                  </span>
                  <strong style={{ display: 'block', fontSize: 16, fontFamily: 'Manrope' }}>
                    {topCritical?.facility_name || 'Kalyanpur Primary Health Centre'}
                  </strong>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    background: '#F1EDEA',
                    color: '#03694e',
                    padding: '5px 11px',
                    borderRadius: 10,
                  }}
                >
                  {topCritical ? `${Math.round(topCritical.risk_score)}% Risk` : '92% Risk'}
                </span>
              </div>

              <div style={{ background: 'rgba(0,0,0,0.18)', borderRadius: 14, padding: 14, display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                  <span>{topCritical?.medicine_name || 'Oxytocin 10 IU/ml'}</span>
                  <span style={{ color: '#fda4af' }}>
                    {topCritical ? `${topCritical.days_until_stockout} days left` : '3.2 days left'}
                  </span>
                </div>
                <p style={{ fontSize: 11, opacity: 0.9, margin: 0, lineHeight: 1.5 }}>
                  {topCritical?.explanation_summary ||
                    'Stock runway is below supplier lead time. FEFO transfer ready from District Hub.'}
                </p>
              </div>
            </div>

            <div className={slide === 1 ? 'animate-rise' : ''} style={{ animationDelay: '.15s' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '5px 12px',
                  borderRadius: 99,
                  background: 'rgba(255,255,255,0.16)',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                Smart FEFO Redistribution
              </span>
              <h2
                style={{
                  fontFamily: 'Manrope, sans-serif',
                  fontSize: 'clamp(38px, 4.8vw, 64px)',
                  lineHeight: 0.98,
                  letterSpacing: '-1.4px',
                  fontWeight: 800,
                  margin: '16px 0 16px',
                }}
              >
                Stocks Flow.
                <br />
                Care Continues.
              </h2>
              <p style={{ fontSize: 15, lineHeight: 1.6, opacity: 0.92, maxWidth: 460, margin: '0 0 24px' }}>
                Automatically match surplus district depots with rural clinics running low—saving near-expiry batches
                and emergency procurement costs.
              </p>
              <button
                onClick={() => onNavigate('map')}
                style={{
                  height: 46,
                  padding: '0 22px',
                  borderRadius: 12,
                  border: 0,
                  background: '#F1EDEA',
                  color: '#03694e',
                  fontWeight: 800,
                  fontSize: 13,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                Open Redistribution Map <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* SLIDE 3: Digital Twin & Last-Mile 2G Sync */}
        <div className={`cv-slide ${slide === 2 ? 'is-active' : 'is-hidden'}`} aria-hidden={slide !== 2}>
          <div
            style={{
              position: 'relative',
              maxWidth: 1120,
              margin: '0 auto',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              padding: '90px 28px 110px',
            }}
          >
            <span
              style={{
                padding: '6px 14px',
                borderRadius: 99,
                background: 'rgba(255,255,255,0.16)',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              Digital Twin &amp; Offline-First 2G Sync
            </span>
            <h2
              style={{
                fontFamily: 'Manrope, sans-serif',
                fontSize: 'clamp(40px, 5.2vw, 68px)',
                lineHeight: 0.98,
                letterSpacing: '-1.6px',
                fontWeight: 800,
                margin: '16px 0 18px',
              }}
            >
              Simulate Shocks.
              <br />
              Sync Anywhere.
            </h2>
            <p style={{ fontSize: 16, lineHeight: 1.6, opacity: 0.92, maxWidth: 560, margin: '0 0 28px' }}>
              Stress-test delivery delays and disease surges in our Digital Twin sandbox, while rural health workers
              log dispensing offline on 2G connections.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
              <img
                src="/images/clinic.svg"
                alt="Rural primary health clinic forecasting tablet"
                className="cv-glass-dark hidden sm:block"
                style={{ width: 220, borderRadius: 16, padding: 6 }}
              />
              <button
                onClick={() => onNavigate('twin')}
                style={{
                  height: 46,
                  padding: '0 22px',
                  borderRadius: 12,
                  border: 0,
                  background: '#F1EDEA',
                  color: '#03694e',
                  fontWeight: 800,
                  fontSize: 13,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                Launch Digital Twin <Icon name="arrow" size={16} />
              </button>
              <button
                onClick={() => onNavigate('inventory')}
                className="cv-glass-dark"
                style={{
                  height: 46,
                  padding: '0 22px',
                  borderRadius: 12,
                  color: 'white',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Try Offline 2G Stock Log
              </button>
            </div>
          </div>
        </div>

        {/* Left / Right Circular Glass Arrows */}
        <button
          className="cv-arrow-btn cv-glass-dark hidden md:grid"
          style={{ left: 20 }}
          onClick={() => setSlide((s) => (s - 1 + totalSlides) % totalSlides)}
          aria-label="Previous slide"
        >
          <span style={{ transform: 'rotate(180deg)', display: 'inline-flex' }}>
            <Icon name="chevron" size={20} />
          </span>
        </button>
        <button
          className="cv-arrow-btn cv-glass-dark hidden md:grid"
          style={{ right: 20 }}
          onClick={() => setSlide((s) => (s + 1) % totalSlides)}
          aria-label="Next slide"
        >
          <Icon name="chevron" size={20} />
        </button>

        {/* Bottom Progress Pill Indicators */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 34,
            zIndex: 25,
            display: 'flex',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          {[0, 1, 2].map((idx) => (
            <button
              key={idx}
              onClick={() => setSlide(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              style={{
                position: 'relative',
                height: 10,
                width: slide === idx ? 48 : 10,
                borderRadius: 99,
                border: 0,
                padding: 0,
                overflow: 'hidden',
                cursor: 'pointer',
                background: slide === idx ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.55)',
                transition: 'width 0.45s ease',
              }}
            >
              {slide === idx && (
                <span
                  key={`${slide}-${paused}`}
                  style={{
                    position: 'absolute',
                    inset: '0 auto 0 0',
                    background: '#ffffff',
                    width: paused ? '100%' : undefined,
                    animation: paused ? undefined : `progressbar ${slideDuration}ms linear forwards`,
                  }}
                />
              )}
            </button>
          ))}
        </div>

        {/* Curved Layered Wave Bottom (ClinicaVoice signature) */}
        <svg
          viewBox="0 0 1440 820"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 15 }}
        >
          <path d="M-40 820C140 660 440 600 780 670s500 30 700-80v230Z" fill={waveFill} fillOpacity="0.16" />
          <path d="M-40 820C180 710 460 665 780 725s480 20 700-65v160Z" fill={waveFill} />
        </svg>
      </section>

      {/* BELOW-THE-FOLD: 4-Column Stats Bar + Sections */}
      <div className="landing-wrap">
        <section id="stats-strip" className="panel reveal" style={{ marginBottom: 42, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            {[
              { v: `${summary?.facilities_count ?? 6}`, l: 'rural & district facilities connected live' },
              { v: '21 days', l: 'ahead ML demand & stockout forecasting' },
              { v: `₹${Math.round((summary?.potential_savings_usd ?? 140) * 84).toLocaleString('en-IN')}`, l: 'projected savings via FEFO redistribution' },
              { v: '2G', l: 'offline-first sync for low-bandwidth clinics' },
            ].map((stat, i) => (
              <div
                key={stat.v}
                style={{
                  padding: '22px 20px',
                  borderRight: i < 3 ? '1px solid var(--border-subtle)' : undefined,
                }}
              >
                <strong style={{ display: 'block', fontSize: 28, fontFamily: 'Manrope', fontWeight: 800, color: '#05B084' }}>
                  {stat.v}
                </strong>
                <span style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.4, display: 'block', marginTop: 4 }}>
                  {stat.l}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section id="why-rxsentinel" style={{ marginBottom: 44 }}>
          <div className="reveal" style={{ textAlign: 'center', marginBottom: 22 }}>
            <span className="section-kicker">THE LAST-MILE GAP</span>
            <h2 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>Why rural clinics face preventable stockouts</h2>
          </div>
          <div className="pillar-grid">
            <article className="pillar-card glass-surface reveal reveal-d1">
              <span className="section-kicker">01 · REACTIVE LOGS</span>
              <h3>Shortages discovered too late</h3>
              <p>Conventional registers only record stock after shelves are empty, forcing costly emergency spot orders.</p>
            </article>
            <article className="pillar-card glass-surface reveal reveal-d2">
              <span className="section-kicker">02 · SILOED SURPLUS</span>
              <h3>Expiring batches sit unused nearby</h3>
              <p>District hubs hold surplus or near-expiry medicines while rural PHCs 20 km away run dry.</p>
            </article>
            <article className="pillar-card glass-surface reveal reveal-d3">
              <span className="section-kicker">03 · BLIND SIGNALS</span>
              <h3>Outbreaks hit before reorders</h3>
              <p>Frontline ASHA &amp; nurse reports of fever or diarrhea clusters rarely reach supply coordinators in time.</p>
            </article>
          </div>
        </section>

        <section id="workflow" style={{ marginBottom: 44 }}>
          <div className="reveal" style={{ textAlign: 'center', marginBottom: 22 }}>
            <span className="section-kicker">END-TO-END WORKFLOW</span>
            <h2 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>From clinic log to zero-stockout protection</h2>
          </div>
          <div className="pillar-grid">
            <article className="pillar-card glass-surface reveal reveal-d1" onClick={() => onNavigate('command')}>
              <div className="kpi-icon green" style={{ position: 'static' }}>
                <Icon name="spark" />
              </div>
              <h3>01 · Predict</h3>
              <p>ML forecasts daily demand 21 days ahead and explains every risk score across 4 transparent drivers.</p>
            </article>
            <article className="pillar-card glass-surface reveal reveal-d2" onClick={() => onNavigate('map')}>
              <div className="kpi-icon green" style={{ position: 'static' }}>
                <Icon name="map" />
              </div>
              <h3>02 · Prevent</h3>
              <p>Smart redistribution matches surplus depots to deficit clinics with 1-click FEFO dispatch approval.</p>
            </article>
            <article className="pillar-card glass-surface reveal reveal-d3" onClick={() => onNavigate('twin')}>
              <div className="kpi-icon green" style={{ position: 'static' }}>
                <Icon name="twin" />
              </div>
              <h3>03 · Protect</h3>
              <p>Digital Twin stress-tests delays &amp; outbreaks while offline 2G sync keeps every clinic connected.</p>
            </article>
          </div>
        </section>

        <section id="faq" style={{ marginBottom: 44 }}>
          <div className="reveal" style={{ textAlign: 'center', marginBottom: 22 }}>
            <span className="section-kicker">FREQUENTLY ASKED QUESTIONS</span>
            <h2 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>Common questions from health authorities</h2>
          </div>
          <div className="faq-list">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className={`faq-item glass-surface reveal ${idx % 3 === 0 ? 'reveal-d1' : idx % 3 === 1 ? 'reveal-d2' : 'reveal-d3'} ${isOpen ? 'open' : ''}`}>
                  <button className="faq-q" onClick={() => setOpenFaq(isOpen ? null : idx)} aria-expanded={isOpen}>
                    <span>{item.q}</span>
                    <span className="faq-chevron">
                      <Icon name="chevron" size={18} />
                    </span>
                  </button>
                  {isOpen && <div className="faq-a">{item.a}</div>}
                </div>
              );
            })}
          </div>
        </section>

        <section
          className="panel reveal"
          style={{
            padding: '28px 26px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div>
            <span className="section-kicker">READY FOR DISTRICT DEPLOYMENT</span>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Explore the live MediSaathi workspace</h2>
            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0' }}>
              Switch between District Authority, Supply Coordinator, Facility Admin, and Inventory Manager roles.
            </p>
          </div>
          <button className="primary-btn" style={{ height: 44, padding: '0 22px', fontSize: 12 }} onClick={() => onNavigate('command')}>
            Open workspace <Icon name="arrow" size={16} />
          </button>
        </section>

        <footer style={{ textAlign: 'center', marginTop: 28, fontSize: 11, color: 'var(--muted)' }}>
          MediSaathi · Predict. Prevent. Protect. · Last-Mile Healthcare Supply Intelligence
        </footer>
      </div>
    </div>
  );
}

const SNAPSHOT_KEY = 'medisaathi_snapshot';

function readSnapshot<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed[key] ?? fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [view, setView] = useState(() => sessionStorage.getItem('medisaathi_view') || 'landing');
  const [slideDir, setSlideDir] = useState<'forward' | 'back'>('forward');
  const [dark, setDark] = useState(() => localStorage.getItem('rxsentinel_theme') === 'dark');
  const [language, setLanguage] = useState('EN');
  const [offline, setOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [explain, setExplain] = useState<MedicineRiskPrediction | null>(null);
  const [showBrief, setShowBrief] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [mapFocus, setMapFocus] = useState<{ facilityId: number; medicineId: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(() => readSnapshot<User | null>('user', null));
  const [summary, setSummary] = useState<DashboardSummary | null>(() => readSnapshot<DashboardSummary | null>('summary', null));
  const [facilities, setFacilities] = useState<Facility[]>(() => readSnapshot<Facility[]>('facilities', []));
  const [medicines, setMedicines] = useState<Medicine[]>(() => readSnapshot<Medicine[]>('medicines', []));
  const [predictions, setPredictions] = useState<MedicineRiskPrediction[]>(() => readSnapshot<MedicineRiskPrediction[]>('predictions', []));
  const [recommendations, setRecommendations] = useState<RedistributionRecommendation[]>(() => readSnapshot<RedistributionRecommendation[]>('recommendations', []));
  const [orders, setOrders] = useState<RedistributionRecommendation[]>(() => readSnapshot<RedistributionRecommendation[]>('orders', []));
  const [reports, setReports] = useState<CommunityReport[]>(() => readSnapshot<CommunityReport[]>('reports', []));

  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('rxsentinel_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(offlineQueue));
  }, [offlineQueue]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  const loadAll = useCallback(async () => {
    if (!api.getToken()) return;
    const [sum, facs, meds, preds, recs, ords, reps] = await Promise.all([
      api.getSummary(),
      api.getFacilities(),
      api.getMedicines(),
      api.getPredictions(),
      api.getRedistributionRecommendations(),
      api.getRedistributionOrders(),
      api.getCommunityReports(),
    ]);
    setSummary(sum);
    setFacilities(facs);
    setMedicines(meds);
    setPredictions(preds);
    setRecommendations(recs);
    setOrders(ords);
    setReports(reps);
    try {
      localStorage.setItem(
        SNAPSHOT_KEY,
        JSON.stringify({
          summary: sum,
          facilities: facs,
          medicines: meds,
          predictions: preds,
          recommendations: recs,
          orders: ords,
          reports: reps,
        }),
      );
    } catch {
      // Ignore quota errors
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      if (api.getToken()) {
        try {
          const [me] = await Promise.all([api.getMe(), loadAll()]);
          setUser(me);
          return;
        } catch {
          api.setToken(null);
        }
      }
      try {
        const res = await api.login('district', 'demo123');
        setUser(res.user);
        await loadAll();
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Backend connection failed');
      }
    };
    init();
  }, [loadAll]);

  const switchRole = async (username: string) => {
    try {
      const res = await api.login(username, 'demo123');
      setUser(res.user);
      await loadAll();
      notify(`Switched persona to ${res.user.full_name}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Role switch failed');
    }
  };

  const switchView = (id: string) => {
    setSlideDir(id === 'landing' ? 'back' : 'forward');
    setView(id);
    sessionStorage.setItem('medisaathi_view', id);
    setExplain(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const sync = async () => {
    setSyncing(true);
    try {
      if (offlineQueue.length > 0) {
        const adjustments = offlineQueue.filter((i) => i.kind === 'adjustment').map((i) => i.payload);
        const queuedReports = offlineQueue.filter((i) => i.kind === 'report').map((i) => i.payload);
        const res = await api.syncOfflineBatch({ adjustments, reports: queuedReports });
        setOfflineQueue([]);
        setOffline(false);
        await loadAll();
        notify(`Synced ${res.synced_adjustments} stock updates & ${res.synced_reports} signals!`);
      } else {
        await loadAll();
        notify('All facility telemetry synced.');
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Sync failed');
    } finally {
      window.setTimeout(() => setSyncing(false), 650);
    }
  };

  const handleDispatch = async (rec: RedistributionRecommendation) => {
    await api.dispatchRedistribution(rec);
    notify(`Dispatched ${rec.quantity} ${rec.unit} of ${rec.medicine_name} to ${rec.to_facility_name}`);
    void loadAll();
  };

  const handleResetWorkspace = async () => {
    if (resetting) return;
    setResetting(true);
    // Optimistically strip custom LOC-* facilities immediately for instant visual feedback
    setFacilities((prev) => prev.filter((f) => !f.code.startsWith('LOC-')));
    setOrders([]);
    try {
      const data = await api.resetWorkspace();
      localStorage.removeItem(QUEUE_KEY);
      setOfflineQueue([]);
      setSummary(data.summary);
      setFacilities(data.facilities);
      setMedicines(data.medicines);
      setPredictions(data.predictions);
      setRecommendations(data.recommendations);
      setOrders(data.orders);
      setReports(data.reports);
      try {
        localStorage.setItem(
          SNAPSHOT_KEY,
          JSON.stringify({
            summary: data.summary,
            facilities: data.facilities,
            medicines: data.medicines,
            predictions: data.predictions,
            recommendations: data.recommendations,
            orders: data.orders,
            reports: data.reports,
          }),
        );
      } catch {
        // ignore
      }
      notify('Workspace reset — built-in 9 Indian cities preserved.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Reset failed');
    } finally {
      setResetting(false);
    }
  };

  const copy = LANG_COPY[language] || LANG_COPY.EN;
  const riskBadgeCount = (summary?.critical_alerts ?? 0) + (summary?.high_risk_alerts ?? 0);
  const initials = user?.full_name
    ? user.full_name
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'AM';

  return (
    <div className={dark ? 'app dark' : 'app'}>
      <div className="liquid-orb one" aria-hidden="true" />
      <div className="liquid-orb two" aria-hidden="true" />

      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 80,
            right: 24,
            zIndex: 60,
            background: '#05B084',
            color: 'white',
            padding: '10px 16px',
            borderRadius: 12,
            fontSize: 12,
            fontWeight: 600,
            boxShadow: '0 10px 26px rgba(5,176,132,.32)',
          }}
        >
          {toast}
        </div>
      )}

      {view === 'landing' ? (
        <div key="landing-page" className={slideDir === 'back' ? 'slide-back' : 'view-enter'}>
          <LandingPage
            summary={summary}
            predictions={predictions}
            dark={dark}
            language={language}
            onToggleTheme={() => setDark(!dark)}
            onChangeLanguage={setLanguage}
            onNavigate={switchView}
          />
        </div>
      ) : (
        <div key={`workspace-${view}`} className="slide-forward">
      <aside className="sidebar">
        <button className="brand" onClick={() => switchView('landing')}>
          <img src="/logo.png" alt="MediSaathi" style={{ width: 38, height: 38, objectFit: "contain", borderRadius: 10, background: "rgba(255,255,255,0.92)", padding: 3 }} />
          <span>
            <strong>MediSaathi</strong>
            <small>Predict. Prevent. Protect.</small>
          </span>
        </button>
        <nav>
          <span className="nav-label">INTELLIGENCE</span>
          {navItems.map((item) => (
            <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => switchView(item.id)}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.id === 'command' && riskBadgeCount > 0 && <b>{riskBadgeCount}</b>}
            </button>
          ))}
          <span className="nav-label second">OPERATIONS</span>
          {opsItems.map((item) => (
            <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => switchView(item.id)}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-status">
          <span className="system-ring">
            <i />
          </span>
          <div>
            <strong>System healthy</strong>
            <small>
              {facilities.length} of {facilities.length} online
            </small>
          </div>
        </div>
        <div className="profile">
          <span>{initials}</span>
          <div>
            <strong>{user?.full_name || 'Dr. Arvind Mehta'}</strong>
            <small style={{ textTransform: 'capitalize' }}>
              {user?.role.replace('_', ' ') || 'District authority'}
            </small>
          </div>
          <select
            value={user?.username || 'district'}
            onChange={(e) => switchRole(e.target.value)}
            aria-label="Switch Role"
            style={{
              background: '#132332',
              color: '#91a4b5',
              border: '1px solid #25394a',
              borderRadius: 6,
              fontSize: 9,
              padding: '3px 4px',
              maxWidth: 72,
            }}
          >
            {DEMO_ROLES.map((r) => (
              <option key={r.username} value={r.username}>
                {r.username}
              </option>
            ))}
          </select>
        </div>
      </aside>

      <main>
        <header>
          <div className="mobile-brand">
            <img src="/logo.png" alt="MediSaathi" style={{ width: 34, height: 34, objectFit: "contain", borderRadius: 9, background: "rgba(255,255,255,0.92)", padding: 2 }} />
            <strong>MediSaathi</strong>
          </div>
          <div className="header-context">
            <span>India Health Supply Network</span>
            <i />
            <strong>{new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short' })}</strong>
          </div>
          <div className="header-actions">
            <button
              className="secondary-btn"
              onClick={handleResetWorkspace}
              disabled={resetting}
              title="Reset edits & newly added cities (keeps built-in 9 Indian cities)"
              style={{ height: 34, padding: '0 12px', fontSize: 10 }}
            >
              <Icon name="sync" size={14} />
              {resetting ? 'Resetting...' : 'Reset'}
            </button>
            <div className="language-switch" aria-label="Language selector">
              <button className="active" onClick={() => setLanguage('EN')}>EN</button>
            </div>
            <button className="theme-btn" onClick={() => setDark(!dark)} aria-label="Toggle theme">
              <Icon name={dark ? 'sun' : 'moon'} />
            </button>
            <button
              className="notification-btn"
              onClick={() => setShowAlerts(true)}
              aria-label="Notifications"
              title="View critical & high-risk alerts"
            >
              <Icon name="alert" />
              {riskBadgeCount > 0 && <i />}
            </button>
          </div>
        </header>

        <div className="content">
          {view === 'command' && (
            <CommandCenter
              predictions={predictions}
              summary={summary}
              title={copy.commandTitle}
              briefBtn={copy.briefBtn}
              onExplain={setExplain}
              onOpenBrief={() => setShowBrief(true)}
            />
          )}
          {view === 'map' && (
            <NetworkMap
              facilities={facilities}
              medicines={medicines}
              predictions={predictions}
              recommendations={recommendations}
              dark={dark}
              title={copy.mapTitle}
              initialFocus={mapFocus}
              onDispatch={handleDispatch}
              onAddFacility={(fac) => setFacilities((prev) => [...prev, fac])}
              onRefresh={loadAll}
              onNotify={notify}
            />
          )}
          {view === 'twin' && <DigitalTwin facilities={facilities} medicines={medicines} title={copy.twinTitle} />}
          {view === 'inventory' && (
            <InventoryHealthView
              facilities={facilities}
              medicines={medicines}
              predictions={predictions}
              offline={offline}
              onQueueOffline={(item) => setOfflineQueue((q) => [...q, item])}
              onRefresh={loadAll}
              onNotify={notify}
            />
          )}
          {view === 'transfers' && user && (
            <TransfersAndIntelView
              facilities={facilities}
              medicines={medicines}
              orders={orders}
              reports={reports}
              offline={offline}
              user={user}
              onQueueOffline={(item) => setOfflineQueue((q) => [...q, item])}
              onRefresh={loadAll}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      <div className="last-mile">
        <button className={`offline-pill ${offline ? 'active' : ''}`} onClick={() => setOffline(!offline)}>
          <span />
          <strong>{offline ? `Offline mode (${offlineQueue.length})` : '2G optimized'}</strong>
        </button>
        <button className={`sync-btn ${syncing ? 'syncing' : ''}`} onClick={sync} aria-label="Sync now">
          <Icon name="sync" />
        </button>
      </div>

      <div className="mobile-nav">
        {[...navItems, ...opsItems].map((item) => (
          <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => switchView(item.id)}>
            <Icon name={item.icon} />
            <span>{item.label.split(' ')[0]}</span>
          </button>
        ))}
      </div>
        </div>
      )}

      <ExplainDrawer
        item={explain}
        onClose={() => setExplain(null)}
        onReviewTransfer={(item) => {
          setExplain(null);
          setMapFocus({ facilityId: item.facility_id, medicineId: item.medicine_id });
          switchView('map');
        }}
      />

      {showAlerts && (
        <div className="drawer-wrap">
          <button className="drawer-backdrop" onClick={() => setShowAlerts(false)} aria-label="Close alerts" />
          <aside className="drawer">
            <div className="drawer-head">
              <span className="ai-mark" style={{ background: 'linear-gradient(135deg, #e11d48, #be123c)' }}>
                <Icon name="alert" />
              </span>
              <div>
                <span>Early Warning</span>
                <strong>Live Stockout Alerts ({riskBadgeCount})</strong>
              </div>
              <button className="icon-btn" onClick={() => setShowAlerts(false)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <div className="drawer-body">
              <p style={{ marginTop: 0 }}>Click any alert to inspect its AI risk drivers or review redistribution.</p>
              <div style={{ display: 'grid', gap: 10 }}>
                {predictions
                  .filter((p) => p.risk_level === 'critical' || p.risk_level === 'high')
                  .slice(0, 10)
                  .map((p) => (
                    <button
                      key={`notif-${p.facility_id}-${p.medicine_id}`}
                      onClick={() => {
                        setShowAlerts(false);
                        setExplain(p);
                      }}
                      className="glass-surface"
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <strong style={{ display: 'block', fontSize: 12 }}>{p.medicine_name}</strong>
                        <small style={{ fontSize: 10, color: 'var(--muted)' }}>
                          {p.facility_name} · {p.days_until_stockout}d left
                        </small>
                      </div>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: p.risk_level === 'critical' ? '#e11d48' : '#b45309',
                          textTransform: 'uppercase',
                        }}
                      >
                        {p.risk_level}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {showBrief && (
        <div className="drawer-wrap">
          <button className="drawer-backdrop" onClick={() => setShowBrief(false)} aria-label="Close morning brief" />
          <aside className="drawer">
            <div className="drawer-head">
              <span className="ai-mark">
                <Icon name="spark" />
              </span>
              <div>
                <span>MediSaathi AI</span>
                <strong>District Morning Brief</strong>
              </div>
              <button className="icon-btn" onClick={() => setShowBrief(false)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <div className="drawer-body">
              <h2>Top Priority Actions</h2>
              <p>Generated from live ML forecasts, FEFO expiry windows, and verified field signals.</p>
              <div style={{ display: 'grid', gap: 12 }}>
                {predictions.slice(0, 4).map((p) => (
                  <div className="recommendation" key={`brief-${p.facility_id}-${p.medicine_id}`} style={{ marginBottom: 0 }}>
                    <span>
                      <Icon name="alert" />
                    </span>
                    <div>
                      <strong>
                        {p.medicine_name} · {p.facility_name}
                      </strong>
                      <p>{p.explanation_summary}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 18 }}>
                <button
                  className="secondary-btn"
                  style={{ height: 44 }}
                  onClick={() => {
                    const text = predictions
                      .slice(0, 5)
                      .map((p, i) => `${i + 1}. ${p.medicine_name} (${p.facility_name}): ${p.explanation_summary}`)
                      .join('\n');
                    navigator.clipboard?.writeText(text);
                    notify('Morning brief copied to clipboard!');
                  }}
                >
                  Copy Brief
                </button>
                <button
                  className="primary-btn"
                  style={{ height: 44 }}
                  onClick={() => {
                    setShowBrief(false);
                    switchView('map');
                  }}
                >
                  Open Map <Icon name="arrow" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

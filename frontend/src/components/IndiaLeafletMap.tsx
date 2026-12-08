import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Facility, MedicineRiskPrediction, RedistributionRecommendation } from '../types';

interface Props {
  facilities: Facility[];
  predictions: MedicineRiskPrediction[];
  recommendations: RedistributionRecommendation[];
  dark: boolean;
  mode: 'network' | 'heatmap';
  selectedCode: string;
  selectedMedicineId: number | null;
  onSelectFacility: (code: string) => void;
}

export const IndiaLeafletMap: React.FC<Props> = ({
  facilities,
  predictions,
  recommendations,
  dark,
  mode,
  selectedCode,
  selectedMedicineId,
  onSelectFacility,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const onSelectRef = useRef(onSelectFacility);
  onSelectRef.current = onSelectFacility;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.8, 80.2],
      zoom: 5,
      minZoom: 4,
      maxZoom: 12,
      zoomControl: true,
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const t1 = window.setTimeout(() => map.invalidateSize(), 60);
    const t2 = window.setTimeout(() => map.invalidateSize(), 600);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
  }, [dark]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    map.invalidateSize();
    group.clearLayers();

    const facilityStatus = (facId: number): 'surplus' | 'critical' | 'balanced' => {
      const fp = predictions.filter(
        (p) => p.facility_id === facId && (selectedMedicineId === null || p.medicine_id === selectedMedicineId),
      );
      if (fp.some((p) => p.risk_level === 'critical')) return 'critical';
      if (fp.length > 0 && fp.every((p) => p.days_until_stockout > 20)) return 'surplus';
      return 'balanced';
    };

    const colorFor: Record<string, string> = {
      critical: '#e11d48',
      surplus: '#05B084',
      balanced: '#0ea5e9',
    };

    const visibleRecs = recommendations.filter(
      (r) => selectedMedicineId === null || r.medicine_id === selectedMedicineId,
    );

    if (mode === 'network') {
      visibleRecs.slice(0, 6).forEach((rec) => {
        const fromFac = facilities.find((f) => f.id === rec.from_facility_id);
        const toFac = facilities.find((f) => f.id === rec.to_facility_id);
        if (!fromFac || !toFac) return;
        const line = L.polyline(
          [
            [fromFac.latitude, fromFac.longitude],
            [toFac.latitude, toFac.longitude],
          ],
          {
            color: '#05B084',
            weight: 3,
            opacity: 0.85,
            dashArray: '8, 8',
          },
        );
        line.bindTooltip(
          `<b>${rec.medicine_name}</b><br/>${fromFac.name.split(' ')[0]} &rarr; ${toFac.name.split(' ')[0]}<br/>${rec.quantity} ${rec.unit} · ${rec.distance_km} km`,
          { sticky: true },
        );
        line.addTo(group);
      });
    }

    facilities.forEach((fac) => {
      const status = facilityStatus(fac.id);
      const color = colorFor[status];
      const isSelected = selectedCode === fac.code;
      const cityLabel = fac.name.split(' ')[0];

      if (status === 'critical' || mode === 'heatmap') {
        L.circle([fac.latitude, fac.longitude], {
          radius: status === 'critical' ? 115000 : 75000,
          color,
          fillColor: color,
          fillOpacity: mode === 'heatmap' ? 0.24 : 0.13,
          weight: 1,
        }).addTo(group);
      }

      const icon = L.divIcon({
        className: 'medisaathi-city-pin',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        html: `
          <div style="display:flex;align-items:center;gap:6px;transform:translate(-8px,-8px);pointer-events:auto;cursor:pointer;">
            <span style="
              width:${isSelected ? 18 : 14}px;
              height:${isSelected ? 18 : 14}px;
              border-radius:50%;
              background:${color};
              border:${isSelected ? '3px solid #13221d' : '2.5px solid #ffffff'};
              box-shadow:0 2px 8px rgba(0,0,0,0.32);
              display:inline-block;
              flex:none;
            "></span>
            <span style="
              background:rgba(255,255,255,0.94);
              color:#13221d;
              border:1px solid ${isSelected ? color : 'rgba(5,176,132,0.4)'};
              border-radius:6px;
              padding:2px 7px;
              font-family:Manrope,sans-serif;
              font-size:11px;
              font-weight:800;
              white-space:nowrap;
              box-shadow:0 3px 10px rgba(0,0,0,0.14);
            ">${cityLabel}</span>
          </div>
        `,
      });

      const marker = L.marker([fac.latitude, fac.longitude], { icon });
      marker.on('click', () => onSelectRef.current(fac.code));
      marker.addTo(group);
    });
  }, [facilities, predictions, recommendations, mode, selectedCode, selectedMedicineId]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: 520,
        borderRadius: 16,
        overflow: 'hidden',
        zIndex: 1,
      }}
    />
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
} from '@vis.gl/react-google-maps';
import { Hospital, Home, Layers, AlertTriangle, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { IncidentRecord, SampleFacility } from '../../types/disaster';

interface GeoMapPanelProps {
  incidents: IncidentRecord[];
  activeIncident: IncidentRecord;
  sampleFacilities: SampleFacility[];
  showIncidents: boolean;
  showHospitals: boolean;
  showShelters: boolean;
  onSelectIncident: (id: string) => void;
}

type SelectedPin =
  | { kind: 'incident'; incident: IncidentRecord }
  | { kind: 'facility'; facility: SampleFacility }
  | null;

type AdvancedMarkerRefInstance = NonNullable<ReturnType<typeof useAdvancedMarkerRef>[1]>;

interface MarkerWithInfoProps {
  position: { lat: number; lng: number };
  title: string;
  background: string;
  borderColor: string;
  glyphColor: string;
  glyphText: string;
  zIndex: number;
  onSelect: (marker: AdvancedMarkerRefInstance) => void;
}

function AdvancedPinItem({
  position,
  title,
  background,
  borderColor,
  glyphColor,
  glyphText,
  zIndex,
  onSelect,
}: MarkerWithInfoProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <AdvancedMarker
      ref={markerRef}
      position={position}
      title={title}
      zIndex={zIndex}
      onClick={() => {
        if (marker) {
          onSelect(marker);
        }
      }}
    >
      <Pin
        background={background}
        borderColor={borderColor}
        glyphColor={glyphColor}
        glyphText={glyphText}
      />
    </AdvancedMarker>
  );
}

function GoogleMapCanvas({
  incidents,
  activeIncident,
  sampleFacilities,
  showIncidents,
  showHospitals,
  showShelters,
  onSelectIncident,
  onFallbackNeeded,
}: GeoMapPanelProps & { onFallbackNeeded: () => void }) {
  const status = useApiLoadingStatus();
  const [selectedPin, setSelectedPin] = useState<SelectedPin>(null);
  const [anchorMarker, setAnchorMarker] = useState<AdvancedMarkerRefInstance | null>(null);

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      onFallbackNeeded();
    }
  }, [status, onFallbackNeeded]);

  const handleClose = useCallback(() => {
    setSelectedPin(null);
    setAnchorMarker(null);
  }, []);

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="flex h-[520px] items-center justify-center bg-[#0B1221] text-sm text-slate-300">
        Unable to load Google Maps tiles. Switching to Tactical Vector Map.
      </div>
    );
  }

  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-lg border border-slate-800">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={{ lat: activeIncident.location.lat, lng: activeIncident.location.lng }}
        defaultZoom={13}
        gestureHandling="greedy"
        disableDefaultUI={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        {showIncidents &&
          incidents.map((inc, idx) => {
            const isCritical = inc.stage4.structuredOutput?.overallCategory === 'Critical';
            const isSelected = inc.id === activeIncident.id;
            return (
              <AdvancedPinItem
                key={inc.id}
                position={{ lat: inc.location.lat, lng: inc.location.lng }}
                title={`${inc.title} (${inc.sourceType === 'demo' ? 'Demo Scenario' : 'Gemini Live'})`}
                background={isCritical ? '#EF4444' : '#F97316'}
                borderColor={isSelected ? '#06B6D4' : '#7F1D1D'}
                glyphColor="#FFFFFF"
                glyphText="!"
                zIndex={isSelected ? 900 : 500 + idx}
                onSelect={(marker) => {
                  onSelectIncident(inc.id);
                  setAnchorMarker(marker);
                  setSelectedPin({ kind: 'incident', incident: inc });
                }}
              />
            );
          })}

        {sampleFacilities
          .filter(
            (fac) =>
              (fac.type === 'hospital' && showHospitals) ||
              (fac.type === 'shelter' && showShelters)
          )
          .map((fac, idx) => (
            <AdvancedPinItem
              key={fac.id}
              position={{ lat: fac.lat, lng: fac.lng }}
              title={`${fac.name}`}
              background={fac.type === 'hospital' ? '#06B6D4' : '#10B981'}
              borderColor="#0F172A"
              glyphColor="#080E1A"
              glyphText={fac.type === 'hospital' ? 'H' : 'S'}
              zIndex={200 + idx}
              onSelect={(marker) => {
                setAnchorMarker(marker);
                setSelectedPin({ kind: 'facility', facility: fac });
              }}
            />
          ))}

        {selectedPin && anchorMarker && (
          <InfoWindow anchor={anchorMarker} onCloseClick={handleClose}>
            <div className="min-w-[220px] p-1 text-slate-900">
              {selectedPin.kind === 'incident' ? (
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">
                    {selectedPin.incident.sourceType === 'demo'
                      ? 'Demo Incident'
                      : 'Live Gemini Incident'}
                  </p>
                  <p className="text-sm font-bold text-slate-950">
                    {selectedPin.incident.title}
                  </p>
                  <p className="text-xs text-slate-700">
                    {selectedPin.incident.location.lat.toFixed(4)},{' '}
                    {selectedPin.incident.location.lng.toFixed(4)}
                  </p>
                  <p className="text-xs text-slate-700">
                    Risk: {selectedPin.incident.stage4.structuredOutput?.overallCategory ?? 'Pending'} (
                    {selectedPin.incident.stage4.structuredOutput?.overallPriorityScore ?? '--'}/100)
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-cyan-800">
                    Sample Location · {selectedPin.facility.type}
                  </p>
                  <p className="text-sm font-bold text-slate-950">
                    {selectedPin.facility.name}
                  </p>
                  <p className="text-xs text-slate-700">{selectedPin.facility.capacityLabel}</p>
                  <p className="text-xs text-slate-600">{selectedPin.facility.sectorNote}</p>
                </div>
              )}
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
}

function TacticalVectorMap({
  incidents,
  activeIncident,
  sampleFacilities,
  showIncidents,
  showHospitals,
  showShelters,
  onSelectIncident,
}: GeoMapPanelProps) {
  const [zoomScale, setZoomScale] = useState(1);
  const [selectedItem, setSelectedItem] = useState<SelectedPin>({
    kind: 'incident',
    incident: activeIncident,
  });

  // Compute bounding coordinate frame across all points
  const allLats = [
    ...incidents.map((i) => i.location.lat),
    ...sampleFacilities.map((f) => f.lat),
  ];
  const allLngs = [
    ...incidents.map((i) => i.location.lng),
    ...sampleFacilities.map((f) => f.lng),
  ];

  const minLat = Math.min(...allLats) - 0.012 / zoomScale;
  const maxLat = Math.max(...allLats) + 0.012 / zoomScale;
  const minLng = Math.min(...allLngs) - 0.016 / zoomScale;
  const maxLng = Math.max(...allLngs) + 0.016 / zoomScale;

  const project = (lat: number, lng: number) => {
    const x = ((lng - minLng) / Math.max(0.001, maxLng - minLng)) * 900 + 50;
    const y = ((maxLat - lat) / Math.max(0.001, maxLat - minLat)) * 440 + 40;
    return { x, y };
  };

  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-lg border border-slate-800 bg-[#060C18]">
      {/* Map toolbar controls */}
      <div className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#0B1221]/95 p-1">
        <button
          type="button"
          onClick={() => setZoomScale((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))))}
          className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-cyan-300"
          title="Zoom in"
          aria-label="Zoom in map"
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setZoomScale((z) => Math.max(0.7, Number((z - 0.25).toFixed(2))))}
          className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-cyan-300"
          title="Zoom out"
          aria-label="Zoom out map"
        >
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setZoomScale(1)}
          className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-cyan-300"
          title="Reset framing"
          aria-label="Reset map framing"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <svg
        viewBox="0 0 1000 520"
        className="h-full w-full select-none"
        role="img"
        aria-label="Tactical coordinate projection map"
      >
        <defs>
          <pattern id="tacGrid" width="50" height="50" patternUnits="userSpaceOnUse">
            <path
              d="M 50 0 L 0 0 0 50"
              fill="none"
              stroke="rgba(30, 41, 59, 0.7)"
              strokeWidth="1"
            />
          </pattern>
          <radialGradient id="floodRadiusGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(249, 115, 22, 0.26)" />
            <stop offset="70%" stopColor="rgba(6, 182, 212, 0.10)" />
            <stop offset="100%" stopColor="rgba(6, 182, 212, 0)" />
          </radialGradient>
        </defs>

        <rect width="1000" height="520" fill="url(#tacGrid)" />

        {/* Stylized watershed / road arterial context lines */}
        <path
          d="M 40 310 Q 320 270 540 245 T 960 190"
          fill="none"
          stroke="rgba(56, 189, 248, 0.25)"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 150 40 L 420 490 M 610 30 L 580 500 M 80 180 L 920 340"
          fill="none"
          stroke="rgba(100, 116, 139, 0.22)"
          strokeWidth="2"
          strokeDasharray="6 6"
        />

        {/* Lat/Lng graticule labels */}
        <text x="16" y="24" fill="#64748B" fontSize="11" fontFamily="JetBrains Mono, monospace">
          {`${maxLat.toFixed(4)}° N / ${minLng.toFixed(4)}° E`}
        </text>
        <text x="16" y="505" fill="#64748B" fontSize="11" fontFamily="JetBrains Mono, monospace">
          {`${minLat.toFixed(4)}° N · Tactical Spatial Projection (${zoomScale.toFixed(2)}x)`}
        </text>

        {/* Flood impact radius rings for incidents */}
        {showIncidents &&
          incidents.map((inc) => {
            const pt = project(inc.location.lat, inc.location.lng);
            const radiusPx = Math.min(
              140,
              Math.max(45, ((inc.stage3.structuredOutput?.impactRadiusMeters ?? 650) / 12) * zoomScale)
            );
            const isSelected = inc.id === activeIncident.id;
            return (
              <g key={`ring-${inc.id}`}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={radiusPx}
                  fill="url(#floodRadiusGrad)"
                  stroke={isSelected ? '#06B6D4' : 'rgba(249, 115, 22, 0.45)'}
                  strokeWidth={isSelected ? 1.5 : 1}
                  strokeDasharray="6 4"
                />
              </g>
            );
          })}

        {/* Connection lines from active incident to sample facilities */}
        {incidents
          .filter((i) => i.id === activeIncident.id)
          .map((inc) => {
            const origin = project(inc.location.lat, inc.location.lng);
            return sampleFacilities
              .filter(
                (f) =>
                  (f.type === 'hospital' && showHospitals) ||
                  (f.type === 'shelter' && showShelters)
              )
              .map((fac) => {
                const dest = project(fac.lat, fac.lng);
                return (
                  <line
                    key={`link-${fac.id}`}
                    x1={origin.x}
                    y1={origin.y}
                    x2={dest.x}
                    y2={dest.y}
                    stroke="rgba(148, 163, 184, 0.25)"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                );
              });
          })}

        {/* Sample Hospitals & Shelters */}
        {sampleFacilities
          .filter(
            (fac) =>
              (fac.type === 'hospital' && showHospitals) ||
              (fac.type === 'shelter' && showShelters)
          )
          .map((fac) => {
            const pt = project(fac.lat, fac.lng);
            const color = fac.type === 'hospital' ? '#06B6D4' : '#10B981';
            const isSelected =
              selectedItem?.kind === 'facility' && selectedItem.facility.id === fac.id;
            return (
              <g
                key={fac.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${fac.name}, ${fac.type}, ${fac.status}`}
                className="cursor-pointer focus-visible:outline-none"
                onClick={() => setSelectedItem({ kind: 'facility', facility: fac })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedItem({ kind: 'facility', facility: fac });
                  }
                }}
              >
                <circle
                  r={isSelected ? 15 : 12}
                  fill="#0B1221"
                  stroke={color}
                  strokeWidth={isSelected ? 2.5 : 1.75}
                />
                <text
                  textAnchor="middle"
                  dy="4"
                  fill={color}
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {fac.type === 'hospital' ? 'H' : 'S'}
                </text>
                <text
                  x="16"
                  y="4"
                  fill="#CBD5E1"
                  fontSize="11"
                  fontFamily="Public Sans, sans-serif"
                >
                  {fac.name.replace(' (Sample Location)', '')}
                </text>
              </g>
            );
          })}

        {/* Incident Markers */}
        {showIncidents &&
          incidents.map((inc) => {
            const pt = project(inc.location.lat, inc.location.lng);
            const isSelected = inc.id === activeIncident.id;
            const cat = inc.stage4.structuredOutput?.overallCategory ?? 'High';
            const color = cat === 'Critical' ? '#EF4444' : '#F97316';
            return (
              <g
                key={inc.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                role="button"
                tabIndex={0}
                aria-label={`Incident marker: ${inc.title}`}
                className="cursor-pointer focus-visible:outline-none"
                onClick={() => {
                  onSelectIncident(inc.id);
                  setSelectedItem({ kind: 'incident', incident: inc });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectIncident(inc.id);
                    setSelectedItem({ kind: 'incident', incident: inc });
                  }
                }}
              >
                <circle
                  r={isSelected ? 16 : 12}
                  fill={color}
                  fillOpacity="0.92"
                  stroke={isSelected ? '#F8FAFC' : '#080E1A'}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                />
                <text
                  textAnchor="middle"
                  dy="4"
                  fill="#FFFFFF"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  !
                </text>
                <rect
                  x="18"
                  y="-12"
                  width={Math.min(240, inc.title.length * 6.5 + 18)}
                  height="22"
                  rx="4"
                  fill="#0B1221"
                  fillOpacity="0.92"
                  stroke={isSelected ? '#06B6D4' : '#334155'}
                  strokeWidth="1"
                />
                <text
                  x="26"
                  y="3"
                  fill="#F8FAFC"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="Public Sans, sans-serif"
                >
                  {inc.title.slice(0, 32)}
                </text>
              </g>
            );
          })}
      </svg>

      {/* Bottom-left detail card */}
      {selectedItem && (
        <div className="absolute bottom-3 left-3 z-20 max-w-sm rounded-lg border border-slate-700/80 bg-[#0B1221]/95 px-4 py-3 text-xs">
          {selectedItem.kind === 'incident' ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-orange-300 font-medium">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>
                  {selectedItem.incident.sourceType === 'demo'
                    ? 'Demo Scenario Marker'
                    : 'Live Gemini Incident Marker'}
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-100">{selectedItem.incident.title}</p>
              <p className="font-mono tabular-nums text-slate-400">
                {selectedItem.incident.location.lat.toFixed(4)},{' '}
                {selectedItem.incident.location.lng.toFixed(4)} · Impact Radius{' '}
                {selectedItem.incident.stage3.structuredOutput?.impactRadiusMeters ?? 650}m
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-cyan-300 font-medium">
                {selectedItem.facility.type === 'hospital' ? (
                  <Hospital className="h-3.5 w-3.5" />
                ) : (
                  <Home className="h-3.5 w-3.5" />
                )}
                <span>Sample Location · {selectedItem.facility.status}</span>
              </div>
              <p className="text-sm font-semibold text-slate-100">{selectedItem.facility.name}</p>
              <p className="font-mono tabular-nums text-slate-400">
                {selectedItem.facility.lat.toFixed(4)}, {selectedItem.facility.lng.toFixed(4)} ·{' '}
                {selectedItem.facility.capacityLabel}
              </p>
              <p className="text-slate-300">{selectedItem.facility.sectorNote}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function GeoMapPanel(props: GeoMapPanelProps) {
  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();
  const [mapMode, setMapMode] = useState<'google' | 'tactical'>(
    mapsApiKey ? 'google' : 'tactical'
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Layers className="h-4 w-4 text-cyan-400" />
          <span>
            {mapMode === 'google' && mapsApiKey
              ? 'Google Maps Platform Active · AdvancedMarkerElement'
              : 'Interactive Tactical Coordinate Map · Offline-Resilient Vector View'}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B1221] p-1">
          <button
            type="button"
            disabled={!mapsApiKey}
            onClick={() => setMapMode('google')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mapMode === 'google' && mapsApiKey
                ? 'bg-cyan-500/20 text-cyan-200'
                : 'text-slate-400 hover:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed'
            }`}
          >
            Google Maps
          </button>
          <button
            type="button"
            onClick={() => setMapMode('tactical')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mapMode === 'tactical' || !mapsApiKey
                ? 'bg-cyan-500/20 text-cyan-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Tactical Vector Map
          </button>
        </div>
      </div>

      {mapMode === 'google' && mapsApiKey ? (
        <APIProvider apiKey={mapsApiKey} language="en" region="US">
          <GoogleMapCanvas
            {...props}
            onFallbackNeeded={() => setMapMode('tactical')}
          />
        </APIProvider>
      ) : (
        <TacticalVectorMap {...props} />
      )}
    </div>
  );
}

import {
  ArrowRight,
  Building2,
  AlertTriangle,
  Route,
  ShieldAlert,
  Upload,
  Cpu,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import {
  LocationConfidenceLabel,
  ProvenanceLabel,
  RiskIndicator,
} from '../components/shared/SeverityText';
import { PageId, RiskCategory } from '../types/disaster';

const PROBLEM_REQUIREMENTS: Array<{
  num: string;
  title: string;
  implementation: string;
  page: PageId;
}> = [
  {
    num: '01',
    title: 'Multimodal & Multisource Data',
    implementation:
      'Combines uploaded/preset disaster imagery with latitude/longitude metadata, sample hospital/shelter capacities, and simulated baseline scenarios clearly separated from live Gemini runs.',
    page: 'analysis',
  },
  {
    num: '02',
    title: 'Object Detection & Damage Assessment',
    implementation:
      'Vision Agent (Stage 1) detects buildings, vehicles, people, roads, and flooded regions with bounding boxes and uncertainty notes; Damage Agent (Stage 2) quantifies structural & civilian impact.',
    page: 'damage',
  },
  {
    num: '03',
    title: 'Georeferencing & Location Estimation',
    implementation:
      'Attaches coordinate provenance and confidence tiers, and benchmarks estimated coordinates against ground-truth reference locations using Haversine error calculation.',
    page: 'geo',
  },
  {
    num: '04',
    title: 'Geographic Analysis & Accessibility',
    implementation:
      'Interactive dual-mode mapping (Google Maps Platform AdvancedMarkerElement + Tactical Vector fallback) displays incident radii, evacuation corridors, blocked arterials, and labeled sample facilities.',
    page: 'geo',
  },
  {
    num: '05',
    title: 'Five Collaborating Specialized Agents',
    implementation:
      'Sequential validated pipeline: Vision -> Damage -> Geo-Spatial -> Risk Prioritisation -> Emergency Response, with SHA-256 stage caching and execution audit history.',
    page: 'agents',
  },
  {
    num: '06',
    title: 'Explainable Prioritisation & Human Dispatch',
    implementation:
      'Deterministic weighted priority scoring across 4 transparent factors plus human-gated approval, quantity adjustment, and rejection controls before dispatch.',
    page: 'risk',
  },
  {
    num: '07',
    title: 'Annotated Visualisations & CSV/GeoJSON Exports',
    implementation:
      'Interactive class/confidence SVG bounding-box overlays alongside verified RFC 4180 CSV and RFC 7946 GeoJSON exports containing object class, bboxes, coordinates, timestamps, and confidence.',
    page: 'reports',
  },
];

export function OverviewPage() {
  const {
    incidents,
    activeIncident,
    setActiveIncidentId,
    setActivePage,
    runFullAgentPipeline,
    pipeline,
    resetDemoBaseline,
  } = useDisaster();

  const totalIncidents = incidents.length;
  const affectedBuildings = incidents.reduce(
    (sum, inc) => sum + (inc.stage2.structuredOutput?.affectedBuildingsCount ?? 0),
    0
  );
  const affectedRoads = incidents.reduce(
    (sum, inc) => sum + (inc.stage2.structuredOutput?.affectedRoadsCount ?? 0),
    0
  );
  const criticalZones = incidents.reduce((sum, inc) => {
    const zones = inc.stage4.structuredOutput?.zoneBreakdown ?? [];
    const critCount = zones.filter((z) => z.category === 'Critical').length;
    return sum + (critCount > 0 ? critCount : inc.stage4.structuredOutput?.overallCategory === 'Critical' ? 1 : 0);
  }, 0);

  const pendingApprovals = incidents.reduce((sum, inc) => {
    const recs = inc.stage5.structuredOutput?.recommendations ?? [];
    return sum + recs.filter((r) => r.approvalStatus === 'pending').length;
  }, 0);

  const riskCounts: Record<RiskCategory, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };
  for (const inc of incidents) {
    const cat = inc.stage4.structuredOutput?.overallCategory;
    if (cat) riskCounts[cat] += 1;
  }

  const maxRiskCount = Math.max(1, ...Object.values(riskCounts));

  const riskColors: Record<RiskCategory, string> = {
    Critical: 'bg-red-500',
    High: 'bg-orange-500',
    Medium: 'bg-amber-400',
    Low: 'bg-emerald-500',
  };

  return (
    <div className="space-y-6">
      {/* Primary Flood Demonstration Scenario Spotlight */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 rounded-xl border border-slate-800 bg-[#111827] p-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <ProvenanceLabel sourceType={activeIncident.sourceType} />
              <span aria-hidden="true">·</span>
              <LocationConfidenceLabel
                level={activeIncident.location.locationConfidence}
                score={activeIncident.location.locationConfidenceScore}
              />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeIncident.location.lat.toFixed(4)}, {activeIncident.location.lng.toFixed(4)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeIncident.location.sectorName}</span>
            </div>

            <h2
              className="text-2xl font-semibold tracking-tight text-slate-50"
              style={{ textWrap: 'balance' }}
            >
              {activeIncident.title}
            </h2>

            <p className="text-sm leading-relaxed text-slate-300 max-w-2xl">
              {activeIncident.stage1.structuredOutput?.sceneSummary ??
                'Upload disaster imagery or execute the five-agent pipeline to inspect structural damage, geospatial impact, explainable risk scoring, and human-approved response units.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActivePage('analysis')}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Analyze Disaster Image</span>
            </button>

            <button
              type="button"
              disabled={pipeline.isRunning}
              onClick={async () => {
                setActivePage('agents');
                await runFullAgentPipeline({
                  title: `${activeIncident.title.replace(' (Live)', '')} (Live Gemini Run)`,
                  imageUrl: activeIncident.imageUrl,
                  mimeType: activeIncident.imageMimeType,
                  location: activeIncident.location,
                });
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-orange-500/50 bg-orange-500/10 px-4 py-2 text-sm font-medium text-orange-300 hover:bg-orange-500/20 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Cpu className="h-4 w-4" aria-hidden="true" />
              <span>Re-Run Live 5-Agent Pipeline</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePage('resources')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap"
            >
              <span>Review {pendingApprovals} Pending Approvals</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="relative h-full min-h-[220px] overflow-hidden rounded-lg border border-slate-800 bg-[#080E1A]">
            <img
              src={activeIncident.imageUrl}
              alt={`Aerial disaster view of ${activeIncident.title} in ${activeIncident.location.sectorName}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono tabular-nums text-slate-200">
                  {activeIncident.stage1.structuredOutput?.detections.length ?? 0} Objects Detected
                </span>
                <RiskIndicator
                  category={activeIncident.stage4.structuredOutput?.overallCategory ?? 'High'}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Command KPI Strip */}
      <section aria-label="Incident Command Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Incidents</span>
            <AlertTriangle className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-slate-50">
            {totalIncidents}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {incidents.filter((i) => i.sourceType === 'gemini-live').length} Live Gemini ·{' '}
            {incidents.filter((i) => i.sourceType === 'demo').length} Demo
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Affected Buildings</span>
            <Building2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-slate-50">
            {affectedBuildings}
          </p>
          <p className="mt-1 text-xs text-slate-400">Assessed across active sectors</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Affected Roads</span>
            <Route className="h-4 w-4 text-orange-400" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-slate-50">
            {affectedRoads}
          </p>
          <p className="mt-1 text-xs text-slate-400">Impassable or flood-severed corridors</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Critical Zones</span>
            <ShieldAlert className="h-4 w-4 text-red-400" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-red-400">
            {criticalZones}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {pendingApprovals} response units awaiting sign-off
          </p>
        </div>
      </section>

      {/* Risk Distribution + Recent Analyses */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-100">Risk Distribution</h3>
              <p className="text-xs text-slate-400">Incident severity classification</p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('risk')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap"
            >
              Explain Scores
            </button>
          </div>

          <div className="space-y-4">
            {(['Critical', 'High', 'Medium', 'Low'] as RiskCategory[]).map((cat) => {
              const count = riskCounts[cat];
              const pct = Math.round((count / maxRiskCount) * 100);
              return (
                <div key={cat} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <RiskIndicator category={cat} />
                    <span className="font-mono tabular-nums text-slate-300">
                      {count} {count === 1 ? 'incident' : 'incidents'}
                    </span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
                    role="progressbar"
                    aria-label={`${cat} risk incident count`}
                    aria-valuenow={count}
                    aria-valuemin={0}
                    aria-valuemax={maxRiskCount}
                  >
                    <div
                      className={`h-full transition-all duration-300 ${riskColors[cat]}`}
                      style={{ width: `${count === 0 ? 0 : Math.max(10, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>Demo data is separated from live Gemini runs.</span>
            <button
              type="button"
              onClick={resetDemoBaseline}
              className="text-slate-300 hover:text-cyan-300 underline whitespace-nowrap"
            >
              Reset Demo
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-100">Recent Analyses</h3>
              <p className="text-xs text-slate-400">Select an incident to inspect across all modules</p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('reports')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap"
            >
              All Reports & Exports
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <caption className="sr-only">Recent disaster incident analyses and risk scores</caption>
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th scope="col" className="py-2.5 pr-4 font-medium">Incident</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Source</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Risk</th>
                  <th scope="col" className="py-2.5 px-3 font-medium text-right">Score</th>
                  <th scope="col" className="py-2.5 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {incidents.map((inc) => {
                  const score = inc.stage4.structuredOutput?.overallPriorityScore;
                  const cat = inc.stage4.structuredOutput?.overallCategory;
                  const isActive = inc.id === activeIncident.id;
                  return (
                    <tr
                      key={inc.id}
                      tabIndex={0}
                      aria-selected={isActive}
                      onClick={() => setActiveIncidentId(inc.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveIncidentId(inc.id);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-100 truncate max-w-[240px]">
                          {inc.title}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-slate-400">
                          {new Date(inc.timestamp).toLocaleString()}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <ProvenanceLabel sourceType={inc.sourceType} />
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {cat ? <RiskIndicator category={cat} /> : <span className="text-slate-400">Pending</span>}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {score !== undefined ? `${score}/100` : '--'}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveIncidentId(inc.id);
                            setActivePage('agents');
                          }}
                          className="text-xs font-medium text-cyan-400 hover:text-cyan-300 whitespace-nowrap"
                          aria-label={`Inspect agent pipeline for ${inc.title}`}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Innovation, Technical Contribution & Problem Statement Alignment */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-medium text-cyan-300">
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span>Technical Contribution & Problem Statement Alignment</span>
            </div>
            <h3 className="text-lg font-semibold text-slate-100">
              Beyond Static Dashboards: Validated 5-Agent Operational Triage
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              Unlike single-prompt wrappers or static incident viewers, DISASTER-X AI separates perceptual
              detection, structural damage synthesis, corridor routing, deterministic weighted scoring,
              and human-gated resource dispatch into schema-validated stages with SHA-256 caching and
              ground-truth georeferencing checks.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {PROBLEM_REQUIREMENTS.map((req) => (
            <button
              key={req.num}
              type="button"
              onClick={() => setActivePage(req.page)}
              className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#0B1221] p-4 text-left hover:border-cyan-500/50 transition-colors space-y-2"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono tabular-nums text-cyan-300">REQ {req.num}</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-slate-100">{req.title}</p>
                <p className="text-xs leading-relaxed text-slate-300">{req.implementation}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-400 pt-1">
                <span>Open Module</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

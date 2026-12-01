import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import { RiskCategory } from '../types/disaster';
import { ProvenanceLabel, RiskIndicator } from '../components/shared/SeverityText';

export function RiskPrioritisationPage() {
  const { incidents, activeIncident, setActiveIncidentId } = useDisaster();
  const [categoryFilter, setCategoryFilter] = useState<'All' | RiskCategory>('All');

  const risk = activeIncident.stage4.structuredOutput;

  const allZones = incidents.flatMap((inc) =>
    (inc.stage4.structuredOutput?.zoneBreakdown ?? []).map((z) => ({
      incidentId: inc.id,
      incidentTitle: inc.title,
      sourceType: inc.sourceType,
      ...z,
    }))
  );

  const visibleZones =
    categoryFilter === 'All'
      ? allZones
      : allZones.filter((z) => z.category === categoryFilter);

  return (
    <div className="space-y-6">
      {/* Category Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {(['Critical', 'High', 'Medium', 'Low'] as RiskCategory[]).map((cat) => {
          const count = allZones.filter((z) => z.category === cat).length;
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={active}
              onClick={() => setCategoryFilter(active ? 'All' : cat)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                active
                  ? 'border-cyan-500 bg-cyan-500/10'
                  : 'border-slate-800 bg-[#111827] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <RiskIndicator category={cat} />
                <span className="text-slate-400">
                  {cat === 'Critical'
                    ? '80–100'
                    : cat === 'High'
                      ? '60–79'
                      : cat === 'Medium'
                        ? '35–59'
                        : '0–34'}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                {count} {count === 1 ? 'Zone' : 'Zones'}
              </p>
            </button>
          );
        })}
      </section>

      {/* Active Incident Explainable Score Decomposition */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ProvenanceLabel sourceType={activeIncident.sourceType} />
              <span aria-hidden="true">·</span>
              <span>Explainable Weighted Risk Engine (Stage 04)</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-50">{activeIncident.title}</h2>
          </div>

          <div>
            <label htmlFor="risk-incident-select" className="sr-only">
              Select incident for risk scoring
            </label>
            <select
              id="risk-incident-select"
              value={activeIncident.id}
              onChange={(e) => setActiveIncidentId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500"
            >
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.title} ({inc.sourceType === 'demo' ? 'Demo' : 'Gemini Live'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {risk ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 rounded-lg border border-slate-800 bg-[#0B1221] p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Composite Priority Score</span>
                  <ShieldAlert className="h-4 w-4 text-orange-400" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-4xl font-bold tabular-nums text-slate-50">
                    {risk.overallPriorityScore}
                  </span>
                  <span className="font-mono text-sm text-slate-400">/ 100</span>
                </div>
                <div className="text-sm">
                  <RiskIndicator category={risk.overallCategory} />
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-300 border-t border-slate-800 pt-3">
                {risk.triageSummary}
              </p>
            </div>

            <div className="lg:col-span-8 space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">
                Explainable Scoring Factors (Weight × Sub-Score = Contribution)
              </h3>
              <div className="space-y-3">
                {risk.explainableFactors.map((factor, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-800 bg-[#0B1221] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-100">{factor.factorName}</span>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="text-slate-400">Weight {factor.weightPercent}%</span>
                        <span className="text-slate-400">Raw {factor.rawScore}/100</span>
                        <span className="text-cyan-300 font-semibold">
                          +{factor.weightedContribution} pts
                        </span>
                      </div>
                    </div>
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                      role="progressbar"
                      aria-label={`${factor.factorName} raw score`}
                      aria-valuenow={factor.rawScore}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="h-full bg-cyan-500"
                        style={{ width: `${Math.min(100, factor.rawScore)}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-300">{factor.rationale}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-400">
            Stage 4 Risk Prioritisation has not yet run for this incident.
          </p>
        )}
      </section>

      {/* Multi-Zone Priority Queue */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Zone Priority Queue ({categoryFilter})
            </h3>
            <p className="text-xs text-slate-400">
              Click or press Enter on any zone row to switch active incident focus
            </p>
          </div>
          {categoryFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('All')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Show All Categories
            </button>
          )}
        </div>

        <div className="space-y-3">
          {visibleZones
            .sort((a, b) => b.priorityScore - a.priorityScore)
            .map((zone) => (
              <div
                key={`${zone.incidentId}-${zone.zoneId}`}
                role="button"
                tabIndex={0}
                aria-label={`Focus zone ${zone.zoneName} in ${zone.incidentTitle}, priority ${zone.priorityScore} out of 100 (${zone.category} Risk)`}
                onClick={() => setActiveIncidentId(zone.incidentId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveIncidentId(zone.incidentId);
                  }
                }}
                className="cursor-pointer rounded-lg border border-slate-800 bg-[#0B1221] p-4 hover:border-cyan-500/40 transition-colors space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <ProvenanceLabel sourceType={zone.sourceType} />
                      <span aria-hidden="true">·</span>
                      <span>{zone.incidentTitle}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-100">{zone.zoneName}</p>
                  </div>

                  <div className="flex items-center gap-4 text-xs">
                    <span className="font-mono tabular-nums text-slate-300">
                      Window: {zone.recommendedActionWindow}
                    </span>
                    <RiskIndicator category={zone.category} />
                    <span className="font-mono text-base font-bold tabular-nums text-cyan-300">
                      {zone.priorityScore}/100
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                  {zone.factors.map((f, i) => (
                    <div
                      key={i}
                      className="text-xs text-slate-300 rounded bg-[#111827] px-3 py-2 border border-slate-800/80"
                    >
                      <span className="font-medium text-slate-100">{f.factorName}</span>{' '}
                      <span className="font-mono text-cyan-300">({f.weightPercent}%)</span>:{' '}
                      {f.rationale}
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}

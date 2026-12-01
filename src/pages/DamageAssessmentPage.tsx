import { useState } from 'react';
import { Building2, Car, Users, Route, Waves } from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import { ObjectClass } from '../types/disaster';
import { OBJECT_CLASS_META, ProvenanceLabel, RiskIndicator } from '../components/shared/SeverityText';

export function DamageAssessmentPage() {
  const { activeIncident, incidents, setActiveIncidentId } = useDisaster();
  const [classFilter, setClassFilter] = useState<'all' | ObjectClass>('all');

  const damage = activeIncident.stage2.structuredOutput;
  const detections = activeIncident.stage1.structuredOutput?.detections ?? [];

  const filteredDetections =
    classFilter === 'all'
      ? detections
      : detections.filter((d) => d.objectClass === classFilter);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ProvenanceLabel sourceType={activeIncident.sourceType} />
              <span aria-hidden="true">·</span>
              <span>Damage Assessment Agent (Stage 02)</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-50">{activeIncident.title}</h2>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="damage-incident-select" className="sr-only">
              Select incident for damage inspection
            </label>
            <select
              id="damage-incident-select"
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

        {damage ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Damage Index</span>
                  <Building2 className="h-4 w-4 text-orange-400" />
                </div>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-orange-300">
                  {damage.overallDamageIndex}/100
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Buildings Affected</span>
                  <Building2 className="h-4 w-4 text-cyan-400" />
                </div>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                  {damage.affectedBuildingsCount}
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Roads Severed</span>
                  <Route className="h-4 w-4 text-violet-400" />
                </div>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                  {damage.affectedRoadsCount}
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Vehicles Stranded</span>
                  <Car className="h-4 w-4 text-amber-400" />
                </div>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
                  {damage.strandedVehiclesCount}
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Flood Coverage</span>
                  <Waves className="h-4 w-4 text-sky-400" />
                </div>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-sky-300">
                  {damage.floodedAreaPercent}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-lg border border-slate-800 bg-[#0B1221] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Critical Structural Findings
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs text-orange-300 font-mono tabular-nums">
                    <Users className="h-3.5 w-3.5" />
                    {damage.peopleAtRiskCount} People at Risk
                  </span>
                </div>
                <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
                  {damage.criticalStructuralFindings.map((finding, idx) => (
                    <li
                      key={idx}
                      className="rounded border border-slate-800 bg-[#111827] px-3 py-2.5"
                    >
                      {finding}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-7 rounded-lg border border-slate-800 bg-[#0B1221] p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-100">Asset Impact Breakdown</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <caption className="sr-only">Asset structural impact breakdown</caption>
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th scope="col" className="py-2 pr-3 font-medium">Asset Group</th>
                        <th scope="col" className="py-2 px-3 font-medium">Severity</th>
                        <th scope="col" className="py-2 px-3 font-medium">Estimated Impact</th>
                        <th scope="col" className="py-2 pl-3 font-medium text-right">Confidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {damage.assetBreakdown.map((item) => (
                        <tr key={item.assetId}>
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-slate-100">{item.assetName}</p>
                            <p className="text-[11px] text-slate-400">{item.structuralNotes}</p>
                          </td>
                          <td className="py-2.5 px-3">
                            <RiskIndicator category={item.damageLevel} />
                          </td>
                          <td className="py-2.5 px-3 text-slate-300">{item.estimatedImpact}</td>
                          <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-200">
                            {(item.confidence * 100).toFixed(0)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-400">
            Stage 2 Damage Assessment has not yet executed for this incident.
          </p>
        )}
      </section>

      {/* Evidence Registry linked to Vision Detections */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Visual Damage Evidence & Uncertainty Log
            </h3>
            <p className="text-xs text-slate-400">
              Cross-referenced directly with Stage 1 bounding-box detections
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#0B1221] p-1" role="group" aria-label="Filter visual evidence by object class">
            {(['all', 'building', 'road', 'vehicle', 'person', 'flooded_region'] as const).map(
              (cls) => (
                <button
                  key={cls}
                  type="button"
                  aria-pressed={classFilter === cls}
                  onClick={() => setClassFilter(cls)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    classFilter === cls
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cls === 'all' ? 'All Classes' : OBJECT_CLASS_META[cls].label}
                </button>
              )
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <caption className="sr-only">Visual damage evidence and uncertainty log by detected object</caption>
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th scope="col" className="py-2.5 pr-3 font-medium">Class</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Object</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Physical Evidence</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Uncertainty</th>
                <th scope="col" className="py-2.5 pl-3 font-medium text-right">Conf.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredDetections.map((det) => (
                <tr key={det.id} className="hover:bg-slate-800/30">
                  <td className={`py-3 pr-3 font-medium whitespace-nowrap ${OBJECT_CLASS_META[det.objectClass].text}`}>
                    {OBJECT_CLASS_META[det.objectClass].label}
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-medium text-slate-100">{det.label}</p>
                    <p className="font-mono text-[11px] tabular-nums text-slate-400">
                      [{det.boundingBox.join(', ')}]
                    </p>
                  </td>
                  <td className="py-3 px-3 text-slate-200 max-w-xs">{det.damageEvidence}</td>
                  <td className="py-3 px-3 text-amber-200/85 max-w-xs">{det.uncertainty}</td>
                  <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-200">
                    {(det.confidence * 100).toFixed(0)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

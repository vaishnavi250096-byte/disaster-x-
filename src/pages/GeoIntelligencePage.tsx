import { useState } from 'react';
import { Hospital, Home, AlertTriangle, Navigation, Ban, Crosshair } from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import { GeoMapPanel } from '../components/maps/GeoMapPanel';
import { LocationConfidenceLabel, ProvenanceLabel } from '../components/shared/SeverityText';

export function GeoIntelligencePage() {
  const { incidents, activeIncident, setActiveIncidentId, sampleFacilities } = useDisaster();

  const [showIncidents, setShowIncidents] = useState(true);
  const [showHospitals, setShowHospitals] = useState(true);
  const [showShelters, setShowShelters] = useState(true);

  const geoData = activeIncident.stage3.structuredOutput;
  const gtEval = geoData?.groundTruthEvaluation;

  return (
    <div className="space-y-6">
      {/* Layer Toggles & Active Coordinates Bar */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <ProvenanceLabel sourceType={activeIncident.sourceType} />
              <span aria-hidden="true">·</span>
              <LocationConfidenceLabel
                level={activeIncident.location.locationConfidence}
                score={activeIncident.location.locationConfidenceScore}
              />
              {activeIncident.location.locationSource && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300">{activeIncident.location.locationSource}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeIncident.location.lat.toFixed(4)}, {activeIncident.location.lng.toFixed(4)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeIncident.location.sectorName}</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-100">{activeIncident.title}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Map marker layers">
            <button
              type="button"
              aria-pressed={showIncidents}
              onClick={() => setShowIncidents((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                showIncidents
                  ? 'border-orange-500/60 bg-orange-500/15 text-orange-200'
                  : 'border-slate-800 bg-[#0B1221] text-slate-400'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Incidents ({incidents.length})</span>
            </button>

            <button
              type="button"
              aria-pressed={showHospitals}
              onClick={() => setShowHospitals((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                showHospitals
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-[#0B1221] text-slate-400'
              }`}
            >
              <Hospital className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sample Hospitals</span>
            </button>

            <button
              type="button"
              aria-pressed={showShelters}
              onClick={() => setShowShelters((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                showShelters
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-800 bg-[#0B1221] text-slate-400'
              }`}
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sample Shelters</span>
            </button>
          </div>
        </div>

        <GeoMapPanel
          incidents={incidents}
          activeIncident={activeIncident}
          sampleFacilities={sampleFacilities}
          showIncidents={showIncidents}
          showHospitals={showHospitals}
          showShelters={showShelters}
          onSelectIncident={setActiveIncidentId}
        />
      </section>

      {/* Georeferencing Evaluation Against Ground Truth */}
      {gtEval && (
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Crosshair className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-100">
                Georeferencing Evaluation Against Ground Truth
              </h3>
            </div>
            <span className="text-xs font-mono text-emerald-400 font-semibold">
              {gtEval.accuracyGrade} · Error {gtEval.errorMeters} m
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <p className="text-slate-400">Benchmark Reference</p>
              <p className="mt-1 font-medium text-slate-100">{gtEval.referenceLabel}</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <p className="text-slate-400">Ground-Truth Coordinates</p>
              <p className="mt-1 font-mono tabular-nums text-slate-100">
                {gtEval.groundTruthLat.toFixed(5)}, {gtEval.groundTruthLng.toFixed(5)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <p className="text-slate-400">Estimated Coordinates</p>
              <p className="mt-1 font-mono tabular-nums text-cyan-300">
                {gtEval.estimatedLat.toFixed(5)}, {gtEval.estimatedLng.toFixed(5)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <p className="text-slate-400">Haversine Distance Error</p>
              <p className="mt-1 font-mono tabular-nums text-emerald-400 font-semibold">
                {gtEval.errorMeters} meters
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-300">{gtEval.evaluationNote}</p>
        </section>
      )}

      {/* Geo-Spatial Agent Corridors & Sample Infrastructure List */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-100">
            Geo-Spatial Agent Routing Assessment
          </h3>
          {geoData ? (
            <div className="space-y-4 text-xs">
              <p className="text-sm text-slate-200 leading-relaxed">{geoData.spatialSummary}</p>

              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-[#0B1221] p-3">
                <div>
                  <p className="text-slate-400">Impact Radius</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-cyan-300">
                    {geoData.impactRadiusMeters} m
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Watershed Zone</p>
                  <p className="mt-1 font-medium text-slate-100">{geoData.watershedZone}</p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5 font-medium text-emerald-400">
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Viable Evacuation Corridors</span>
                </div>
                <ul className="space-y-1.5 text-slate-300">
                  {geoData.evacuationCorridors.map((c, idx) => (
                    <li key={idx} className="rounded bg-[#0B1221] px-3 py-2 border border-slate-800/80">
                      {c}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5 font-medium text-red-400">
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Blocked Arterials</span>
                </div>
                <ul className="space-y-1.5 text-slate-300">
                  {geoData.blockedArterials.map((b, idx) => (
                    <li key={idx} className="rounded bg-[#0B1221] px-3 py-2 border border-slate-800/80">
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Run the 5-Agent Pipeline to generate Geo-Spatial Agent route analysis.
            </p>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Hospitals & Emergency Shelters
              </h3>
              <p className="text-xs text-orange-300">
                All infrastructure markers below are clearly labeled Sample Locations for situational planning.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <caption className="sr-only">Sample hospitals and emergency shelters near active incident</caption>
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th scope="col" className="py-2.5 pr-3 font-medium">Facility (Sample)</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Type</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Coordinates</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Capacity</th>
                  <th scope="col" className="py-2.5 pl-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {sampleFacilities.map((fac) => (
                  <tr key={fac.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-3">
                      <p className="font-medium text-slate-100">{fac.name}</p>
                      <p className="text-[11px] text-slate-400">{fac.sectorNote}</p>
                    </td>
                    <td className="py-3 px-3 capitalize text-cyan-300">{fac.type}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {fac.lat.toFixed(4)}, {fac.lng.toFixed(4)}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {fac.capacityLabel}
                    </td>
                    <td className="py-3 pl-3 text-slate-200 whitespace-nowrap">{fac.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

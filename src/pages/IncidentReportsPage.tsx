import { useState } from 'react';
import { Download, FileSpreadsheet, FileJson, Search, Eye } from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import {
  buildIncidentCsv,
  buildIncidentGeoJson,
  triggerFileDownload,
} from '../utils/exports';
import { ProvenanceLabel, RiskIndicator } from '../components/shared/SeverityText';

export function IncidentReportsPage() {
  const { incidents, activeIncident, setActiveIncidentId, setActivePage } = useDisaster();

  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'demo' | 'gemini-live'>('all');
  const [previewFormat, setPreviewFormat] = useState<'csv' | 'geojson'>('geojson');

  const filtered = incidents.filter((inc) => {
    const matchesSource = sourceFilter === 'all' || inc.sourceType === sourceFilter;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      inc.title.toLowerCase().includes(q) ||
      inc.location.sectorName.toLowerCase().includes(q) ||
      inc.disasterType.toLowerCase().includes(q);
    return matchesSource && matchesQuery;
  });

  const handleDownloadCsv = (scope: 'active' | 'all') => {
    const target = scope === 'active' ? [activeIncident] : filtered;
    const csv = buildIncidentCsv(target);
    const filename =
      scope === 'active'
        ? `disasterx-${activeIncident.id}.csv`
        : 'disasterx-all-incidents.csv';
    triggerFileDownload(filename, csv, 'text/csv;charset=utf-8;');
  };

  const handleDownloadGeoJson = (scope: 'active' | 'all') => {
    const target = scope === 'active' ? [activeIncident] : filtered;
    const geojson = buildIncidentGeoJson(target);
    const filename =
      scope === 'active'
        ? `disasterx-${activeIncident.id}.geojson`
        : 'disasterx-all-incidents.geojson';
    triggerFileDownload(
      filename,
      JSON.stringify(geojson, null, 2),
      'application/geo+json;charset=utf-8;'
    );
  };

  const previewText =
    previewFormat === 'csv'
      ? buildIncidentCsv([activeIncident])
      : JSON.stringify(buildIncidentGeoJson([activeIncident]), null, 2);

  return (
    <div className="space-y-6">
      {/* Search, Provenance Filter & Export Actions */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-50">
              Incident Reports & Spatial Exports
            </h2>
            <p className="text-xs text-slate-400">
              Exports include object class, normalized bounding boxes, coordinates, timestamp, and confidence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadCsv('all')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1221] px-3.5 py-2 text-xs font-medium text-slate-100 hover:border-cyan-500/60 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4 text-cyan-400" />
              <span>Export All CSV</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadGeoJson('all')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 whitespace-nowrap"
            >
              <FileJson className="h-4 w-4" />
              <span>Export All GeoJSON</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <label htmlFor="incident-reports-search" className="sr-only">
              Search incidents by title, sector, or disaster type
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            />
            <input
              id="incident-reports-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search incidents by title, sector, or disaster type..."
              className="w-full rounded-lg border border-slate-700 bg-[#080E1A] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-cyan-500"
            />
          </div>

          <div
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B1221] p-1"
            role="group"
            aria-label="Filter incidents by data source"
          >
            {(
              [
                { key: 'all', label: 'All Sources' },
                { key: 'gemini-live', label: 'Live Gemini Only' },
                { key: 'demo', label: 'Demo Scenarios' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-pressed={sourceFilter === tab.key}
                onClick={() => setSourceFilter(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sourceFilter === tab.key
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Reports Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <caption className="sr-only">Disaster incident reports and spatial export directory</caption>
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th scope="col" className="py-2.5 pr-3 font-medium">Incident</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Provenance</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Coordinates</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Detections</th>
                <th scope="col" className="py-2.5 px-3 font-medium">Risk</th>
                <th scope="col" className="py-2.5 pl-3 font-medium text-right">Exports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    No incident records match your search filter.
                  </td>
                </tr>
              ) : (
                filtered.map((inc) => {
                  const isSelected = inc.id === activeIncident.id;
                  const detCount = inc.stage1.structuredOutput?.detections.length ?? 0;
                  const riskCat = inc.stage4.structuredOutput?.overallCategory;
                  return (
                    <tr
                      key={inc.id}
                      tabIndex={0}
                      aria-selected={isSelected}
                      onClick={() => setActiveIncidentId(inc.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveIncidentId(inc.id);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-100">{inc.title}</p>
                        <p className="font-mono text-[11px] tabular-nums text-slate-400">
                          {new Date(inc.timestamp).toLocaleString()}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <ProvenanceLabel sourceType={inc.sourceType} />
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {inc.location.lat.toFixed(4)}, {inc.location.lng.toFixed(4)}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-200">
                        {detCount} objects
                      </td>
                      <td className="py-3 px-3">
                        {riskCat ? <RiskIndicator category={riskCat} /> : '--'}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveIncidentId(inc.id);
                              setActivePage('analysis');
                            }}
                            className="inline-flex items-center gap-1 text-slate-300 hover:text-cyan-300 whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveIncidentId(inc.id);
                              const csv = buildIncidentCsv([inc]);
                              triggerFileDownload(
                                `disasterx-${inc.id}.csv`,
                                csv,
                                'text/csv;charset=utf-8;'
                              );
                            }}
                            className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>CSV</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveIncidentId(inc.id);
                              const gj = buildIncidentGeoJson([inc]);
                              triggerFileDownload(
                                `disasterx-${inc.id}.geojson`,
                                JSON.stringify(gj, null, 2),
                                'application/geo+json;charset=utf-8;'
                              );
                            }}
                            className="inline-flex items-center gap-1 text-orange-300 hover:text-orange-200 whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>GeoJSON</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Export Payload Preview */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Export Payload Inspector — {activeIncident.title}
            </h3>
            <p className="text-xs text-slate-400">
              Verified RFC 4180 CSV & RFC 7946 GeoJSON FeatureCollection preview
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B1221] p-1" role="group" aria-label="Export preview format">
              <button
                type="button"
                aria-pressed={previewFormat === 'geojson'}
                onClick={() => setPreviewFormat('geojson')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  previewFormat === 'geojson'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                GeoJSON
              </button>
              <button
                type="button"
                aria-pressed={previewFormat === 'csv'}
                onClick={() => setPreviewFormat('csv')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  previewFormat === 'csv'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                CSV
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                previewFormat === 'csv'
                  ? handleDownloadCsv('active')
                  : handleDownloadGeoJson('active')
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download {previewFormat.toUpperCase()}</span>
            </button>
          </div>
        </div>

        <pre className="max-h-[360px] overflow-auto rounded-lg border border-slate-800 bg-[#080E1A] p-4 font-mono text-xs leading-relaxed text-slate-200">
          {previewText}
        </pre>
      </section>
    </div>
  );
}

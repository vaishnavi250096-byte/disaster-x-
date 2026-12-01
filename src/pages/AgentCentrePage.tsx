import { useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  AlertCircle,
  Loader2,
  Play,
  ArrowRight,
  DatabaseZap,
  History,
} from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import { AgentStageResult } from '../types/disaster';
import { ErrorBanner } from '../components/shared/ErrorBanner';
import { ProvenanceLabel } from '../components/shared/SeverityText';

export function AgentCentrePage() {
  const {
    activeIncident,
    incidents,
    setActiveIncidentId,
    runFullAgentPipeline,
    pipeline,
    clearPipelineError,
    setActivePage,
  } = useDisaster();

  const [forceRefresh, setForceRefresh] = useState(false);

  const stages: AgentStageResult[] = [
    activeIncident.stage1,
    activeIncident.stage2,
    activeIncident.stage3,
    activeIncident.stage4,
    activeIncident.stage5,
  ];

  const [selectedStageNum, setSelectedStageNum] = useState<1 | 2 | 3 | 4 | 5>(1);
  const selectedStage = stages.find((s) => s.stageNumber === selectedStageNum) ?? stages[0];

  const completedCount = stages.filter((s) => s.status === 'completed').length;
  const executionHistory = activeIncident.executionHistory ?? [];

  const detectionCount = activeIncident.stage1.structuredOutput?.detections.length ?? 0;
  const damageIdx = activeIncident.stage2.structuredOutput?.overallDamageIndex;
  const viableCorridors = activeIncident.stage3.structuredOutput?.evacuationCorridors.length ?? 0;
  const riskScore = activeIncident.stage4.structuredOutput?.overallPriorityScore;
  const riskCat = activeIncident.stage4.structuredOutput?.overallCategory;
  const unitRecCount = activeIncident.stage5.structuredOutput?.recommendations.length ?? 0;

  return (
    <div className="space-y-6">
      {pipeline.error && <ErrorBanner message={pipeline.error} onDismiss={clearPipelineError} />}

      {/* Orchestration Header & Controls */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <ProvenanceLabel sourceType={activeIncident.sourceType} />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{completedCount}/5 Stages Completed</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-50">{activeIncident.title}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="agent-incident-select" className="sr-only">
              Select incident record
            </label>
            <select
              id="agent-incident-select"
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

            <label
              htmlFor="force-fresh-pipeline"
              className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer"
            >
              <input
                id="force-fresh-pipeline"
                type="checkbox"
                checked={forceRefresh}
                onChange={(e) => setForceRefresh(e.target.checked)}
                className="h-3.5 w-3.5 accent-cyan-500"
              />
              <span>Force Fresh Run</span>
            </label>

            <button
              type="button"
              disabled={pipeline.isRunning}
              onClick={() =>
                runFullAgentPipeline({
                  title: `${activeIncident.title.replace(' (Live Gemini Run)', '')} (Live Gemini Run)`,
                  imageUrl: activeIncident.imageUrl,
                  mimeType: activeIncident.imageMimeType,
                  location: activeIncident.location,
                  forceRefresh,
                })
              }
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {pipeline.isRunning ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {pipeline.isRunning
                  ? `Running Stage ${pipeline.activeStage} of 5...`
                  : 'Run Sequential 5-Agent Pipeline'}
              </span>
            </button>
          </div>
        </div>

        {/* Sequential Pipeline Progress Bar */}
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
          role="progressbar"
          aria-label="Five-stage agent pipeline completion"
          aria-valuenow={completedCount}
          aria-valuemin={0}
          aria-valuemax={5}
        >
          <div
            className="h-full bg-cyan-500 transition-all duration-300"
            style={{ width: `${(completedCount / 5) * 100}%` }}
          />
        </div>

        {/* 5 Collaborating Sequential Agent Cards */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {stages.map((stage) => {
            const isSelected = stage.stageNumber === selectedStageNum;
            const statusColor =
              stage.status === 'completed'
                ? 'text-emerald-400'
                : stage.status === 'running'
                  ? 'text-cyan-300'
                  : stage.status === 'error'
                    ? 'text-red-400'
                    : 'text-slate-400';

            return (
              <button
                key={stage.agentKey}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedStageNum(stage.stageNumber)}
                className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition-colors ${
                  isSelected
                    ? 'border-cyan-500 bg-cyan-500/10'
                    : 'border-slate-800 bg-[#0B1221] hover:border-slate-700'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums text-slate-400">
                      Stage 0{stage.stageNumber}
                    </span>
                    {stage.status === 'completed' && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    )}
                    {stage.status === 'running' && (
                      <Loader2 className="h-4 w-4 animate-spin text-cyan-400" aria-hidden="true" />
                    )}
                    {stage.status === 'error' && (
                      <AlertCircle className="h-4 w-4 text-red-400" aria-hidden="true" />
                    )}
                    {stage.status === 'idle' && (
                      <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    )}
                  </div>

                  <p className="text-sm font-semibold text-slate-100">{stage.agentName}</p>
                  <p className="text-[11px] leading-snug text-slate-400 line-clamp-2">
                    {stage.responsibility}
                  </p>
                </div>

                <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                  <span className={`font-medium capitalize ${statusColor}`}>
                    {stage.status}
                    {stage.fromCache ? ' (cached)' : ''}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {stage.durationMs ? `${(stage.durationMs / 1000).toFixed(1)}s` : '--'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Agent Stage Handoff & Validated JSON Output */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-cyan-300 font-medium">
              <Cpu className="h-4 w-4" aria-hidden="true" />
              <span>Stage {selectedStage.stageNumber} Specification</span>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
              {selectedStage.fromCache && (
                <span className="inline-flex items-center gap-1 text-cyan-300">
                  <DatabaseZap className="h-3.5 w-3.5" aria-hidden="true" />
                  Cache Hit
                </span>
              )}
              <span>{selectedStage.modelUsed}</span>
            </div>
          </div>

          <h3 className="text-lg font-semibold text-slate-100">{selectedStage.agentName}</h3>
          <p className="text-xs text-slate-400">{selectedStage.responsibility}</p>

          <div className="rounded-lg border border-slate-800 bg-[#0B1221] p-4 space-y-2">
            <p className="text-xs font-medium text-slate-300">Agent Stage Outcome</p>
            <p className="text-sm leading-relaxed text-slate-100">{selectedStage.summary}</p>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-medium text-slate-300">Sequential Handoff Chain</p>
            <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
              <span>
                {selectedStage.stageNumber === 1
                  ? 'Input: Raw Disaster Image'
                  : `Input: Stage ${selectedStage.stageNumber - 1} Validated JSON`}
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span className="text-slate-100 font-medium">{selectedStage.agentName}</span>
              <ChevronRight className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span>
                {selectedStage.stageNumber === 5
                  ? 'Output: Human Approval Queue'
                  : `Feeds Stage ${selectedStage.stageNumber + 1}`}
              </span>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap gap-2">
            {selectedStage.stageNumber === 1 && (
              <button
                type="button"
                onClick={() => setActivePage('analysis')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                <span>Open Bounding Box Viewer</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {selectedStage.stageNumber === 2 && (
              <button
                type="button"
                onClick={() => setActivePage('damage')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                <span>Open Damage Assessment</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {selectedStage.stageNumber === 3 && (
              <button
                type="button"
                onClick={() => setActivePage('geo')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                <span>Open Geographic Map</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {selectedStage.stageNumber === 4 && (
              <button
                type="button"
                onClick={() => setActivePage('risk')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                <span>Open Explainable Risk Matrix</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {selectedStage.stageNumber === 5 && (
              <button
                type="button"
                onClick={() => setActivePage('resources')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-300 hover:text-orange-200"
              >
                <span>Approve Recommended Units</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100">
              Validated Structured JSON Payload (Stage 0{selectedStage.stageNumber})
            </h3>
            <span className="text-xs font-mono text-slate-400">Schema Validated</span>
          </div>

          <pre className="max-h-[420px] overflow-auto rounded-lg border border-slate-800 bg-[#080E1A] p-4 font-mono text-xs leading-relaxed text-cyan-100/90">
            {selectedStage.structuredOutput
              ? JSON.stringify(selectedStage.structuredOutput, null, 2)
              : '// Stage output will populate once this agent executes.'}
          </pre>
        </div>
      </section>

      {/* How the 5 Collaborating Agents Improve Decision-Making + Execution History */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-100">
            How Five Agents Improve Decision-Making
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            A raw object detector alone only reports bounding boxes. Chaining five specialized agents
            converts raw detections into calibrated, human-verifiable dispatch decisions:
          </p>
          <ol className="space-y-2.5 text-xs">
            <li className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <span className="font-semibold text-cyan-300">1. Perceptual Grounding:</span>{' '}
              <span className="text-slate-200">
                {detectionCount} bounding-box detections isolate people, vehicles, buildings, roads, and flood zones with explicit uncertainty notes.
              </span>
            </li>
            <li className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <span className="font-semibold text-cyan-300">2. Impact Synthesis:</span>{' '}
              <span className="text-slate-200">
                Translates pixels into physical disruption ({damageIdx !== undefined ? `Damage Index ${damageIdx}/100` : 'structural damage metrics'}).
              </span>
            </li>
            <li className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <span className="font-semibold text-cyan-300">3. Access & Routing Check:</span>{' '}
              <span className="text-slate-200">
                Identifies {viableCorridors} viable evacuation corridors so dispatchers avoid flood-severed roads.
              </span>
            </li>
            <li className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <span className="font-semibold text-cyan-300">4. Auditable Triage Math:</span>{' '}
              <span className="text-slate-200">
                Enforces deterministic weighted priority scoring (
                {riskScore !== undefined ? `${riskScore}/100 · ${riskCat}` : 'pending calculation'}).
              </span>
            </li>
            <li className="rounded-lg border border-slate-800 bg-[#0B1221] p-3">
              <span className="font-semibold text-orange-300">5. Human-Gated Dispatch:</span>{' '}
              <span className="text-slate-200">
                Converts scores into {unitRecCount} staged resource orders requiring commander sign-off.
              </span>
            </li>
          </ol>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-100">Agent Execution History</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {executionHistory.length} Recorded Stage Events
            </span>
          </div>

          {executionHistory.length === 0 ? (
            <p className="text-xs text-slate-400 py-6">
              Execute the pipeline to record stage latency, cache usage, and model provenance.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <caption className="sr-only">Agent execution history log for {activeIncident.title}</caption>
                <thead className="sticky top-0 bg-[#111827] border-b border-slate-800 text-slate-400">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Stage</th>
                    <th scope="col" className="py-2 px-3 font-medium">Status</th>
                    <th scope="col" className="py-2 px-3 font-medium">Source</th>
                    <th scope="col" className="py-2 px-3 font-medium text-right">Latency</th>
                    <th scope="col" className="py-2 pl-3 font-medium">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {executionHistory.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 pr-3 whitespace-nowrap font-medium text-slate-100">
                        0{entry.stageNumber} · {entry.agentName}
                      </td>
                      <td className="py-2.5 px-3 capitalize text-emerald-400 whitespace-nowrap">
                        {entry.status}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                        {entry.fromCache ? 'Cached' : entry.modelUsed}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {(entry.durationMs / 1000).toFixed(2)}s
                      </td>
                      <td className="py-2.5 pl-3 text-slate-300">{entry.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

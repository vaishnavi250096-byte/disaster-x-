import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { FLOOD_DEMO_INCIDENTS, SAMPLE_FACILITIES } from '../data/floodDemo';
import { fetchJson } from '../services/apiClient';
import {
  AgentExecutionEntry,
  AgentStageResult,
  ApprovalStatus,
  DamageStageOutput,
  GeoCoordinates,
  GeoStageOutput,
  IncidentRecord,
  PageId,
  ResponseStageOutput,
  RiskStageOutput,
  SampleFacility,
  VisionStageOutput,
} from '../types/disaster';

const STORAGE_KEY = 'disasterx_incidents_v1';
const ACTIVE_ID_KEY = 'disasterx_active_incident_v1';

export interface PipelineProgress {
  isRunning: boolean;
  activeStage: 0 | 1 | 2 | 3 | 4 | 5;
  targetIncidentId: string | null;
  error: string | null;
}

interface RunPipelineInput {
  incidentId?: string;
  title: string;
  imageBase64?: string;
  mimeType?: string;
  imageUrl: string;
  location: GeoCoordinates;
  existingVisionOutput?: VisionStageOutput;
  forceRefresh?: boolean;
}

interface DisasterContextValue {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  incidents: IncidentRecord[];
  activeIncident: IncidentRecord;
  setActiveIncidentId: (id: string) => void;
  sampleFacilities: SampleFacility[];
  pipeline: PipelineProgress;
  clearPipelineError: () => void;
  isLoadingState: boolean;
  statusAnnouncement: string;
  announceStatus: (msg: string) => void;
  capabilityStatus: { geminiConfigured: boolean; mapsConfigured: boolean };
  runVisionOnly: (input: RunPipelineInput) => Promise<IncidentRecord | null>;
  runFullAgentPipeline: (input: RunPipelineInput) => Promise<IncidentRecord | null>;
  updateResourceApproval: (
    incidentId: string,
    resourceId: string,
    payload: {
      approvalStatus: ApprovalStatus;
      approvedQuantity?: number;
      operatorNote?: string;
    }
  ) => Promise<void>;
  resetDemoBaseline: () => void;
}

const DisasterContext = createContext<DisasterContextValue | null>(null);

function buildEmptyStage<T>(
  stageNumber: 1 | 2 | 3 | 4 | 5,
  agentKey: 'vision' | 'damage' | 'geospatial' | 'risk' | 'response',
  agentName: string,
  responsibility: string
): AgentStageResult<T> {
  return {
    stageNumber,
    agentKey,
    agentName,
    responsibility,
    modelUsed: 'gemini-4-hydrogen',
    status: 'idle',
    summary: 'Awaiting upstream stage execution.',
    structuredOutput: null,
  };
}

function loadCachedIncidents(): IncidentRecord[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IncidentRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function DisasterProvider({ children }: { children: React.ReactNode }) {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [incidents, setIncidents] = useState<IncidentRecord[]>(
    () => loadCachedIncidents() ?? FLOOD_DEMO_INCIDENTS
  );
  const [activeIncidentId, setActiveIncidentIdState] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTIVE_ID_KEY) || FLOOD_DEMO_INCIDENTS[0].id;
    } catch {
      return FLOOD_DEMO_INCIDENTS[0].id;
    }
  });
  const [sampleFacilities, setSampleFacilities] = useState<SampleFacility[]>(SAMPLE_FACILITIES);
  const [isLoadingState, setIsLoadingState] = useState<boolean>(true);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>('');
  const [capabilityStatus, setCapabilityStatus] = useState({
    geminiConfigured: true,
    mapsConfigured: Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
  });
  const [pipeline, setPipeline] = useState<PipelineProgress>({
    isRunning: false,
    activeStage: 0,
    targetIncidentId: null,
    error: null,
  });

  const announceStatus = useCallback((msg: string) => {
    setStatusAnnouncement(msg);
  }, []);

  const setActiveIncidentId = useCallback((id: string) => {
    setActiveIncidentIdState(id);
    try {
      localStorage.setItem(ACTIVE_ID_KEY, id);
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const persistAndSync = useCallback((nextIncidents: IncidentRecord[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextIncidents));
    } catch {
      try {
        const trimmed = nextIncidents.map((inc, idx) =>
          idx === 0 || !inc.imageUrl.startsWith('data:')
            ? inc
            : { ...inc, imageUrl: '/src/assets/images/demo_flood_aerial_1796098002881.jpg' }
        );
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // ignore storage errors
      }
    }

    fetch('/api/incidents/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incidents: nextIncidents }),
    }).catch(() => {
      // Non-fatal background sync
    });
  }, []);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const [health, stateData] = await Promise.all([
          fetchJson<{ geminiConfigured?: boolean; mapsConfigured?: boolean }>('/api/health', {
            timeoutMs: 10_000,
          }),
          fetchJson<{ incidents?: IncidentRecord[]; sampleFacilities?: SampleFacility[] }>(
            '/api/state',
            { timeoutMs: 10_000 }
          ),
        ]);
        if (active) {
          setCapabilityStatus({
            geminiConfigured: Boolean(health.geminiConfigured),
            mapsConfigured:
              Boolean(health.mapsConfigured) ||
              Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
          });
          if (stateData.sampleFacilities) {
            setSampleFacilities(stateData.sampleFacilities);
          }
          const local = loadCachedIncidents();
          if (local && local.length > 0) {
            fetch('/api/incidents/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ incidents: local }),
            }).catch(() => {});
          } else if (stateData.incidents && stateData.incidents.length > 0) {
            setIncidents(stateData.incidents);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(stateData.incidents));
          }
        }
      } catch {
        // Fallback to local baseline cleanly
      } finally {
        if (active) setIsLoadingState(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, []);

  const activeIncident =
    incidents.find((inc) => inc.id === activeIncidentId) ?? incidents[0];

  const upsertIncident = useCallback(
    (updated: IncidentRecord) => {
      setIncidents((prev) => {
        const exists = prev.some((i) => i.id === updated.id);
        const next = exists
          ? prev.map((i) => (i.id === updated.id ? updated : i))
          : [updated, ...prev];
        persistAndSync(next);
        return next;
      });
      setActiveIncidentId(updated.id);
    },
    [persistAndSync, setActiveIncidentId]
  );

  const clearPipelineError = useCallback(() => {
    setPipeline((prev) => ({ ...prev, error: null }));
  }, []);

  const runVisionOnly = useCallback(
    async (input: RunPipelineInput): Promise<IncidentRecord | null> => {
      const id = input.incidentId || `inc-live-${Date.now()}`;
      setPipeline({
        isRunning: true,
        activeStage: 1,
        targetIncidentId: id,
        error: null,
      });
      announceStatus('Running Stage 1 Vision Agent analysis via Gemini.');

      const draft: IncidentRecord = {
        id,
        title: input.title,
        disasterType: 'flood',
        sourceType: 'gemini-live',
        timestamp: new Date().toISOString(),
        location: input.location,
        imageUrl: input.imageUrl,
        imageMimeType: input.mimeType || 'image/jpeg',
        stage1: {
          ...buildEmptyStage<VisionStageOutput>(
            1,
            'vision',
            'Vision Agent',
            'Multimodal object detection, bounding box localization, and visual uncertainty estimation'
          ),
          status: 'running',
          startedAt: new Date().toISOString(),
          summary: 'Analyzing imagery via Gemini Vision...',
        },
        stage2: buildEmptyStage<DamageStageOutput>(
          2,
          'damage',
          'Damage Assessment Agent',
          'Synthesize structural, roadway, and civilian exposure severity from vision detections'
        ),
        stage3: buildEmptyStage<GeoStageOutput>(
          3,
          'geospatial',
          'Geo-Spatial Agent',
          'Enrich coordinates, calculate flood radius, and evaluate access to hospitals & shelters'
        ),
        stage4: buildEmptyStage<RiskStageOutput>(
          4,
          'risk',
          'Risk Prioritisation Agent',
          'Compute explainable weighted priority scores and categorize Critical/High/Medium/Low zones'
        ),
        stage5: buildEmptyStage<ResponseStageOutput>(
          5,
          'response',
          'Emergency Response Agent',
          'Recommend prioritized rescue, medical, and engineering deployments pending human sign-off'
        ),
        executionHistory: [],
      };

      upsertIncident(draft);

      try {
        const data = await fetchJson<{
          ok?: boolean;
          modelUsed?: string;
          durationMs?: number;
          fromCache?: boolean;
          output?: VisionStageOutput;
        }>('/api/analyze/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          dedupeKey: `vision:${input.imageUrl.slice(0, 64)}:${input.location.sectorName}`,
          body: JSON.stringify({
            imageBase64: input.imageBase64,
            mimeType: input.mimeType,
            imageUrl: input.imageUrl,
            sectorName: input.location.sectorName,
            forceRefresh: input.forceRefresh,
          }),
        });

        if (!data.output) {
          throw new Error('Vision analysis returned empty output.');
        }

        const summaryText = `Detected ${data.output.detections.length} objects (${data.output.countsByClass.building} buildings, ${data.output.countsByClass.vehicle} vehicles, ${data.output.countsByClass.person} people, ${data.output.countsByClass.road} roads, ${data.output.countsByClass.flooded_region} flooded zones).`;

        const historyEntry: AgentExecutionEntry = {
          id: `hist-${Date.now()}-1`,
          incidentId: id,
          stageNumber: 1,
          agentName: 'Vision Agent',
          modelUsed: data.modelUsed || 'gemini-4-hydrogen',
          status: 'completed',
          durationMs: data.durationMs ?? 0,
          fromCache: Boolean(data.fromCache),
          timestamp: new Date().toISOString(),
          note: summaryText,
        };

        const completed: IncidentRecord = {
          ...draft,
          disasterType: data.output.disasterType,
          stage1: {
            ...draft.stage1,
            status: 'completed',
            modelUsed: data.modelUsed || 'gemini-4-hydrogen',
            completedAt: new Date().toISOString(),
            durationMs: data.durationMs,
            fromCache: Boolean(data.fromCache),
            summary: summaryText,
            structuredOutput: data.output,
          },
          executionHistory: [historyEntry],
        };

        upsertIncident(completed);
        setPipeline({ isRunning: false, activeStage: 0, targetIncidentId: null, error: null });
        announceStatus(`Vision analysis complete. ${summaryText}`);
        return completed;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Vision analysis failed.';
        upsertIncident({
          ...draft,
          stage1: {
            ...draft.stage1,
            status: 'error',
            errorMessage: message,
            summary: message,
          },
        });
        setPipeline({ isRunning: false, activeStage: 0, targetIncidentId: null, error: message });
        announceStatus(`Vision analysis failed: ${message}`);
        return null;
      }
    },
    [announceStatus, upsertIncident]
  );

  const runFullAgentPipeline = useCallback(
    async (input: RunPipelineInput): Promise<IncidentRecord | null> => {
      const id = input.incidentId || `inc-live-${Date.now()}`;
      const history: AgentExecutionEntry[] = [];
      let currentStage: 1 | 2 | 3 | 4 | 5 = 1;

      let record: IncidentRecord = {
        id,
        title: input.title,
        disasterType: input.existingVisionOutput?.disasterType || 'flood',
        sourceType: 'gemini-live',
        timestamp: new Date().toISOString(),
        location: input.location,
        imageUrl: input.imageUrl,
        imageMimeType: input.mimeType || 'image/jpeg',
        stage1: input.existingVisionOutput
          ? {
              stageNumber: 1,
              agentKey: 'vision',
              agentName: 'Vision Agent',
              responsibility:
                'Multimodal object detection, bounding box localization, and visual uncertainty estimation',
              modelUsed: 'gemini-4-hydrogen',
              status: 'completed',
              durationMs: 0,
              fromCache: true,
              summary: `Using validated Vision detections (${input.existingVisionOutput.detections.length} objects).`,
              structuredOutput: input.existingVisionOutput,
            }
          : buildEmptyStage<VisionStageOutput>(
              1,
              'vision',
              'Vision Agent',
              'Multimodal object detection, bounding box localization, and visual uncertainty estimation'
            ),
        stage2: buildEmptyStage<DamageStageOutput>(
          2,
          'damage',
          'Damage Assessment Agent',
          'Synthesize structural, roadway, and civilian exposure severity from vision detections'
        ),
        stage3: buildEmptyStage<GeoStageOutput>(
          3,
          'geospatial',
          'Geo-Spatial Agent',
          'Enrich coordinates, calculate flood radius, and evaluate access to hospitals & shelters'
        ),
        stage4: buildEmptyStage<RiskStageOutput>(
          4,
          'risk',
          'Risk Prioritisation Agent',
          'Compute explainable weighted priority scores and categorize Critical/High/Medium/Low zones'
        ),
        stage5: buildEmptyStage<ResponseStageOutput>(
          5,
          'response',
          'Emergency Response Agent',
          'Recommend prioritized rescue, medical, and engineering deployments pending human sign-off'
        ),
        executionHistory: [],
      };

      upsertIncident(record);

      const callStage = async <T,>(
        stage: 1 | 2 | 3 | 4 | 5,
        payload: Record<string, unknown>
      ): Promise<{ output: T; durationMs: number; modelUsed: string; fromCache: boolean }> => {
        const data = await fetchJson<{
          ok?: boolean;
          output?: T;
          durationMs?: number;
          modelUsed?: string;
          fromCache?: boolean;
        }>('/api/agents/stage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage, payload }),
        });
        if (!data.output) {
          throw new Error(`Agent Stage ${stage} returned empty output.`);
        }
        return {
          output: data.output,
          durationMs: data.durationMs ?? 0,
          modelUsed: data.modelUsed ?? 'gemini-4-hydrogen',
          fromCache: Boolean(data.fromCache),
        };
      };

      try {
        // STAGE 1: VISION AGENT
        let visionOut = input.existingVisionOutput;
        if (!visionOut) {
          currentStage = 1;
          setPipeline({ isRunning: true, activeStage: 1, targetIncidentId: id, error: null });
          announceStatus('Running Stage 1 of 5: Vision Agent.');
          record = {
            ...record,
            stage1: {
              ...record.stage1,
              status: 'running',
              startedAt: new Date().toISOString(),
              summary: 'Scanning disaster image for buildings, vehicles, people, roads, and flooding...',
            },
          };
          upsertIncident(record);

          const s1 = await callStage<VisionStageOutput>(1, {
            imageBase64: input.imageBase64,
            mimeType: input.mimeType,
            imageUrl: input.imageUrl,
            location: input.location,
            forceRefresh: input.forceRefresh,
          });
          visionOut = s1.output;
          const summary1 = `Detected ${visionOut.detections.length} objects across 5 classes.`;
          history.push({
            id: `hist-${Date.now()}-1`,
            incidentId: id,
            stageNumber: 1,
            agentName: 'Vision Agent',
            modelUsed: s1.modelUsed,
            status: 'completed',
            durationMs: s1.durationMs,
            fromCache: s1.fromCache,
            timestamp: new Date().toISOString(),
            note: summary1,
          });
          record = {
            ...record,
            disasterType: visionOut.disasterType,
            stage1: {
              ...record.stage1,
              status: 'completed',
              modelUsed: s1.modelUsed,
              completedAt: new Date().toISOString(),
              durationMs: s1.durationMs,
              fromCache: s1.fromCache,
              summary: summary1,
              structuredOutput: visionOut,
            },
            executionHistory: [...history],
          };
          upsertIncident(record);
        } else {
          history.push({
            id: `hist-${Date.now()}-1`,
            incidentId: id,
            stageNumber: 1,
            agentName: 'Vision Agent',
            modelUsed: 'gemini-4-hydrogen',
            status: 'completed',
            durationMs: 0,
            fromCache: true,
            timestamp: new Date().toISOString(),
            note: `Reused ${visionOut.detections.length} validated Vision detections.`,
          });
        }

        // STAGE 2: DAMAGE ASSESSMENT AGENT
        currentStage = 2;
        setPipeline({ isRunning: true, activeStage: 2, targetIncidentId: id, error: null });
        announceStatus('Running Stage 2 of 5: Damage Assessment Agent.');
        record = {
          ...record,
          stage2: {
            ...record.stage2,
            status: 'running',
            startedAt: new Date().toISOString(),
            summary: 'Evaluating structural & infrastructure damage from Vision output...',
          },
        };
        upsertIncident(record);

        const s2 = await callStage<DamageStageOutput>(2, {
          visionOutput: visionOut,
          forceRefresh: input.forceRefresh,
        });
        const damageOut = s2.output;
        const summary2 = `Damage Index ${damageOut.overallDamageIndex}/100 · ${damageOut.affectedBuildingsCount} buildings, ${damageOut.affectedRoadsCount} roads affected.`;
        history.push({
          id: `hist-${Date.now()}-2`,
          incidentId: id,
          stageNumber: 2,
          agentName: 'Damage Assessment Agent',
          modelUsed: s2.modelUsed,
          status: 'completed',
          durationMs: s2.durationMs,
          fromCache: s2.fromCache,
          timestamp: new Date().toISOString(),
          note: summary2,
        });
        record = {
          ...record,
          stage2: {
            ...record.stage2,
            status: 'completed',
            modelUsed: s2.modelUsed,
            completedAt: new Date().toISOString(),
            durationMs: s2.durationMs,
            fromCache: s2.fromCache,
            summary: summary2,
            structuredOutput: damageOut,
          },
          executionHistory: [...history],
        };
        upsertIncident(record);

        // STAGE 3: GEO-SPATIAL AGENT
        currentStage = 3;
        setPipeline({ isRunning: true, activeStage: 3, targetIncidentId: id, error: null });
        announceStatus('Running Stage 3 of 5: Geo-Spatial Agent.');
        record = {
          ...record,
          stage3: {
            ...record.stage3,
            status: 'running',
            startedAt: new Date().toISOString(),
            summary: 'Mapping flood radius, evacuation corridors, and hospital/shelter access...',
          },
        };
        upsertIncident(record);

        const s3 = await callStage<GeoStageOutput>(3, {
          visionOutput: visionOut,
          damageOutput: damageOut,
          location: input.location,
          forceRefresh: input.forceRefresh,
        });
        const geoOut = s3.output;
        const summary3 = `Impact radius ${geoOut.impactRadiusMeters}m · ${geoOut.evacuationCorridors.length} viable corridors, ${geoOut.blockedArterials.length} blocked arterials.`;
        history.push({
          id: `hist-${Date.now()}-3`,
          incidentId: id,
          stageNumber: 3,
          agentName: 'Geo-Spatial Agent',
          modelUsed: s3.modelUsed,
          status: 'completed',
          durationMs: s3.durationMs,
          fromCache: s3.fromCache,
          timestamp: new Date().toISOString(),
          note: summary3,
        });
        record = {
          ...record,
          location: geoOut.coordinates,
          stage3: {
            ...record.stage3,
            status: 'completed',
            modelUsed: s3.modelUsed,
            completedAt: new Date().toISOString(),
            durationMs: s3.durationMs,
            fromCache: s3.fromCache,
            summary: summary3,
            structuredOutput: geoOut,
          },
          executionHistory: [...history],
        };
        upsertIncident(record);

        // STAGE 4: RISK PRIORITISATION AGENT
        currentStage = 4;
        setPipeline({ isRunning: true, activeStage: 4, targetIncidentId: id, error: null });
        announceStatus('Running Stage 4 of 5: Risk Prioritisation Agent.');
        record = {
          ...record,
          stage4: {
            ...record.stage4,
            status: 'running',
            startedAt: new Date().toISOString(),
            summary: 'Calculating explainable weighted priority score and risk factors...',
          },
        };
        upsertIncident(record);

        const s4 = await callStage<RiskStageOutput>(4, {
          visionOutput: visionOut,
          damageOutput: damageOut,
          geoOutput: geoOut,
          forceRefresh: input.forceRefresh,
        });
        const riskOut = s4.output;
        const summary4 = `Priority ${riskOut.overallPriorityScore}/100 (${riskOut.overallCategory}) across ${riskOut.explainableFactors.length} weighted factors.`;
        history.push({
          id: `hist-${Date.now()}-4`,
          incidentId: id,
          stageNumber: 4,
          agentName: 'Risk Prioritisation Agent',
          modelUsed: s4.modelUsed,
          status: 'completed',
          durationMs: s4.durationMs,
          fromCache: s4.fromCache,
          timestamp: new Date().toISOString(),
          note: summary4,
        });
        record = {
          ...record,
          stage4: {
            ...record.stage4,
            status: 'completed',
            modelUsed: s4.modelUsed,
            completedAt: new Date().toISOString(),
            durationMs: s4.durationMs,
            fromCache: s4.fromCache,
            summary: summary4,
            structuredOutput: riskOut,
          },
          executionHistory: [...history],
        };
        upsertIncident(record);

        // STAGE 5: EMERGENCY RESPONSE AGENT
        currentStage = 5;
        setPipeline({ isRunning: true, activeStage: 5, targetIncidentId: id, error: null });
        announceStatus('Running Stage 5 of 5: Emergency Response Agent.');
        record = {
          ...record,
          stage5: {
            ...record.stage5,
            status: 'running',
            startedAt: new Date().toISOString(),
            summary: 'Synthesizing resource deployment plan for human command approval...',
          },
        };
        upsertIncident(record);

        const s5 = await callStage<ResponseStageOutput>(5, {
          damageOutput: damageOut,
          geoOutput: geoOut,
          riskOutput: riskOut,
          forceRefresh: input.forceRefresh,
        });
        const responseOut = s5.output;
        const summary5 = `Prepared ${responseOut.recommendations.length} unit recommendations awaiting human approval.`;
        history.push({
          id: `hist-${Date.now()}-5`,
          incidentId: id,
          stageNumber: 5,
          agentName: 'Emergency Response Agent',
          modelUsed: s5.modelUsed,
          status: 'completed',
          durationMs: s5.durationMs,
          fromCache: s5.fromCache,
          timestamp: new Date().toISOString(),
          note: summary5,
        });
        record = {
          ...record,
          stage5: {
            ...record.stage5,
            status: 'completed',
            modelUsed: s5.modelUsed,
            completedAt: new Date().toISOString(),
            durationMs: s5.durationMs,
            fromCache: s5.fromCache,
            summary: summary5,
            structuredOutput: responseOut,
          },
          executionHistory: [...history],
        };
        upsertIncident(record);

        setPipeline({ isRunning: false, activeStage: 0, targetIncidentId: null, error: null });
        announceStatus(`All 5 AI agents completed. Priority scored ${riskOut.overallPriorityScore}/100 (${riskOut.overallCategory}).`);
        return record;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Agent pipeline execution failed.';
        const stageKey = (`stage${currentStage}` as
          | 'stage1'
          | 'stage2'
          | 'stage3'
          | 'stage4'
          | 'stage5');
        history.push({
          id: `hist-${Date.now()}-err`,
          incidentId: id,
          stageNumber: currentStage,
          agentName: record[stageKey].agentName,
          modelUsed: 'gemini-4-hydrogen',
          status: 'error',
          durationMs: 0,
          fromCache: false,
          timestamp: new Date().toISOString(),
          note: message,
        });
        record = {
          ...record,
          [stageKey]: {
            ...record[stageKey],
            status: 'error',
            errorMessage: message,
            summary: message,
          },
          executionHistory: [...history],
        };
        upsertIncident(record);
        setPipeline({ isRunning: false, activeStage: 0, targetIncidentId: null, error: message });
        announceStatus(`Agent Stage ${currentStage} failed: ${message}`);
        return null;
      }
    },
    [announceStatus, upsertIncident]
  );

  const updateResourceApproval = useCallback(
    async (
      incidentId: string,
      resourceId: string,
      payload: {
        approvalStatus: ApprovalStatus;
        approvedQuantity?: number;
        operatorNote?: string;
      }
    ) => {
      const now = new Date().toISOString();
      setIncidents((prev) => {
        const next = prev.map((inc) => {
          if (inc.id !== incidentId || !inc.stage5.structuredOutput) return inc;
          return {
            ...inc,
            stage5: {
              ...inc.stage5,
              structuredOutput: {
                ...inc.stage5.structuredOutput,
                recommendations: inc.stage5.structuredOutput.recommendations.map((rec) =>
                  rec.id === resourceId
                    ? {
                        ...rec,
                        approvalStatus: payload.approvalStatus,
                        approvedQuantity:
                          payload.approvedQuantity !== undefined
                            ? payload.approvedQuantity
                            : rec.approvedQuantity,
                        operatorNote: payload.operatorNote ?? rec.operatorNote,
                        reviewedBy: 'EOC Duty Commander',
                        reviewedAt: now,
                      }
                    : rec
                ),
              },
            },
          };
        });
        persistAndSync(next);
        return next;
      });
      announceStatus(`Resource recommendation updated to ${payload.approvalStatus}.`);

      try {
        await fetch(
          `/api/incidents/${encodeURIComponent(incidentId)}/approvals/${encodeURIComponent(resourceId)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );
      } catch {
        // Already persisted locally
      }
    },
    [announceStatus, persistAndSync]
  );

  const resetDemoBaseline = useCallback(() => {
    setIncidents(FLOOD_DEMO_INCIDENTS);
    setActiveIncidentId(FLOOD_DEMO_INCIDENTS[0].id);
    persistAndSync(FLOOD_DEMO_INCIDENTS);
    announceStatus('Reset incident workspace to Flood Demonstration Scenario baseline.');
  }, [announceStatus, persistAndSync, setActiveIncidentId]);

  return (
    <DisasterContext.Provider
      value={{
        activePage,
        setActivePage,
        incidents,
        activeIncident,
        setActiveIncidentId,
        sampleFacilities,
        pipeline,
        clearPipelineError,
        isLoadingState,
        statusAnnouncement,
        announceStatus,
        capabilityStatus,
        runVisionOnly,
        runFullAgentPipeline,
        updateResourceApproval,
        resetDemoBaseline,
      }}
    >
      {children}
    </DisasterContext.Provider>
  );
}

export function useDisaster(): DisasterContextValue {
  const ctx = useContext(DisasterContext);
  if (!ctx) {
    throw new Error('useDisaster must be used inside DisasterProvider.');
  }
  return ctx;
}

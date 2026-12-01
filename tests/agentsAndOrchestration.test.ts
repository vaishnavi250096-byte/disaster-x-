import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  runDamageAssessmentAgent,
  validateDamageResponse,
} from '../server/agents/damageAgent.ts';
import {
  runGeospatialAgent,
  validateGeospatialResponse,
} from '../server/agents/geospatialAgent.ts';
import {
  executeAgentStage,
  runSequentialFiveAgentPipeline,
  StageResultCache,
} from '../server/agents/orchestrator.ts';
import {
  runEmergencyResponseAgent,
  validateResponseAgentOutput,
} from '../server/agents/responseAgent.ts';
import {
  runRiskPrioritisationAgent,
  validateRiskResponse,
} from '../server/agents/riskAgent.ts';
import {
  normalizeBoundingBox,
  resolveAndValidateImage,
  runVisionAgent,
  validateVisionResponse,
} from '../server/agents/visionAgent.ts';
import {
  createGeminiClient,
  formatSafeGeminiError,
  GeminiClientLike,
  GeminiServiceError,
  generateWithTimeoutAndRetry,
} from '../server/services/geminiService.ts';
import { SAMPLE_FACILITIES } from '../src/data/floodDemo.ts';

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]).toString('base64');

const MOCK_VISION_JSON = {
  sceneSummary: 'Severe street flooding submerging residential vehicles and ground-floor storefronts.',
  disasterType: 'flood',
  weatherVisibility: 'Clear daylight',
  detections: [
    {
      objectClass: 'building',
      label: 'Submerged Corner Pharmacy',
      description: 'Two-story commercial building surrounded by floodwater.',
      boundingBox: [120, 80, 480, 420],
      damageEvidence: 'Standing water 1.2m against front facade.',
      severity: 'high',
      uncertainty: 'Interior water intrusion occluded by shutter.',
      confidence: 0.91,
    },
    {
      objectClass: 'person',
      label: 'Stranded Resident on Porch',
      description: 'Adult waving near second-floor balcony.',
      boundingBox: [220, 210, 290, 260],
      damageEvidence: 'Isolated above floodline without boat egress.',
      severity: 'critical',
      uncertainty: 'Shadow slightly obscures lower torso.',
      confidence: 0.87,
    },
    {
      objectClass: 'flooded_region',
      label: 'Inundated Main Boulevard',
      description: 'Turbid brown water spanning roadway width.',
      boundingBox: [450, 10, 960, 990],
      damageEvidence: 'Road markings and curbs submerged.',
      severity: 'critical',
      uncertainty: 'Exact depth cannot be measured visually.',
      confidence: 0.96,
    },
  ],
};

const MOCK_DAMAGE_JSON = {
  overallDamageIndex: 82,
  affectedBuildingsCount: 6,
  affectedRoadsCount: 2,
  strandedVehiclesCount: 4,
  peopleAtRiskCount: 9,
  floodedAreaPercent: 64,
  criticalStructuralFindings: ['Ground-floor commercial inundation and bridge approach erosion.'],
  assetBreakdown: [
    {
      assetId: 'asset-1',
      category: 'building',
      assetName: 'Corner Pharmacy Block',
      damageLevel: 'High',
      estimatedImpact: 'Ground-floor flooding',
      structuralNotes: 'Masonry intact; electrical shutoff needed.',
      confidence: 0.89,
    },
  ],
};

const MOCK_GEO_JSON = {
  impactRadiusMeters: 750,
  watershedZone: 'Buffalo Bayou Lower Basin',
  evacuationCorridors: ['North Elevated Overpass Route 9'],
  blockedArterials: ['Main Boulevard Underpass'],
  nearbyFacilities: [
    {
      facilityId: 'fac-hosp-1',
      facilityName: 'Memorial Emergency Medical Center (Sample Location)',
      facilityType: 'hospital',
      distanceKm: 1.8,
      accessStatus: 'clear',
      routeNote: 'Accessible via North Elevated Overpass.',
    },
  ],
  spatialSummary: 'Primary northern hospital route clear; southern arterial severed by floodwater.',
};

const MOCK_RISK_JSON = {
  overallPriorityScore: 84,
  overallCategory: 'Critical',
  triageSummary: 'Critical life-safety exposure with stranded civilians and blocked southern arterial.',
  explainableFactors: [
    {
      factorName: 'Life Safety & Stranded Civilians',
      weightPercent: 40,
      rawScore: 95,
      weightedContribution: 38,
      rationale: '9 civilians at risk above floodline.',
    },
    {
      factorName: 'Structural & Infrastructure Damage',
      weightPercent: 30,
      rawScore: 80,
      weightedContribution: 24,
      rationale: '6 buildings and 2 roadways impacted.',
    },
    {
      factorName: 'Corridor Isolation',
      weightPercent: 30,
      rawScore: 73,
      weightedContribution: 22,
      rationale: 'Southern arterial impassable.',
    },
  ],
  zoneBreakdown: [
    {
      zoneId: 'zone-1',
      zoneName: 'Lower Bayou Core',
      priorityScore: 84,
      category: 'Critical',
      recommendedActionWindow: 'Immediate (< 15 mins)',
      factors: [
        {
          factorName: 'Civilian Evacuation Urgency',
          weightPercent: 100,
          rawScore: 85,
          weightedContribution: 85,
          rationale: 'Immediate boat extraction required.',
        },
      ],
    },
  ],
};

const MOCK_RESPONSE_JSON = {
  operationalBrief: 'Deploy swift-water rescue boats and high-water medical triage via North Overpass.',
  safetyCaveat: 'Commander authorization required prior to dispatch.',
  recommendations: [
    {
      unitType: 'Swift-Water Rescue Boat Team',
      category: 'rescue',
      quantity: 2,
      targetZone: 'Lower Bayou Core',
      priority: 'Critical',
      etaMinutes: 12,
      justification: 'Extract stranded civilians isolated above floodwater.',
    },
  ],
};

function createSequentialMockClient(): { client: GeminiClientLike; callCount: () => number } {
  let calls = 0;
  return {
    callCount: () => calls,
    client: {
      models: {
        generateContent: vi.fn(async (params) => {
          calls += 1;
          const sys = String(params.config?.systemInstruction ?? '');
          let payload: unknown = MOCK_VISION_JSON;
          if (sys.includes('Agent 2')) payload = MOCK_DAMAGE_JSON;
          else if (sys.includes('Agent 3')) payload = MOCK_GEO_JSON;
          else if (sys.includes('Agent 4')) payload = MOCK_RISK_JSON;
          else if (sys.includes('Agent 5')) payload = MOCK_RESPONSE_JSON;

          return { text: JSON.stringify(payload) } as unknown as Awaited<
            ReturnType<GeminiClientLike['models']['generateContent']>
          >;
        }),
      },
    },
  };
}

describe('Gemini API Service & Error Handling', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it('throws safe error when GEMINI_API_KEY is missing or placeholder', () => {
    delete process.env.GEMINI_API_KEY;
    expect(() => createGeminiClient()).toThrowError(GeminiServiceError);

    process.env.GEMINI_API_KEY = 'MY_GEMINI_API_KEY';
    expect(() => createGeminiClient()).toThrowError(/GEMINI_API_KEY/);
  });

  it('retries transient errors once and succeeds on second attempt', async () => {
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new Error('ETIMEDOUT transient'))
      .mockResolvedValueOnce({ text: '{"ok":true}' });

    const res = await generateWithTimeoutAndRetry(
      { model: 'gemini-4-hydrogen', contents: 'ping' },
      { client: { models: { generateContent } }, timeoutMs: 2000, maxAttempts: 2 }
    );
    expect(res.text).toBe('{"ok":true}');
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it('enforces timeout and maps upstream errors safely without leaking secrets', async () => {
    const slowClient: GeminiClientLike = {
      models: {
        generateContent: () => new Promise(() => {}),
      },
    };
    await expect(
      generateWithTimeoutAndRetry(
        { model: 'gemini-4-hydrogen', contents: 'slow' },
        { client: slowClient, timeoutMs: 30, maxAttempts: 1 }
      )
    ).rejects.toThrow(/timed out/);

    expect(formatSafeGeminiError(new Error('API_KEY_INVALID AIzaSecret123')).status).toBe(401);
    expect(formatSafeGeminiError(new Error('API_KEY_INVALID AIzaSecret123')).message).not.toContain(
      'AIzaSecret123'
    );
    expect(formatSafeGeminiError(new Error('RESOURCE_EXHAUSTED 429')).status).toBe(429);
    expect(formatSafeGeminiError(new SyntaxError('Unexpected token in JSON')).status).toBe(502);
  });
});

describe('Individual Agent Validators & Execution', () => {
  it('Vision Agent normalizes bounding boxes, validates demo path confinement, and counts classes', async () => {
    expect(normalizeBoundingBox([950, 400, 100, 200])).toEqual([100, 200, 950, 400]);
    expect(normalizeBoundingBox('bad')).toEqual([100, 100, 400, 400]);

    expect(() => resolveAndValidateImage(undefined, undefined, '/etc/passwd')).toThrowError(
      GeminiServiceError
    );

    const mockClient: GeminiClientLike = {
      models: {
        generateContent: vi.fn(async () => ({ text: JSON.stringify(MOCK_VISION_JSON) })) as never,
      },
    };
    const out = await runVisionAgent(
      { base64Data: VALID_PNG_BASE64, mimeType: 'image/png', sectorName: 'Lower Bayou' },
      mockClient
    );
    expect(out.detections).toHaveLength(3);
    expect(out.countsByClass.person).toBe(1);
    expect(out.countsByClass.building).toBe(1);
    expect(out.countsByClass.flooded_region).toBe(1);
    expect(() => validateVisionResponse({})).toThrowError(GeminiServiceError);
  });

  it('Damage Assessment Agent validates and clamps structural metrics', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        generateContent: vi.fn(async () => ({ text: JSON.stringify(MOCK_DAMAGE_JSON) })) as never,
      },
    };
    const visionOut = validateVisionResponse(MOCK_VISION_JSON);
    const damageOut = await runDamageAssessmentAgent(visionOut, mockClient);
    expect(damageOut.overallDamageIndex).toBe(82);
    expect(damageOut.affectedBuildingsCount).toBe(6);
    expect(() => validateDamageResponse({ overallDamageIndex: 10 })).toThrowError(GeminiServiceError);
  });

  it('Geo-Spatial Agent enriches coordinates and attaches ground-truth benchmark evaluation', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        generateContent: vi.fn(async () => ({ text: JSON.stringify(MOCK_GEO_JSON) })) as never,
      },
    };
    const visionOut = validateVisionResponse(MOCK_VISION_JSON);
    const damageOut = validateDamageResponse(MOCK_DAMAGE_JSON);
    const geoOut = await runGeospatialAgent(
      {
        visionOutput: visionOut,
        damageOutput: damageOut,
        location: { lat: 29.7604, lng: -95.3698, sectorName: 'Sector 4B · Lower Basin District (Demo)' },
        sampleFacilities: SAMPLE_FACILITIES,
      },
      mockClient
    );
    expect(geoOut.impactRadiusMeters).toBe(750);
    expect(geoOut.groundTruthEvaluation).toBeDefined();
    expect(geoOut.groundTruthEvaluation?.errorMeters).toBe(0);
    expect(geoOut.coordinates.locationConfidence).toBe('High');
    expect(() => validateGeospatialResponse({}, { lat: 0, lng: 0, sectorName: 'X' })).toThrowError(
      GeminiServiceError
    );
  });

  it('Risk Prioritisation Agent reconciles weighted scoring deterministically', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        generateContent: vi.fn(async () => ({ text: JSON.stringify(MOCK_RISK_JSON) })) as never,
      },
    };
    const riskOut = await runRiskPrioritisationAgent(
      {
        visionOutput: validateVisionResponse(MOCK_VISION_JSON),
        damageOutput: validateDamageResponse(MOCK_DAMAGE_JSON),
        geoOutput: validateGeospatialResponse(MOCK_GEO_JSON, {
          lat: 29.7499,
          lng: -95.3584,
          sectorName: 'Bayou',
        }),
      },
      mockClient
    );
    expect(riskOut.overallPriorityScore).toBe(84);
    expect(riskOut.overallCategory).toBe('Critical');
    expect(() => validateRiskResponse({ explainableFactors: [] })).toThrowError(GeminiServiceError);
  });

  it('Emergency Response Agent enforces humanApprovalRequired=true and pending status', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        generateContent: vi.fn(async () => ({ text: JSON.stringify(MOCK_RESPONSE_JSON) })) as never,
      },
    };
    const respOut = await runEmergencyResponseAgent(
      {
        damageOutput: validateDamageResponse(MOCK_DAMAGE_JSON),
        geoOutput: validateGeospatialResponse(MOCK_GEO_JSON, {
          lat: 29.7499,
          lng: -95.3584,
          sectorName: 'Bayou',
        }),
        riskOutput: validateRiskResponse(MOCK_RISK_JSON),
      },
      mockClient
    );
    expect(respOut.humanApprovalRequired).toBe(true);
    expect(respOut.recommendations[0].approvalStatus).toBe('pending');
    expect(() => validateResponseAgentOutput({ recommendations: [] })).toThrowError(
      GeminiServiceError
    );
  });
});

describe('5-Agent Sequential Orchestration & Deduplication Cache', () => {
  it('executes Stages 1 -> 5 sequentially and avoids duplicate Gemini calls via cache', async () => {
    const cache = new StageResultCache(60_000);
    const { client, callCount } = createSequentialMockClient();

    const firstRun = await runSequentialFiveAgentPipeline(
      {
        imageBase64: VALID_PNG_BASE64,
        mimeType: 'image/png',
        location: { lat: 29.7499, lng: -95.3584, sectorName: 'Bayou Sector 4' },
      },
      { cache, client }
    );

    expect(callCount()).toBe(5);
    expect(firstRun.stage1.fromCache).toBe(false);
    expect(firstRun.stage4.output.overallCategory).toBe('Critical');
    expect(firstRun.stage5.output.humanApprovalRequired).toBe(true);

    // Second run with identical input hits cache across all 5 stages without calling Gemini
    const secondRun = await runSequentialFiveAgentPipeline(
      {
        imageBase64: VALID_PNG_BASE64,
        mimeType: 'image/png',
        location: { lat: 29.7499, lng: -95.3584, sectorName: 'Bayou Sector 4' },
      },
      { cache, client }
    );

    expect(callCount()).toBe(5);
    expect(secondRun.stage1.fromCache).toBe(true);
    expect(secondRun.stage5.fromCache).toBe(true);

    // Force refresh bypasses cache
    const forced = await executeAgentStage(
      1,
      {
        imageBase64: VALID_PNG_BASE64,
        mimeType: 'image/png',
        location: { lat: 29.7499, lng: -95.3584, sectorName: 'Bayou Sector 4' },
        forceRefresh: true,
      },
      { cache, client }
    );
    expect(forced.fromCache).toBe(false);
    expect(callCount()).toBe(6);
  });

  it('rejects out-of-order stage invocation missing upstream outputs', async () => {
    await expect(executeAgentStage(2, {})).rejects.toThrow(/Stage 1 Vision output is required/);
    await expect(executeAgentStage(4, {})).rejects.toThrow(/Stage 1-3 outputs are required/);
    await expect(executeAgentStage(5, {})).rejects.toThrow(/Stage 2-4 outputs are required/);
  });
});

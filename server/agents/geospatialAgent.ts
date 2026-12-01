import { ThinkingLevel, Type } from '@google/genai';
import { PRESET_SCENARIOS } from '../../src/data/floodDemo.ts';
import {
  DamageStageOutput,
  GeoCoordinates,
  GeospatialProximityItem,
  GeoStageOutput,
  SampleFacility,
  VisionStageOutput,
} from '../../src/types/disaster.ts';
import { evaluateGeoreferencing, haversineDistanceMeters } from '../../src/utils/riskMath.ts';
import { sanitizeText } from '../../src/utils/validation.ts';
import { SERVER_CONFIG } from '../config/env.ts';
import {
  GeminiClientLike,
  GeminiServiceError,
  generateWithTimeoutAndRetry,
} from '../services/geminiService.ts';

function findNearestBenchmark(location: GeoCoordinates) {
  let best = PRESET_SCENARIOS[0];
  let minMeters = Infinity;
  for (const preset of PRESET_SCENARIOS) {
    const dist = haversineDistanceMeters(
      location.lat,
      location.lng,
      preset.location.lat,
      preset.location.lng
    );
    if (dist < minMeters) {
      minMeters = dist;
      best = preset;
    }
  }
  return best;
}

export function validateGeospatialResponse(
  raw: unknown,
  location: GeoCoordinates
): GeoStageOutput {
  if (!raw || typeof raw !== 'object') {
    throw new GeminiServiceError('Geo-Spatial Agent returned invalid JSON.', 502);
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.nearbyFacilities)) {
    throw new GeminiServiceError('Geo-Spatial Agent output is missing nearbyFacilities.', 502);
  }

  const radius = Number(obj.impactRadiusMeters);
  const impactRadiusMeters = Number.isFinite(radius)
    ? Math.max(100, Math.min(10000, Math.round(radius)))
    : 650;

  const nearbyFacilities: GeospatialProximityItem[] = obj.nearbyFacilities
    .slice(0, 12)
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const rawType = typeof rec.facilityType === 'string' ? rec.facilityType : 'hospital';
      const facilityType =
        rawType === 'hospital' || rawType === 'shelter' || rawType === 'command_post'
          ? rawType
          : 'hospital';
      const rawAccess = typeof rec.accessStatus === 'string' ? rec.accessStatus : 'restricted';
      const accessStatus =
        rawAccess === 'clear' || rawAccess === 'restricted' || rawAccess === 'blocked'
          ? rawAccess
          : 'restricted';
      const dist = Number(rec.distanceKm);

      return {
        facilityId: sanitizeText(rec.facilityId, 60) || `fac-${idx + 1}`,
        facilityName: sanitizeText(rec.facilityName, 140) || `Sample Facility ${idx + 1}`,
        facilityType,
        distanceKm: Number.isFinite(dist) ? Math.max(0.1, Number(dist.toFixed(2))) : 2.0,
        accessStatus,
        routeNote: sanitizeText(rec.routeNote, 240) || 'Evaluated against sector access.',
      };
    });

  const benchmark = findNearestBenchmark(location);
  const groundTruthEvaluation = evaluateGeoreferencing({
    estimatedLat: location.lat,
    estimatedLng: location.lng,
    groundTruthLat: benchmark.location.lat,
    groundTruthLng: benchmark.location.lng,
    referenceLabel: benchmark.title,
  });

  const enrichedCoords: GeoCoordinates = {
    ...location,
    locationSource: location.locationSource ?? 'Operator GPS',
    locationConfidence:
      location.locationConfidence ??
      (groundTruthEvaluation.errorMeters <= 250
        ? 'High'
        : groundTruthEvaluation.errorMeters <= 1500
          ? 'Medium'
          : 'Low'),
    locationConfidenceScore:
      location.locationConfidenceScore ??
      (groundTruthEvaluation.errorMeters <= 250
        ? 0.94
        : groundTruthEvaluation.errorMeters <= 1500
          ? 0.78
          : 0.6),
  };

  return {
    coordinates: enrichedCoords,
    impactRadiusMeters,
    watershedZone: sanitizeText(obj.watershedZone, 140) || location.sectorName,
    evacuationCorridors: Array.isArray(obj.evacuationCorridors)
      ? obj.evacuationCorridors.slice(0, 8).map((c) => sanitizeText(c, 200)).filter(Boolean)
      : [],
    blockedArterials: Array.isArray(obj.blockedArterials)
      ? obj.blockedArterials.slice(0, 8).map((b) => sanitizeText(b, 200)).filter(Boolean)
      : [],
    nearbyFacilities,
    spatialSummary:
      sanitizeText(obj.spatialSummary, 500) ||
      'Geospatial perimeter and sample care facility accessibility evaluated.',
    groundTruthEvaluation,
  };
}

export async function runGeospatialAgent(
  params: {
    visionOutput: VisionStageOutput;
    damageOutput: DamageStageOutput;
    location: GeoCoordinates;
    sampleFacilities: SampleFacility[];
  },
  client?: GeminiClientLike
): Promise<GeoStageOutput> {
  const response = await generateWithTimeoutAndRetry(
    {
      model: SERVER_CONFIG.geminiModel,
      contents: `Analyze geospatial perimeter, evacuation corridors, blocked arterials, and access to nearby sample hospitals/shelters for incident at (${params.location.lat}, ${params.location.lng}) in "${sanitizeText(params.location.sectorName, 120)}".
Vision summary: ${params.visionOutput.sceneSummary}
Damage summary: ${JSON.stringify(params.damageOutput)}
Available sample facilities: ${JSON.stringify(params.sampleFacilities)}`,
      config: {
        systemInstruction:
          'You are Agent 3 (Geo-Spatial Agent) in DISASTER-X AI. Compute realistic impactRadiusMeters (200-2500), watershedZone, evacuationCorridors, blockedArterials, and assess accessStatus (clear/restricted/blocked) to the provided sample facilities.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            impactRadiusMeters: { type: Type.INTEGER },
            watershedZone: { type: Type.STRING },
            evacuationCorridors: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            blockedArterials: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            nearbyFacilities: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  facilityId: { type: Type.STRING },
                  facilityName: { type: Type.STRING },
                  facilityType: {
                    type: Type.STRING,
                    enum: ['hospital', 'shelter', 'command_post'],
                  },
                  distanceKm: { type: Type.NUMBER },
                  accessStatus: {
                    type: Type.STRING,
                    enum: ['clear', 'restricted', 'blocked'],
                  },
                  routeNote: { type: Type.STRING },
                },
                required: [
                  'facilityId',
                  'facilityName',
                  'facilityType',
                  'distanceKm',
                  'accessStatus',
                  'routeNote',
                ],
              },
            },
            spatialSummary: { type: Type.STRING },
          },
          required: [
            'impactRadiusMeters',
            'watershedZone',
            'evacuationCorridors',
            'blockedArterials',
            'nearbyFacilities',
            'spatialSummary',
          ],
        },
      },
    },
    { client }
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return validateGeospatialResponse(parsed, params.location);
}

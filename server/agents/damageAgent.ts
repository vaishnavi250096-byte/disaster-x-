import { ThinkingLevel, Type } from '@google/genai';
import {
  DamageAssetItem,
  DamageStageOutput,
  ObjectClass,
  RiskCategory,
  VisionStageOutput,
} from '../../src/types/disaster.ts';
import { sanitizeText } from '../../src/utils/validation.ts';
import { SERVER_CONFIG } from '../config/env.ts';
import {
  GeminiClientLike,
  GeminiServiceError,
  generateWithTimeoutAndRetry,
} from '../services/geminiService.ts';

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function validateDamageResponse(raw: unknown): DamageStageOutput {
  if (!raw || typeof raw !== 'object') {
    throw new GeminiServiceError('Damage Assessment Agent returned invalid JSON.', 502);
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.assetBreakdown)) {
    throw new GeminiServiceError('Damage Assessment Agent output is missing assetBreakdown.', 502);
  }

  const validCats: ObjectClass[] = ['building', 'vehicle', 'person', 'road', 'flooded_region'];
  const validLevels: RiskCategory[] = ['Critical', 'High', 'Medium', 'Low'];

  const assetBreakdown: DamageAssetItem[] = obj.assetBreakdown.slice(0, 20).map((item, idx) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const cat = validCats.includes(rec.category as ObjectClass)
      ? (rec.category as ObjectClass)
      : 'building';
    const level = validLevels.includes(rec.damageLevel as RiskCategory)
      ? (rec.damageLevel as RiskCategory)
      : 'Medium';
    const conf = Number(rec.confidence);

    return {
      assetId: sanitizeText(rec.assetId, 60) || `asset-${idx + 1}`,
      category: cat,
      assetName: sanitizeText(rec.assetName, 120) || `Asset Group ${idx + 1}`,
      damageLevel: level,
      estimatedImpact: sanitizeText(rec.estimatedImpact, 220) || 'Localized flood/storm impact.',
      structuralNotes: sanitizeText(rec.structuralNotes, 260) || 'Structural inspection noted.',
      confidence: Number.isFinite(conf) ? Math.max(0.05, Math.min(0.99, Number(conf.toFixed(2)))) : 0.8,
    };
  });

  const findings = Array.isArray(obj.criticalStructuralFindings)
    ? obj.criticalStructuralFindings
        .slice(0, 10)
        .map((f) => sanitizeText(f, 260))
        .filter(Boolean)
    : [];

  return {
    overallDamageIndex: clampInt(obj.overallDamageIndex, 0, 100, 50),
    affectedBuildingsCount: clampInt(obj.affectedBuildingsCount, 0, 10000, 0),
    affectedRoadsCount: clampInt(obj.affectedRoadsCount, 0, 1000, 0),
    strandedVehiclesCount: clampInt(obj.strandedVehiclesCount, 0, 10000, 0),
    peopleAtRiskCount: clampInt(obj.peopleAtRiskCount, 0, 50000, 0),
    floodedAreaPercent: clampInt(obj.floodedAreaPercent, 0, 100, 0),
    criticalStructuralFindings:
      findings.length > 0 ? findings : ['Damage assessment completed from vision detections.'],
    assetBreakdown,
  };
}

export async function runDamageAssessmentAgent(
  visionOutput: VisionStageOutput,
  client?: GeminiClientLike
): Promise<DamageStageOutput> {
  const response = await generateWithTimeoutAndRetry(
    {
      model: SERVER_CONFIG.geminiModel,
      contents: `Evaluate the structural, transportation, and civilian exposure impact based strictly on this Vision Agent JSON output:\n${JSON.stringify(
        visionOutput
      )}`,
      config: {
        systemInstruction:
          'You are Agent 2 (Damage Assessment Agent) in DISASTER-X AI. Convert Vision Agent detections into structured engineering & life-safety damage counts, flooded area percentage estimate (0-100), overallDamageIndex (0-100), critical findings, and an assetBreakdown array.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallDamageIndex: { type: Type.INTEGER },
            affectedBuildingsCount: { type: Type.INTEGER },
            affectedRoadsCount: { type: Type.INTEGER },
            strandedVehiclesCount: { type: Type.INTEGER },
            peopleAtRiskCount: { type: Type.INTEGER },
            floodedAreaPercent: { type: Type.INTEGER },
            criticalStructuralFindings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            assetBreakdown: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  assetId: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    enum: ['building', 'vehicle', 'person', 'road', 'flooded_region'],
                  },
                  assetName: { type: Type.STRING },
                  damageLevel: {
                    type: Type.STRING,
                    enum: ['Critical', 'High', 'Medium', 'Low'],
                  },
                  estimatedImpact: { type: Type.STRING },
                  structuralNotes: { type: Type.STRING },
                  confidence: { type: Type.NUMBER },
                },
                required: [
                  'assetId',
                  'category',
                  'assetName',
                  'damageLevel',
                  'estimatedImpact',
                  'structuralNotes',
                  'confidence',
                ],
              },
            },
          },
          required: [
            'overallDamageIndex',
            'affectedBuildingsCount',
            'affectedRoadsCount',
            'strandedVehiclesCount',
            'peopleAtRiskCount',
            'floodedAreaPercent',
            'criticalStructuralFindings',
            'assetBreakdown',
          ],
        },
      },
    },
    { client }
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return validateDamageResponse(parsed);
}

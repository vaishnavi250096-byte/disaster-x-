import { ThinkingLevel, Type } from '@google/genai';
import {
  DamageStageOutput,
  GeoStageOutput,
  RiskFactor,
  RiskStageOutput,
  VisionStageOutput,
  ZoneRiskAssessment,
} from '../../src/types/disaster.ts';
import { calculateWeightedPriorityScore } from '../../src/utils/riskMath.ts';
import { sanitizeText } from '../../src/utils/validation.ts';
import { SERVER_CONFIG } from '../config/env.ts';
import {
  GeminiClientLike,
  GeminiServiceError,
  generateWithTimeoutAndRetry,
} from '../services/geminiService.ts';

function sanitizeFactors(raw: unknown): RiskFactor[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 8).map((item, idx) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      factorName: sanitizeText(rec.factorName, 100) || `Risk Factor ${idx + 1}`,
      weightPercent: Number(rec.weightPercent) || 20,
      rawScore: Number(rec.rawScore) || 50,
      weightedContribution: Number(rec.weightedContribution) || 10,
      rationale: sanitizeText(rec.rationale, 240) || 'Evaluated from upstream disaster signals.',
    };
  });
}

export function validateRiskResponse(raw: unknown): RiskStageOutput {
  if (!raw || typeof raw !== 'object') {
    throw new GeminiServiceError('Risk Prioritisation Agent returned invalid JSON.', 502);
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.explainableFactors) || obj.explainableFactors.length === 0) {
    throw new GeminiServiceError(
      'Risk Prioritisation Agent output is missing explainableFactors.',
      502
    );
  }

  // Reconcile weighted factor math deterministically so scores are always exact & auditable
  const reconciled = calculateWeightedPriorityScore(sanitizeFactors(obj.explainableFactors));

  const zoneBreakdown: ZoneRiskAssessment[] = Array.isArray(obj.zoneBreakdown)
    ? obj.zoneBreakdown.slice(0, 8).map((zone, idx) => {
        const z = (zone && typeof zone === 'object' ? zone : {}) as Record<string, unknown>;
        const zoneFactors = sanitizeFactors(z.factors);
        const zoneCalc =
          zoneFactors.length > 0
            ? calculateWeightedPriorityScore(zoneFactors)
            : {
                factors: [
                  {
                    factorName: 'Sector Composite Exposure',
                    weightPercent: 100,
                    rawScore: reconciled.totalScore,
                    weightedContribution: reconciled.totalScore,
                    rationale: 'Inherited from sector priority assessment.',
                  },
                ],
                totalScore: reconciled.totalScore,
                category: reconciled.category,
              };

        return {
          zoneId: sanitizeText(z.zoneId, 60) || `zone-${idx + 1}`,
          zoneName: sanitizeText(z.zoneName, 120) || `Assessment Zone ${idx + 1}`,
          priorityScore: zoneCalc.totalScore,
          category: zoneCalc.category,
          recommendedActionWindow:
            sanitizeText(z.recommendedActionWindow, 80) || 'Urgent (< 45 mins)',
          factors: zoneCalc.factors,
        };
      })
    : [];

  return {
    overallPriorityScore: reconciled.totalScore,
    overallCategory: reconciled.category,
    triageSummary:
      sanitizeText(obj.triageSummary, 500) ||
      'Explainable composite priority score calculated from structural, life-safety, and corridor isolation weights.',
    explainableFactors: reconciled.factors,
    zoneBreakdown,
  };
}

export async function runRiskPrioritisationAgent(
  params: {
    visionOutput: VisionStageOutput;
    damageOutput: DamageStageOutput;
    geoOutput: GeoStageOutput;
  },
  client?: GeminiClientLike
): Promise<RiskStageOutput> {
  const response = await generateWithTimeoutAndRetry(
    {
      model: SERVER_CONFIG.geminiModel,
      contents: `Compute an explainable weighted priority score (0-100) and Critical/High/Medium/Low risk categorization from these upstream agent outputs:
Vision: ${params.visionOutput.sceneSummary}
Damage: ${JSON.stringify(params.damageOutput)}
Geo-Spatial: ${JSON.stringify(params.geoOutput)}`,
      config: {
        systemInstruction:
          'You are Agent 4 (Risk Prioritisation Agent) in DISASTER-X AI. Produce an explainable multi-factor scoring breakdown where factor weights sum to 100%, each weightedContribution equals Math.round(rawScore * weightPercent / 100), and overallPriorityScore matches the sum of weightedContributions. Classify >=80 as Critical, 60-79 as High, 35-59 as Medium, <35 as Low. Also provide 2-3 zoneBreakdown sub-zones.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallPriorityScore: { type: Type.INTEGER },
            overallCategory: {
              type: Type.STRING,
              enum: ['Critical', 'High', 'Medium', 'Low'],
            },
            triageSummary: { type: Type.STRING },
            explainableFactors: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  factorName: { type: Type.STRING },
                  weightPercent: { type: Type.INTEGER },
                  rawScore: { type: Type.INTEGER },
                  weightedContribution: { type: Type.INTEGER },
                  rationale: { type: Type.STRING },
                },
                required: [
                  'factorName',
                  'weightPercent',
                  'rawScore',
                  'weightedContribution',
                  'rationale',
                ],
              },
            },
            zoneBreakdown: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  zoneId: { type: Type.STRING },
                  zoneName: { type: Type.STRING },
                  priorityScore: { type: Type.INTEGER },
                  category: {
                    type: Type.STRING,
                    enum: ['Critical', 'High', 'Medium', 'Low'],
                  },
                  recommendedActionWindow: { type: Type.STRING },
                  factors: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        factorName: { type: Type.STRING },
                        weightPercent: { type: Type.INTEGER },
                        rawScore: { type: Type.INTEGER },
                        weightedContribution: { type: Type.INTEGER },
                        rationale: { type: Type.STRING },
                      },
                      required: [
                        'factorName',
                        'weightPercent',
                        'rawScore',
                        'weightedContribution',
                        'rationale',
                      ],
                    },
                  },
                },
                required: [
                  'zoneId',
                  'zoneName',
                  'priorityScore',
                  'category',
                  'recommendedActionWindow',
                  'factors',
                ],
              },
            },
          },
          required: [
            'overallPriorityScore',
            'overallCategory',
            'triageSummary',
            'explainableFactors',
            'zoneBreakdown',
          ],
        },
      },
    },
    { client }
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return validateRiskResponse(parsed);
}

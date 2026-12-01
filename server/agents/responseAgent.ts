import { ThinkingLevel, Type } from '@google/genai';
import {
  DamageStageOutput,
  GeoStageOutput,
  ResourceRecommendation,
  ResponseStageOutput,
  RiskCategory,
  RiskStageOutput,
} from '../../src/types/disaster.ts';
import { sanitizeText } from '../../src/utils/validation.ts';
import { SERVER_CONFIG } from '../config/env.ts';
import {
  GeminiClientLike,
  GeminiServiceError,
  generateWithTimeoutAndRetry,
} from '../services/geminiService.ts';

const VALID_CATEGORIES = new Set(['rescue', 'medical', 'engineering', 'shelter', 'logistics']);
const VALID_PRIORITIES = new Set<RiskCategory>(['Critical', 'High', 'Medium', 'Low']);

export function validateResponseAgentOutput(raw: unknown): ResponseStageOutput {
  if (!raw || typeof raw !== 'object') {
    throw new GeminiServiceError('Emergency Response Agent returned invalid JSON.', 502);
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.recommendations) || obj.recommendations.length === 0) {
    throw new GeminiServiceError(
      'Emergency Response Agent output is missing recommendations.',
      502
    );
  }

  const recommendations: ResourceRecommendation[] = obj.recommendations
    .slice(0, 10)
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const rawCat = typeof rec.category === 'string' ? rec.category : 'rescue';
      const category = VALID_CATEGORIES.has(rawCat)
        ? (rawCat as ResourceRecommendation['category'])
        : 'rescue';

      const rawPriority = typeof rec.priority === 'string' ? rec.priority : 'High';
      const priority = VALID_PRIORITIES.has(rawPriority as RiskCategory)
        ? (rawPriority as RiskCategory)
        : 'High';

      const qty = Math.max(1, Math.min(50, Math.round(Number(rec.quantity) || 1)));
      const eta = Math.max(1, Math.min(480, Math.round(Number(rec.etaMinutes) || 15)));

      return {
        id: `res-live-${Date.now()}-${idx + 1}`,
        unitType: sanitizeText(rec.unitType, 120) || `Response Unit ${idx + 1}`,
        category,
        quantity: qty,
        targetZone: sanitizeText(rec.targetZone, 140) || 'Primary Incident Zone',
        priority,
        etaMinutes: eta,
        justification:
          sanitizeText(rec.justification, 280) ||
          'Recommended based on upstream risk and access evaluation.',
        approvalStatus: 'pending',
      };
    });

  return {
    operationalBrief:
      sanitizeText(obj.operationalBrief, 500) ||
      'Prioritized resource recommendations prepared for commander review.',
    humanApprovalRequired: true,
    safetyCaveat:
      sanitizeText(obj.safetyCaveat, 300) ||
      'All AI-recommended deployments require explicit human authorization prior to dispatch.',
    recommendations,
  };
}

export async function runEmergencyResponseAgent(
  params: {
    damageOutput: DamageStageOutput;
    geoOutput: GeoStageOutput;
    riskOutput: RiskStageOutput;
  },
  client?: GeminiClientLike
): Promise<ResponseStageOutput> {
  const response = await generateWithTimeoutAndRetry(
    {
      model: SERVER_CONFIG.geminiModel,
      contents: `Generate prioritized emergency resource recommendations requiring human commander approval based on:
Damage: ${JSON.stringify(params.damageOutput)}
Geo-Spatial: ${JSON.stringify(params.geoOutput)}
Risk Prioritisation: ${JSON.stringify(params.riskOutput)}`,
      config: {
        systemInstruction:
          'You are Agent 5 (Emergency Response Agent) in DISASTER-X AI. Recommend 3 to 5 concrete emergency units (rescue boats, USAR teams, ambulances, dewatering pumps, shelter support) matched to blocked corridors and risk zones. Every recommendation is advisory and requires human approval.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            operationalBrief: { type: Type.STRING },
            safetyCaveat: { type: Type.STRING },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  unitType: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    enum: ['rescue', 'medical', 'engineering', 'shelter', 'logistics'],
                  },
                  quantity: { type: Type.INTEGER },
                  targetZone: { type: Type.STRING },
                  priority: {
                    type: Type.STRING,
                    enum: ['Critical', 'High', 'Medium', 'Low'],
                  },
                  etaMinutes: { type: Type.INTEGER },
                  justification: { type: Type.STRING },
                },
                required: [
                  'unitType',
                  'category',
                  'quantity',
                  'targetZone',
                  'priority',
                  'etaMinutes',
                  'justification',
                ],
              },
            },
          },
          required: ['operationalBrief', 'safetyCaveat', 'recommendations'],
        },
      },
    },
    { client }
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return validateResponseAgentOutput(parsed);
}

import { ThinkingLevel, Type } from '@google/genai';
import fs from 'fs';
import path from 'path';
import {
  DetectionObject,
  ObjectClass,
  VisionStageOutput,
} from '../../src/types/disaster.ts';
import { sanitizeText, validateBase64Image } from '../../src/utils/validation.ts';
import { SERVER_CONFIG } from '../config/env.ts';
import {
  GeminiClientLike,
  GeminiServiceError,
  generateWithTimeoutAndRetry,
} from '../services/geminiService.ts';

/**
 * Resolves either a base64 upload or a confined local demo asset into validated
 * JPEG/PNG base64 data.
 */
export function resolveAndValidateImage(
  imageBase64?: unknown,
  mimeType?: unknown,
  imageUrl?: unknown
): { base64Data: string; resolvedMimeType: 'image/jpeg' | 'image/png' } {
  if (typeof imageBase64 === 'string' && imageBase64.trim().length > 0) {
    const check = validateBase64Image(imageBase64, mimeType);
    if (!check.valid || !check.cleanBase64 || !check.mimeType) {
      throw new GeminiServiceError(check.error || 'Invalid uploaded image.', 400);
    }
    return { base64Data: check.cleanBase64, resolvedMimeType: check.mimeType };
  }

  if (typeof imageUrl === 'string' && imageUrl.startsWith('/src/assets/images/')) {
    const baseDir = path.resolve(process.cwd(), 'src/assets/images');
    const fileName = path.basename(imageUrl);
    const resolvedPath = path.resolve(baseDir, fileName);
    if (!resolvedPath.startsWith(baseDir + path.sep) || !fs.existsSync(resolvedPath)) {
      throw new GeminiServiceError('Requested demo asset image could not be found.', 404);
    }
    const buffer = fs.readFileSync(resolvedPath);
    const ext = path.extname(resolvedPath).toLowerCase();
    return {
      base64Data: buffer.toString('base64'),
      resolvedMimeType: ext === '.png' ? 'image/png' : 'image/jpeg',
    };
  }

  throw new GeminiServiceError('Provide a valid JPG or PNG image to analyze.', 400);
}

/**
 * Clamps and orders normalized [ymin, xmin, ymax, xmax] bounding boxes to 0..1000.
 */
export function normalizeBoundingBox(raw: unknown): [number, number, number, number] {
  if (!Array.isArray(raw) || raw.length < 4) {
    return [100, 100, 400, 400];
  }
  const nums = raw.slice(0, 4).map((val) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(1000, Math.round(n)));
  });

  const ymin = Math.min(nums[0], nums[2]);
  const ymax = Math.max(nums[0], nums[2]);
  const xmin = Math.min(nums[1], nums[3]);
  const xmax = Math.max(nums[1], nums[3]);

  return [
    ymin,
    xmin,
    Math.min(1000, Math.max(ymin + 15, ymax)),
    Math.min(1000, Math.max(xmin + 15, xmax)),
  ];
}

export function validateVisionResponse(raw: unknown): VisionStageOutput {
  if (!raw || typeof raw !== 'object') {
    throw new GeminiServiceError('Vision Agent returned an invalid JSON object.', 502);
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.detections)) {
    throw new GeminiServiceError('Vision Agent output is missing the detections array.', 502);
  }

  const countsByClass: Record<ObjectClass, number> = {
    building: 0,
    vehicle: 0,
    person: 0,
    road: 0,
    flooded_region: 0,
  };

  const detections: DetectionObject[] = obj.detections.slice(0, 30).map((item, index) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const rawClass = typeof rec.objectClass === 'string' ? rec.objectClass : 'building';
    const objectClass: ObjectClass =
      rawClass in countsByClass ? (rawClass as ObjectClass) : 'building';
    countsByClass[objectClass] += 1;

    const rawSeverity = typeof rec.severity === 'string' ? rec.severity : 'medium';
    const severity =
      rawSeverity === 'critical' ||
      rawSeverity === 'high' ||
      rawSeverity === 'medium' ||
      rawSeverity === 'low'
        ? rawSeverity
        : 'medium';

    const rawConf = Number(rec.confidence);
    const confidence = Number.isFinite(rawConf)
      ? Math.max(0.05, Math.min(0.99, Number(rawConf.toFixed(2))))
      : 0.75;

    return {
      id: `det-live-${Date.now()}-${index + 1}`,
      objectClass,
      label: sanitizeText(rec.label, 80) || `${objectClass} #${index + 1}`,
      description: sanitizeText(rec.description, 260) || 'Detected disaster scene object.',
      boundingBox: normalizeBoundingBox(rec.boundingBox),
      damageEvidence:
        sanitizeText(rec.damageEvidence, 260) || 'Visual inspection evidence recorded.',
      severity,
      uncertainty:
        sanitizeText(rec.uncertainty, 260) || 'Standard aerial perspective uncertainty.',
      confidence,
    };
  });

  const rawType = typeof obj.disasterType === 'string' ? obj.disasterType : 'flood';
  const disasterType =
    rawType === 'flood' || rawType === 'structural' || rawType === 'storm' || rawType === 'mixed'
      ? rawType
      : 'flood';

  return {
    sceneSummary:
      sanitizeText(obj.sceneSummary, 600) || 'Disaster scene analyzed via Gemini Vision.',
    disasterType,
    weatherVisibility:
      sanitizeText(obj.weatherVisibility, 160) || 'Daylight operational visibility',
    detections,
    countsByClass,
  };
}

export async function runVisionAgent(
  params: {
    base64Data: string;
    mimeType: 'image/jpeg' | 'image/png';
    sectorName?: string;
  },
  client?: GeminiClientLike
): Promise<VisionStageOutput> {
  const safeSector = sanitizeText(params.sectorName, 120);

  const response = await generateWithTimeoutAndRetry(
    {
      model: SERVER_CONFIG.geminiModel,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
          {
            text: `Analyze this disaster scene photograph${safeSector ? ` from ${safeSector}` : ''}.
Identify visible objects strictly across these 5 object classes: "building", "vehicle", "person", "road", "flooded_region".
For each visible object or region (aim for 6 to 14 distinct high-signal detections), return:
- objectClass: one of building, vehicle, person, road, flooded_region
- label: short descriptive title (3-6 words)
- description: concise visual observation
- boundingBox: [ymin, xmin, ymax, xmax] normalized integer coordinates from 0 to 1000
- damageEvidence: physical evidence of flooding, collapse, blockage, or stranding
- severity: one of critical, high, medium, low
- uncertainty: explicit statement of visual occlusion, depth ambiguity, or estimation uncertainty
- confidence: float between 0.0 and 1.0`,
          },
        ],
      },
      config: {
        systemInstruction:
          'You are Agent 1 (Vision Agent) in DISASTER-X AI. Detect buildings, vehicles, people, roads, and flooded regions with accurate 0-1000 normalized bounding boxes [ymin, xmin, ymax, xmax]. Never fabricate objects not visible in the image.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sceneSummary: { type: Type.STRING },
            disasterType: {
              type: Type.STRING,
              enum: ['flood', 'structural', 'storm', 'mixed'],
            },
            weatherVisibility: { type: Type.STRING },
            detections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  objectClass: {
                    type: Type.STRING,
                    enum: ['building', 'vehicle', 'person', 'road', 'flooded_region'],
                  },
                  label: { type: Type.STRING },
                  description: { type: Type.STRING },
                  boundingBox: {
                    type: Type.ARRAY,
                    items: { type: Type.INTEGER },
                  },
                  damageEvidence: { type: Type.STRING },
                  severity: {
                    type: Type.STRING,
                    enum: ['critical', 'high', 'medium', 'low'],
                  },
                  uncertainty: { type: Type.STRING },
                  confidence: { type: Type.NUMBER },
                },
                required: [
                  'objectClass',
                  'label',
                  'description',
                  'boundingBox',
                  'damageEvidence',
                  'severity',
                  'uncertainty',
                  'confidence',
                ],
              },
            },
          },
          required: ['sceneSummary', 'disasterType', 'weatherVisibility', 'detections'],
        },
      },
    },
    { client }
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return validateVisionResponse(parsed);
}

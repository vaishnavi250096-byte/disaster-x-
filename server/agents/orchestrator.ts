import crypto from 'crypto';
import { SAMPLE_FACILITIES } from '../../src/data/floodDemo.ts';
import {
  DamageStageOutput,
  GeoCoordinates,
  GeoStageOutput,
  ResponseStageOutput,
  RiskStageOutput,
  SampleFacility,
  VisionStageOutput,
} from '../../src/types/disaster.ts';
import { SERVER_CONFIG } from '../config/env.ts';
import { GeminiClientLike, GeminiServiceError } from '../services/geminiService.ts';
import { runDamageAssessmentAgent } from './damageAgent.ts';
import { runGeospatialAgent } from './geospatialAgent.ts';
import { runEmergencyResponseAgent } from './responseAgent.ts';
import { runRiskPrioritisationAgent } from './riskAgent.ts';
import { resolveAndValidateImage, runVisionAgent } from './visionAgent.ts';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Deduplication cache keyed by SHA-256 of canonical stage inputs to prevent
 * redundant Gemini API requests on repeated clicks or identical payloads.
 */
export class StageResultCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private ttlMs: number;

  constructor(ttlMs = SERVER_CONFIG.cacheTtlMs) {
    this.ttlMs = ttlMs;
  }

  public computeKey(stage: number, input: unknown): string {
    const hash = crypto
      .createHash('sha256')
      .update(`${stage}:${JSON.stringify(input)}`)
      .digest('hex');
    return `stage-${stage}-${hash}`;
  }

  public get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  public set<T>(key: string, value: T): void {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  public clear(): void {
    this.store.clear();
  }
}

export interface StageExecutionPayload {
  imageBase64?: string;
  mimeType?: string;
  imageUrl?: string;
  location?: GeoCoordinates;
  visionOutput?: VisionStageOutput;
  damageOutput?: DamageStageOutput;
  geoOutput?: GeoStageOutput;
  riskOutput?: RiskStageOutput;
  forceRefresh?: boolean;
}

export interface StageExecutionResult<T = unknown> {
  stage: 1 | 2 | 3 | 4 | 5;
  modelUsed: string;
  durationMs: number;
  fromCache: boolean;
  output: T;
}

/**
 * Executes a single validated stage of the 5-agent sequential pipeline,
 * leveraging SHA-256 caching to avoid duplicate upstream Gemini requests.
 */
export async function executeAgentStage(
  stage: 1 | 2 | 3 | 4 | 5,
  payload: StageExecutionPayload,
  options?: {
    cache?: StageResultCache;
    client?: GeminiClientLike;
    sampleFacilities?: SampleFacility[];
  }
): Promise<StageExecutionResult> {
  const started = Date.now();
  const cache = options?.cache;
  const client = options?.client;
  const facilities = options?.sampleFacilities ?? SAMPLE_FACILITIES;

  if (stage === 1) {
    const { base64Data, resolvedMimeType } = resolveAndValidateImage(
      payload.imageBase64,
      payload.mimeType,
      payload.imageUrl
    );
    const cacheKey = cache?.computeKey(1, {
      imageDigest: crypto.createHash('sha256').update(base64Data).digest('hex'),
      sectorName: payload.location?.sectorName ?? '',
    });

    if (cache && cacheKey && !payload.forceRefresh) {
      const cached = cache.get<VisionStageOutput>(cacheKey);
      if (cached) {
        return {
          stage: 1,
          modelUsed: SERVER_CONFIG.geminiModel,
          durationMs: Date.now() - started,
          fromCache: true,
          output: cached,
        };
      }
    }

    const output = await runVisionAgent(
      {
        base64Data,
        mimeType: resolvedMimeType,
        sectorName: payload.location?.sectorName,
      },
      client
    );
    if (cache && cacheKey) cache.set(cacheKey, output);

    return {
      stage: 1,
      modelUsed: SERVER_CONFIG.geminiModel,
      durationMs: Date.now() - started,
      fromCache: false,
      output,
    };
  }

  if (stage === 2) {
    if (!payload.visionOutput) {
      throw new GeminiServiceError('Stage 1 Vision output is required.', 400);
    }
    const cacheKey = cache?.computeKey(2, payload.visionOutput);
    if (cache && cacheKey && !payload.forceRefresh) {
      const cached = cache.get<DamageStageOutput>(cacheKey);
      if (cached) {
        return {
          stage: 2,
          modelUsed: SERVER_CONFIG.geminiModel,
          durationMs: Date.now() - started,
          fromCache: true,
          output: cached,
        };
      }
    }

    const output = await runDamageAssessmentAgent(payload.visionOutput, client);
    if (cache && cacheKey) cache.set(cacheKey, output);

    return {
      stage: 2,
      modelUsed: SERVER_CONFIG.geminiModel,
      durationMs: Date.now() - started,
      fromCache: false,
      output,
    };
  }

  if (stage === 3) {
    if (!payload.visionOutput || !payload.damageOutput || !payload.location) {
      throw new GeminiServiceError(
        'Stage 1 Vision, Stage 2 Damage, and location metadata are required.',
        400
      );
    }
    const cacheKey = cache?.computeKey(3, {
      visionSummary: payload.visionOutput.sceneSummary,
      damageOutput: payload.damageOutput,
      location: payload.location,
    });
    if (cache && cacheKey && !payload.forceRefresh) {
      const cached = cache.get<GeoStageOutput>(cacheKey);
      if (cached) {
        return {
          stage: 3,
          modelUsed: SERVER_CONFIG.geminiModel,
          durationMs: Date.now() - started,
          fromCache: true,
          output: cached,
        };
      }
    }

    const output = await runGeospatialAgent(
      {
        visionOutput: payload.visionOutput,
        damageOutput: payload.damageOutput,
        location: payload.location,
        sampleFacilities: facilities,
      },
      client
    );
    if (cache && cacheKey) cache.set(cacheKey, output);

    return {
      stage: 3,
      modelUsed: SERVER_CONFIG.geminiModel,
      durationMs: Date.now() - started,
      fromCache: false,
      output,
    };
  }

  if (stage === 4) {
    if (!payload.visionOutput || !payload.damageOutput || !payload.geoOutput) {
      throw new GeminiServiceError(
        'Stage 1-3 outputs are required for Risk Prioritisation.',
        400
      );
    }
    const cacheKey = cache?.computeKey(4, {
      visionSummary: payload.visionOutput.sceneSummary,
      damageOutput: payload.damageOutput,
      geoOutput: payload.geoOutput,
    });
    if (cache && cacheKey && !payload.forceRefresh) {
      const cached = cache.get<RiskStageOutput>(cacheKey);
      if (cached) {
        return {
          stage: 4,
          modelUsed: SERVER_CONFIG.geminiModel,
          durationMs: Date.now() - started,
          fromCache: true,
          output: cached,
        };
      }
    }

    const output = await runRiskPrioritisationAgent(
      {
        visionOutput: payload.visionOutput,
        damageOutput: payload.damageOutput,
        geoOutput: payload.geoOutput,
      },
      client
    );
    if (cache && cacheKey) cache.set(cacheKey, output);

    return {
      stage: 4,
      modelUsed: SERVER_CONFIG.geminiModel,
      durationMs: Date.now() - started,
      fromCache: false,
      output,
    };
  }

  if (stage === 5) {
    if (!payload.damageOutput || !payload.geoOutput || !payload.riskOutput) {
      throw new GeminiServiceError(
        'Stage 2-4 outputs are required for Emergency Response.',
        400
      );
    }
    const cacheKey = cache?.computeKey(5, {
      damageOutput: payload.damageOutput,
      geoOutput: payload.geoOutput,
      riskOutput: payload.riskOutput,
    });
    if (cache && cacheKey && !payload.forceRefresh) {
      const cached = cache.get<ResponseStageOutput>(cacheKey);
      if (cached) {
        return {
          stage: 5,
          modelUsed: SERVER_CONFIG.geminiModel,
          durationMs: Date.now() - started,
          fromCache: true,
          output: cached,
        };
      }
    }

    const output = await runEmergencyResponseAgent(
      {
        damageOutput: payload.damageOutput,
        geoOutput: payload.geoOutput,
        riskOutput: payload.riskOutput,
      },
      client
    );
    if (cache && cacheKey) cache.set(cacheKey, output);

    return {
      stage: 5,
      modelUsed: SERVER_CONFIG.geminiModel,
      durationMs: Date.now() - started,
      fromCache: false,
      output,
    };
  }

  throw new GeminiServiceError('Stage must be an integer between 1 and 5.', 400);
}

/**
 * Convenience helper running all 5 collaborating agents sequentially end-to-end.
 */
export async function runSequentialFiveAgentPipeline(
  input: {
    imageBase64?: string;
    mimeType?: string;
    imageUrl?: string;
    location: GeoCoordinates;
    forceRefresh?: boolean;
  },
  options?: {
    cache?: StageResultCache;
    client?: GeminiClientLike;
  }
): Promise<{
  stage1: StageExecutionResult<VisionStageOutput>;
  stage2: StageExecutionResult<DamageStageOutput>;
  stage3: StageExecutionResult<GeoStageOutput>;
  stage4: StageExecutionResult<RiskStageOutput>;
  stage5: StageExecutionResult<ResponseStageOutput>;
}> {
  const s1 = (await executeAgentStage(1, input, options)) as StageExecutionResult<VisionStageOutput>;
  const s2 = (await executeAgentStage(
    2,
    { visionOutput: s1.output, forceRefresh: input.forceRefresh },
    options
  )) as StageExecutionResult<DamageStageOutput>;
  const s3 = (await executeAgentStage(
    3,
    {
      visionOutput: s1.output,
      damageOutput: s2.output,
      location: input.location,
      forceRefresh: input.forceRefresh,
    },
    options
  )) as StageExecutionResult<GeoStageOutput>;
  const s4 = (await executeAgentStage(
    4,
    {
      visionOutput: s1.output,
      damageOutput: s2.output,
      geoOutput: s3.output,
      forceRefresh: input.forceRefresh,
    },
    options
  )) as StageExecutionResult<RiskStageOutput>;
  const s5 = (await executeAgentStage(
    5,
    {
      damageOutput: s2.output,
      geoOutput: s3.output,
      riskOutput: s4.output,
      forceRefresh: input.forceRefresh,
    },
    options
  )) as StageExecutionResult<ResponseStageOutput>;

  return { stage1: s1, stage2: s2, stage3: s3, stage4: s4, stage5: s5 };
}

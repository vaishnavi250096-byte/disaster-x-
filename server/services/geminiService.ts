import { GenerateContentParameters, GenerateContentResponse, GoogleGenAI } from '@google/genai';
import { isGeminiKeyConfigured, SERVER_CONFIG } from '../config/env.ts';

export class GeminiServiceError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
  }
}

export function createGeminiClient(): GoogleGenAI {
  if (!isGeminiKeyConfigured()) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to run live AI analysis.',
      400
    );
  }

  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface GeminiClientLike {
  models: {
    generateContent: (params: GenerateContentParameters) => Promise<GenerateContentResponse>;
  };
}

/**
 * Executes a Gemini generateContent request with timeout enforcement and
 * exponential backoff retries for transient failures while failing fast on
 * auth, validation, or quota errors.
 */
export async function generateWithTimeoutAndRetry(
  params: GenerateContentParameters,
  options?: {
    client?: GeminiClientLike;
    timeoutMs?: number;
    maxAttempts?: number;
  }
): Promise<GenerateContentResponse> {
  const client = options?.client ?? createGeminiClient();
  const timeoutMs = options?.timeoutMs ?? SERVER_CONFIG.geminiTimeoutMs;
  const maxAttempts = options?.maxAttempts ?? 2;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await Promise.race<GenerateContentResponse>([
        client.models.generateContent(params),
        new Promise<never>((_resolve, reject) => {
          setTimeout(() => {
            reject(
              new GeminiServiceError(
                'Gemini analysis request timed out. Please retry with a smaller image or try again shortly.',
                504
              )
            );
          }, timeoutMs);
        }),
      ]);
      return result;
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isNonRetryable =
        err instanceof GeminiServiceError ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('403') ||
        msg.includes('400') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED');

      if (isNonRetryable || attempt === maxAttempts) {
        throw err;
      }

      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }

  throw lastError;
}

/**
 * Maps internal or upstream Gemini errors into safe, user-facing HTTP responses
 * without leaking API keys, internal file paths, or raw stack traces.
 */
export function formatSafeGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof GeminiServiceError) {
    return { status: err.statusCode, message: err.message };
  }

  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 401,
      message:
        'Gemini API rejected the configured key. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Wait briefly and retry, or check your billing quota in Settings > Secrets.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: `Requested Gemini model (${SERVER_CONFIG.geminiModel}) is unavailable in this environment.`,
    };
  }
  if (err instanceof SyntaxError || raw.includes('JSON')) {
    return {
      status: 502,
      message: 'Gemini returned an unexpected response format. Please retry the analysis.',
    };
  }

  return {
    status: 502,
    message: 'Upstream Gemini analysis failed. Please verify connectivity and retry.',
  };
}

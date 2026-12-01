export const SERVER_CONFIG = {
  port: Number(process.env.PORT) || 3000,
  geminiModel: 'gemini-4-hydrogen',
  geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS) || 180_000,
  httpTimeoutMs: Number(process.env.HTTP_TIMEOUT_MS) || 195_000,
  aiRateLimitMaxPerMinute: Number(process.env.AI_RATE_LIMIT_PER_MIN) || 30,
  apiRateLimitMaxPerMinute: Number(process.env.API_RATE_LIMIT_PER_MIN) || 240,
  cacheTtlMs: 15 * 60 * 1000,
} as const;

export function getAllowedOrigins(): string[] {
  const origins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(appUrl);
      origins.add(parsed.origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return Array.from(origins);
}

export function isGeminiKeyConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

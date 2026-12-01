export class ApiClientError extends Error {
  public readonly status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
  }
}

const inflightRequests = new Map<string, Promise<unknown>>();

/**
 * Executes a JSON fetch request with timeout protection and optional in-flight
 * deduplication so accidental double-clicks do not issue duplicate Gemini calls.
 */
export async function fetchJson<T>(
  url: string,
  options?: RequestInit & { timeoutMs?: number; dedupeKey?: string }
): Promise<T> {
  const dedupeKey = options?.dedupeKey;
  if (dedupeKey && inflightRequests.has(dedupeKey)) {
    return inflightRequests.get(dedupeKey) as Promise<T>;
  }

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 185_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const runner = (async () => {
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payload = isJson ? ((await response.json()) as Record<string, unknown>) : null;

      if (!response.ok) {
        const msg =
          (payload && typeof payload.error === 'string' && payload.error) ||
          `Request failed with status ${response.status}.`;
        throw new ApiClientError(msg, response.status);
      }

      return payload as T;
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new ApiClientError(
          'Request timed out waiting for analysis response. Please retry.',
          504
        );
      }
      throw new ApiClientError(
        err instanceof Error ? err.message : 'Network error communicating with backend.',
        503
      );
    } finally {
      clearTimeout(timer);
      if (dedupeKey) inflightRequests.delete(dedupeKey);
    }
  })();

  if (dedupeKey) {
    inflightRequests.set(dedupeKey, runner);
  }

  return runner;
}

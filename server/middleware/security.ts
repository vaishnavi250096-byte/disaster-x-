import { NextFunction, Request, Response } from 'express';
import { getAllowedOrigins, SERVER_CONFIG } from '../config/env.ts';

/**
 * Sets baseline HTTP hardening headers on every API and page response.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
}

/**
 * Restricts cross-origin requests to explicit configured origins (APP_URL and local dev).
 * Same-origin browser requests without an Origin header or matching Host are allowed.
 */
export function createCorsMiddleware(extraOrigins: string[] = []) {
  const allowed = new Set([...getAllowedOrigins(), ...extraOrigins]);

  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }

    const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    let isSameHost = false;
    if (typeof hostHeader === 'string') {
      try {
        const parsedOrigin = new URL(origin);
        isSameHost = parsedOrigin.host === hostHeader;
      } catch {
        isSameHost = false;
      }
    }

    if (allowed.has(origin) || isSameHost) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
      return;
    }

    res.status(403).json({
      ok: false,
      error: 'Cross-origin request blocked by CORS policy.',
    });
  };
}

/**
 * Sliding-window in-memory rate limiter keyed by client IP and route bucket.
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  bucketName: string;
}) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.bucketName}:${clientIp}`;

    const timestamps = (hits.get(key) ?? []).filter((ts) => now - ts < options.windowMs);
    if (timestamps.length >= options.maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: `Rate limit exceeded for ${options.bucketName}. Retry in ${retryAfterSec}s.`,
      });
      return;
    }

    timestamps.push(now);
    hits.set(key, timestamps);
    next();
  };
}

/**
 * Enforces an HTTP response timeout on API endpoints to prevent hung sockets.
 */
export function requestTimeoutMiddleware(timeoutMs = SERVER_CONFIG.httpTimeoutMs) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setTimeout(timeoutMs, () => {
      if (!res.headersSent) {
        res.status(504).json({
          ok: false,
          error: 'Server request timed out while processing disaster analysis.',
        });
      }
    });
    next();
  };
}

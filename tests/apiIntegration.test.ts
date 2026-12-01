import http from 'http';
import { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { GeminiClientLike } from '../server/services/geminiService.ts';
import { FLOOD_DEMO_INCIDENTS } from '../src/data/floodDemo.ts';

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]).toString('base64');

const MOCK_VISION_JSON = {
  sceneSummary: 'Urban floodwater around stalled commuter vehicles.',
  disasterType: 'flood',
  weatherVisibility: 'Clear',
  detections: [
    {
      objectClass: 'vehicle',
      label: 'Stranded Sedan',
      description: 'Submerged up to door handles.',
      boundingBox: [400, 300, 620, 540],
      damageEvidence: 'Engine bay flooded.',
      severity: 'high',
      uncertainty: 'Occupant visibility blocked by glare.',
      confidence: 0.9,
    },
  ],
};

describe('Backend API Integration Tests', () => {
  let server: http.Server;
  let baseUrl: string;
  const mockClient: GeminiClientLike = {
    models: {
      generateContent: vi.fn(async () => ({ text: JSON.stringify(MOCK_VISION_JSON) })) as never,
    },
  };

  beforeAll(async () => {
    const app = createApp({
      client: mockClient,
      aiRateLimitMaxPerMinute: 6,
      apiRateLimitMaxPerMinute: 100,
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it('GET /api/health returns capability status without exposing secrets and includes security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body).not.toHaveProperty('apiKey');
    expect(JSON.stringify(body)).not.toContain('AIza');
  });

  it('GET /api/state returns seeded flood demo incidents and labeled sample facilities', async () => {
    const res = await fetch(`${baseUrl}/api/state`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      incidents: typeof FLOOD_DEMO_INCIDENTS;
      sampleFacilities: Array<{ isSample: boolean }>;
    };
    expect(body.incidents.length).toBeGreaterThanOrEqual(2);
    expect(body.sampleFacilities.every((f) => f.isSample)).toBe(true);
  });

  it('PATCH /api/incidents/:id/approvals/:resourceId updates human approval state and validates bad input', async () => {
    const inc = FLOOD_DEMO_INCIDENTS[0];
    const recId = inc.stage5.structuredOutput!.recommendations[0].id;

    const okRes = await fetch(`${baseUrl}/api/incidents/${inc.id}/approvals/${recId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        approvalStatus: 'modified',
        approvedQuantity: 4,
        operatorNote: '<b>Staging at North Bridge</b>',
      }),
    });
    expect(okRes.status).toBe(200);
    const updated = (await okRes.json()) as {
      incident: typeof inc;
    };
    const updatedRec = updated.incident.stage5.structuredOutput!.recommendations[0];
    expect(updatedRec.approvalStatus).toBe('modified');
    expect(updatedRec.approvedQuantity).toBe(4);
    expect(updatedRec.operatorNote).toBe('Staging at North Bridge');

    const badStatus = await fetch(`${baseUrl}/api/incidents/${inc.id}/approvals/${recId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approvalStatus: 'auto-dispatch' }),
    });
    expect(badStatus.status).toBe(400);

    const notFound = await fetch(`${baseUrl}/api/incidents/nonexistent/approvals/${recId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approvalStatus: 'approved' }),
    });
    expect(notFound.status).toBe(404);
  });

  it('GET /api/export/:id/csv and /geojson return valid downloadable payloads and 404 for unknown IDs', async () => {
    const id = FLOOD_DEMO_INCIDENTS[0].id;
    const csvRes = await fetch(`${baseUrl}/api/export/${id}/csv`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('incident_id,incident_title');

    const gjRes = await fetch(`${baseUrl}/api/export/${id}/geojson`);
    expect(gjRes.status).toBe(200);
    expect(gjRes.headers.get('content-type')).toContain('application/geo+json');
    const gj = (await gjRes.json()) as { type: string; features: unknown[] };
    expect(gj.type).toBe('FeatureCollection');
    expect(gj.features.length).toBeGreaterThan(1);

    const missing = await fetch(`${baseUrl}/api/export/missing-id/geojson`);
    expect(missing.status).toBe(404);
  });

  it('POST /api/agents/stage validates stage range and coordinate bounds', async () => {
    const badStage = await fetch(`${baseUrl}/api/agents/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 9, payload: {} }),
    });
    expect(badStage.status).toBe(400);

    const badCoord = await fetch(`${baseUrl}/api/agents/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: 1,
        payload: { location: { lat: 199, lng: 0, sectorName: 'Invalid' } },
      }),
    });
    expect(badCoord.status).toBe(400);
  });

  it('POST /api/analyze/vision validates uploads, serves cached duplicate calls, and enforces AI rate limit', async () => {
    // 1. Invalid image rejected with 400
    const badImg = await fetch(`${baseUrl}/api/analyze/vision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'invalid-base64', mimeType: 'image/jpeg' }),
    });
    expect(badImg.status).toBe(400);

    // 2. Valid PNG succeeds
    const validRes = await fetch(`${baseUrl}/api/analyze/vision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: `data:image/png;base64,${VALID_PNG_BASE64}`,
        mimeType: 'image/png',
        sectorName: 'Integration Test Sector',
      }),
    });
    expect(validRes.status).toBe(200);
    const validBody = (await validRes.json()) as { ok: boolean; fromCache: boolean; output: { detections: unknown[] } };
    expect(validBody.ok).toBe(true);
    expect(validBody.fromCache).toBe(false);
    expect(validBody.output.detections).toHaveLength(1);

    // 3. Duplicate call served from cache
    const cachedRes = await fetch(`${baseUrl}/api/analyze/vision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: `data:image/png;base64,${VALID_PNG_BASE64}`,
        mimeType: 'image/png',
        sectorName: 'Integration Test Sector',
      }),
    });
    expect(cachedRes.status).toBe(200);
    const cachedBody = (await cachedRes.json()) as { fromCache: boolean };
    expect(cachedBody.fromCache).toBe(true);

    // 4. Exhaust remaining AI bucket (limit = 6; 2 stage calls + 3 vision calls = 5 so far -> 6th allowed, 7th returns 429)
    await fetch(`${baseUrl}/api/analyze/vision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'bad', mimeType: 'image/png' }),
    });
    const limited = await fetch(`${baseUrl}/api/analyze/vision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'bad', mimeType: 'image/png' }),
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeDefined();
  });

  it('blocks disallowed cross-origin requests via CORS middleware', async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://untrusted-evil-site.example' },
    });
    expect(res.status).toBe(403);
  });
});

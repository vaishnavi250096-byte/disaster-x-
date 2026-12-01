import express, { Express, Request, Response } from 'express';
import { FLOOD_DEMO_INCIDENTS, SAMPLE_FACILITIES } from '../src/data/floodDemo.ts';
import {
  ApprovalStatus,
  GeoCoordinates,
  IncidentRecord,
} from '../src/types/disaster.ts';
import { buildIncidentCsv, buildIncidentGeoJson } from '../src/utils/exports.ts';
import { sanitizeText, validateCoordinates } from '../src/utils/validation.ts';
import { executeAgentStage, StageExecutionPayload, StageResultCache } from './agents/orchestrator.ts';
import { isGeminiKeyConfigured, SERVER_CONFIG } from './config/env.ts';
import {
  createCorsMiddleware,
  createRateLimiter,
  requestTimeoutMiddleware,
  securityHeadersMiddleware,
} from './middleware/security.ts';
import { formatSafeGeminiError, GeminiClientLike } from './services/geminiService.ts';

export interface CreateAppOptions {
  client?: GeminiClientLike;
  aiRateLimitMaxPerMinute?: number;
  apiRateLimitMaxPerMinute?: number;
  initialIncidents?: IncidentRecord[];
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const stageCache = new StageResultCache();
  const seed = options?.initialIncidents ?? FLOOD_DEMO_INCIDENTS;
  const incidentStore = new Map<string, IncidentRecord>(
    seed.map((item) => [item.id, structuredClone(item)])
  );

  function getOrderedIncidents(): IncidentRecord[] {
    return Array.from(incidentStore.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  app.use(securityHeadersMiddleware);
  app.use(createCorsMiddleware());
  app.use(express.json({ limit: '20mb' }));
  app.use('/api', requestTimeoutMiddleware(SERVER_CONFIG.httpTimeoutMs));

  const generalLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: options?.apiRateLimitMaxPerMinute ?? SERVER_CONFIG.apiRateLimitMaxPerMinute,
    bucketName: 'api',
  });
  const aiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: options?.aiRateLimitMaxPerMinute ?? SERVER_CONFIG.aiRateLimitMaxPerMinute,
    bucketName: 'ai-agents',
  });

  app.use('/api', generalLimiter);

  // Health & capability endpoint (never exposes secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiKeyConfigured(),
      mapsConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
      model: SERVER_CONFIG.geminiModel,
      timestamp: new Date().toISOString(),
    });
  });

  // Initial workspace state
  app.get('/api/state', (_req: Request, res: Response) => {
    res.json({
      incidents: getOrderedIncidents(),
      sampleFacilities: SAMPLE_FACILITIES,
    });
  });

  // Sync incidents from client localStorage into backend store
  app.post('/api/incidents/sync', (req: Request, res: Response) => {
    const body = req.body as { incidents?: unknown };
    if (!body || !Array.isArray(body.incidents)) {
      res.status(400).json({ ok: false, error: 'incidents array is required.' });
      return;
    }

    let accepted = 0;
    for (const raw of body.incidents.slice(0, 50)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as IncidentRecord;
      const safeId = sanitizeText(item.id, 80);
      const safeTitle = sanitizeText(item.title, 180);
      if (!safeId || !safeTitle || !item.location) continue;
      const coordCheck = validateCoordinates(item.location.lat, item.location.lng);
      if (!coordCheck.valid) continue;

      incidentStore.set(safeId, {
        ...item,
        id: safeId,
        title: safeTitle,
        location: {
          ...item.location,
          lat: coordCheck.lat!,
          lng: coordCheck.lng!,
          sectorName: sanitizeText(item.location.sectorName, 140) || 'Unnamed Sector',
        },
      });
      accepted += 1;
    }

    res.json({ ok: true, synced: accepted, count: incidentStore.size });
  });

  // Upsert a single validated incident
  app.post('/api/incidents', (req: Request, res: Response) => {
    const incident = req.body as IncidentRecord;
    const safeId = sanitizeText(incident?.id, 80);
    const safeTitle = sanitizeText(incident?.title, 180);
    if (!incident || !safeId || !safeTitle || !incident.location) {
      res.status(400).json({ ok: false, error: 'Valid incident payload is required.' });
      return;
    }

    const coordCheck = validateCoordinates(incident.location.lat, incident.location.lng);
    if (!coordCheck.valid) {
      res.status(400).json({ ok: false, error: coordCheck.error });
      return;
    }

    const cleanIncident: IncidentRecord = {
      ...incident,
      id: safeId,
      title: safeTitle,
      location: {
        ...incident.location,
        lat: coordCheck.lat!,
        lng: coordCheck.lng!,
        sectorName: sanitizeText(incident.location.sectorName, 140) || 'Unnamed Sector',
      },
    };
    incidentStore.set(safeId, cleanIncident);
    res.status(201).json({ ok: true, incident: cleanIncident });
  });

  // Human-in-the-loop approval mutation
  app.patch(
    '/api/incidents/:id/approvals/:resourceId',
    (req: Request, res: Response) => {
      const incidentId = sanitizeText(req.params.id, 80);
      const resourceId = sanitizeText(req.params.resourceId, 80);
      const incident = incidentStore.get(incidentId);

      if (!incident) {
        res.status(404).json({ ok: false, error: 'Incident not found.' });
        return;
      }

      const { approvalStatus, approvedQuantity, operatorNote, reviewedBy } = req.body as {
        approvalStatus?: ApprovalStatus;
        approvedQuantity?: unknown;
        operatorNote?: unknown;
        reviewedBy?: unknown;
      };

      if (
        approvalStatus !== 'approved' &&
        approvalStatus !== 'modified' &&
        approvalStatus !== 'rejected' &&
        approvalStatus !== 'pending'
      ) {
        res.status(400).json({ ok: false, error: 'Invalid approvalStatus.' });
        return;
      }

      const recs = incident.stage5.structuredOutput?.recommendations;
      if (!recs) {
        res.status(400).json({
          ok: false,
          error: 'Incident has no emergency response recommendations.',
        });
        return;
      }

      const target = recs.find((r) => r.id === resourceId);
      if (!target) {
        res.status(404).json({ ok: false, error: 'Resource recommendation not found.' });
        return;
      }

      target.approvalStatus = approvalStatus;
      if (approvedQuantity !== undefined) {
        const parsedQty = Number(approvedQuantity);
        if (!Number.isFinite(parsedQty) || parsedQty < 0 || parsedQty > 500) {
          res.status(400).json({ ok: false, error: 'approvedQuantity must be between 0 and 500.' });
          return;
        }
        target.approvedQuantity = Math.round(parsedQty);
      }

      if (operatorNote !== undefined) {
        target.operatorNote = sanitizeText(operatorNote, 400);
      }

      target.reviewedBy = sanitizeText(reviewedBy, 80) || 'EOC Duty Commander';
      target.reviewedAt = new Date().toISOString();

      incidentStore.set(incident.id, incident);
      res.json({ ok: true, incident });
    }
  );

  // Stage 1 standalone Vision endpoint
  app.post('/api/analyze/vision', aiLimiter, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        imageBase64?: string;
        mimeType?: string;
        imageUrl?: string;
        sectorName?: string;
        forceRefresh?: boolean;
      };

      const result = await executeAgentStage(
        1,
        {
          imageBase64: body.imageBase64,
          mimeType: body.mimeType,
          imageUrl: body.imageUrl,
          location: {
            lat: 0,
            lng: 0,
            sectorName: sanitizeText(body.sectorName, 140),
          },
          forceRefresh: Boolean(body.forceRefresh),
        },
        { cache: stageCache, client: options?.client }
      );

      res.json({
        ok: true,
        modelUsed: result.modelUsed,
        durationMs: result.durationMs,
        fromCache: result.fromCache,
        output: result.output,
      });
    } catch (err) {
      const { status, message } = formatSafeGeminiError(err);
      res.status(status).json({ ok: false, error: message });
    }
  });

  // Sequential 5-Agent runner endpoint
  app.post('/api/agents/stage', aiLimiter, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        stage?: unknown;
        payload?: StageExecutionPayload;
      };

      const stage = Number(body.stage);
      if (!Number.isInteger(stage) || stage < 1 || stage > 5) {
        res.status(400).json({ ok: false, error: 'stage must be an integer between 1 and 5.' });
        return;
      }

      const payload = body.payload ?? {};
      let sanitizedLocation: GeoCoordinates | undefined = payload.location;
      if (payload.location) {
        const coordCheck = validateCoordinates(payload.location.lat, payload.location.lng);
        if (!coordCheck.valid) {
          res.status(400).json({ ok: false, error: coordCheck.error });
          return;
        }
        sanitizedLocation = {
          ...payload.location,
          lat: coordCheck.lat!,
          lng: coordCheck.lng!,
          sectorName: sanitizeText(payload.location.sectorName, 140) || 'Disaster Sector',
        };
      }

      const result = await executeAgentStage(
        stage as 1 | 2 | 3 | 4 | 5,
        {
          ...payload,
          location: sanitizedLocation,
        },
        { cache: stageCache, client: options?.client }
      );

      res.json({
        ok: true,
        stage: result.stage,
        modelUsed: result.modelUsed,
        durationMs: result.durationMs,
        fromCache: result.fromCache,
        output: result.output,
      });
    } catch (err) {
      const { status, message } = formatSafeGeminiError(err);
      res.status(status).json({ ok: false, error: message });
    }
  });

  // CSV & RFC 7946 GeoJSON export endpoints
  app.get('/api/export/:id/csv', (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 80);
    const list =
      id === 'all'
        ? getOrderedIncidents()
        : incidentStore.has(id)
          ? [incidentStore.get(id)!]
          : [];
    if (list.length === 0) {
      res.status(404).json({ ok: false, error: 'Incident not found for CSV export.' });
      return;
    }
    const csv = buildIncidentCsv(list);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="disasterx-${id}.csv"`);
    res.send(csv);
  });

  app.get('/api/export/:id/geojson', (req: Request, res: Response) => {
    const id = sanitizeText(req.params.id, 80);
    const list =
      id === 'all'
        ? getOrderedIncidents()
        : incidentStore.has(id)
          ? [incidentStore.get(id)!]
          : [];
    if (list.length === 0) {
      res.status(404).json({ ok: false, error: 'Incident not found for GeoJSON export.' });
      return;
    }
    const geojson = buildIncidentGeoJson(list);
    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="disasterx-${id}.geojson"`);
    res.send(JSON.stringify(geojson, null, 2));
  });

  return app;
}

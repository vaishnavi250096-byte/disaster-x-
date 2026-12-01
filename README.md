# DISASTER-X AI

**Agentic AI-Powered Disaster Assessment & Emergency Response Command Centre**  
Built for the **PROMPTWARS × TECHSPARK** competition.

---

## 1. Overview & Purpose

DISASTER-X AI is a full-stack disaster intelligence workspace combining multimodal vision analysis, structured engineering damage assessment, geospatial corridor evaluation, explainable multi-factor risk scoring, and human-in-the-loop emergency dispatch planning.

Unlike static dashboards or single-prompt wrappers, DISASTER-X AI coordinates **five sequential specialized AI agents** whose validated JSON outputs pass directly from stage to stage while enforcing deterministic risk scoring math, coordinate provenance tracking, and human command sign-off prior to any emergency unit dispatch.

---

## 2. Architecture & Folder Structure

```text
├── server.ts                         # Node/Express entrypoint + Vite dev/static middleware (Port 3000)
├── server/
│   ├── app.ts                        # Express app factory with validation, CORS, timeouts & rate limits
│   ├── config/
│   │   └── env.ts                    # Environment configuration & allowed origins (zero secrets leaked)
│   ├── middleware/
│   │   └── security.ts               # Security headers, origin-checked CORS, rate limiters, timeouts
│   ├── services/
│   │   └── geminiService.ts          # Server-side @google/genai client, timeout, retry & safe errors
│   └── agents/
│       ├── visionAgent.ts            # Stage 1: Object detection, 0-1000 bboxes, uncertainty
│       ├── damageAgent.ts            # Stage 2: Structural, road & civilian impact synthesis
│       ├── geospatialAgent.ts        # Stage 3: Flood radius, corridors & ground-truth evaluation
│       ├── riskAgent.ts              # Stage 4: Weighted priority scoring (Critical/High/Medium/Low)
│       ├── responseAgent.ts          # Stage 5: Resource dispatch recommendations (human-gated)
│       └── orchestrator.ts           # Sequential 5-agent runner + SHA-256 stage deduplication cache
├── src/
│   ├── App.tsx                       # Command shell, skip link, aria-live announcer, 8-page router
│   ├── context/
│   │   └── DisasterContext.tsx       # Workspace state, localStorage sync, pipeline orchestration
│   ├── services/
│   │   └── apiClient.ts              # AbortController timeout wrapper & in-flight deduplication
│   ├── types/
│   │   └── disaster.ts               # Shared strict TypeScript domain & agent payload interfaces
│   ├── utils/
│   │   ├── validation.ts             # Magic-byte JPEG/PNG validation, coordinate & text sanitization
│   │   ├── riskMath.ts               # Deterministic weighted scoring & Haversine ground-truth math
│   │   ├── imageCompression.ts       # Client-side canvas optimization for images > 1920px
│   │   └── exports.ts                # RFC 4180 CSV & RFC 7946 GeoJSON exporters
│   ├── data/
│   │   └── floodDemo.ts              # Flood demonstration scenario, presets & labeled sample facilities
│   ├── components/
│   │   ├── shared/                   # ErrorBanner, RiskIndicator (icon + text), ProvenanceLabel
│   │   ├── vision/                   # DetectionOverlayCanvas (keyboard-accessible SVG bounding boxes)
│   │   └── maps/                     # GeoMapPanel (Google Maps AdvancedMarkerElement + Tactical Vector Map)
│   └── pages/                        # 8 dedicated command views
└── tests/                            # Vitest unit & Express HTTP integration test suite
```

---

## 3. Five-Agent Sequential Pipeline

1. **Vision Agent (`Stage 1`)** — Analyzes uploaded or preset disaster imagery via `gemini-4-hydrogen` (`ThinkingLevel.LOW`), outputting normalized `[ymin, xmin, ymax, xmax]` bounding boxes across `building`, `vehicle`, `person`, `road`, and `flooded_region` along with damage evidence and model uncertainty notes.
2. **Damage Assessment Agent (`Stage 2`)** — Synthesizes Stage 1 detections into affected building/road/vehicle counts, people-at-risk estimates, flooded area percentage, and an `overallDamageIndex` (0–100).
3. **Geo-Spatial Agent (`Stage 3`)** — Evaluates flood perimeter radius, watershed zone, viable evacuation corridors, blocked arterials, sample hospital/shelter access, and benchmarks incident coordinates against reference ground truth using Haversine error calculation.
4. **Risk Prioritisation Agent (`Stage 4`)** — Uses `ThinkingLevel.HIGH` and server-side deterministic weight normalization (`calculateWeightedPriorityScore`) to produce auditable `0–100` priority scores and `Critical` / `High` / `Medium` / `Low` classifications.
5. **Emergency Response Agent (`Stage 5`)** — Recommends prioritized rescue, medical, engineering, and shelter deployments with `humanApprovalRequired: true`. Commanders must explicitly **Approve**, **Modify Quantity**, or **Reject** recommendations.

---

## 4. Problem Statement Alignment (7 Requirements)

| Requirement | Implementation in DISASTER-X AI |
|---|---|
| 1. Multimodal & multisource data | Combines aerial/street JPG/PNG uploads, coordinate/sector metadata, labeled sample hospitals/shelters, and simulated flood demo records. |
| 2. Object detection & damage assessment | Vision Agent outputs bounding boxes, classes, damage evidence & uncertainty; Damage Agent quantifies structural and life-safety impact. |
| 3. Georeferencing & location estimation | Coordinate provenance/confidence badges plus Haversine ground-truth benchmark evaluation (`errorMeters` & accuracy grade). |
| 4. Geographic analysis & accessibility | Interactive Google Maps Platform (`AdvancedMarkerElement`) with Tactical Vector Map fallback, corridor viability, and clearly marked sample facilities. |
| 5. Five collaborating AI agents | Sequential typed Stage 1 → 5 workflow with validated JSON handoffs, SHA-256 caching, and stage execution history logs. |
| 6. Explainable prioritisation & response | Weighted scoring breakdown (`weightPercent × rawScore`) paired with human-in-the-loop dispatch sign-off. |
| 7. Annotated visualisations & exports | Interactive SVG bounding-box filter/confidence overlays and RFC 4180 CSV + RFC 7946 GeoJSON exports. |

---

## 5. Setup & Running Locally

### Environment Variables
Copy `.env.example` to `.env` (never commit `.env` to Git):

```bash
GEMINI_API_KEY="your-gemini-api-key"          # Server-side only (never exposed to browser)
VITE_GOOGLE_MAPS_API_KEY="your-maps-js-key"   # Optional; Tactical Vector Map activates if omitted
APP_URL="http://localhost:3000"               # Allowed CORS origin
```

### Commands

```bash
npm install               # Install dependencies
npm run dev               # Start Express + Vite full-stack server on http://localhost:3000
npm test                  # Run Vitest unit & integration test suite
npm run test:coverage     # Run tests with V8 coverage report
npm run lint              # TypeScript type-checking (tsc --noEmit)
npm run build             # Build production frontend bundle into dist/
```

---

## 6. Security & Accessibility Highlights

- **Security**: `GEMINI_API_KEY` stays strictly in Node.js server environment variables. Uploads are validated by MIME type, 12 MB cap, and binary magic-byte signatures (`FF D8 FF` / `89 50 4E 47`). Express enforces security headers (`nosniff`, `Referrer-Policy`), origin-checked CORS, per-IP rate limiting, request timeouts, input sanitization, and secret-safe error mapping.
- **Accessibility**: Includes a skip-to-content link, `aria-live="polite"` pipeline announcements, `focus-visible` outlines, semantic landmarks, `<label htmlFor>` input bindings, `<caption className="sr-only">` / `scope="col"` tables, keyboard-focusable SVG bounding boxes and map markers, and risk indicators combining icons with explicit text labels rather than color alone.

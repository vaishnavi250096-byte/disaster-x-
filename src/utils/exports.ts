import { IncidentRecord } from '../types/disaster';

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildIncidentCsv(incidents: IncidentRecord[]): string {
  const headers = [
    'incident_id',
    'incident_title',
    'source_type',
    'disaster_type',
    'timestamp',
    'latitude',
    'longitude',
    'sector_name',
    'priority_score',
    'risk_category',
    'detection_id',
    'object_class',
    'object_label',
    'bbox_ymin',
    'bbox_xmin',
    'bbox_ymax',
    'bbox_xmax',
    'severity',
    'confidence',
    'damage_evidence',
    'uncertainty',
  ];

  const rows: string[] = [headers.join(',')];

  for (const inc of incidents) {
    const detections = inc.stage1.structuredOutput?.detections ?? [];
    const score = inc.stage4.structuredOutput?.overallPriorityScore ?? '';
    const riskCat = inc.stage4.structuredOutput?.overallCategory ?? '';

    if (detections.length === 0) {
      rows.push(
        [
          inc.id,
          inc.title,
          inc.sourceType,
          inc.disasterType,
          inc.timestamp,
          inc.location.lat,
          inc.location.lng,
          inc.location.sectorName,
          score,
          riskCat,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      continue;
    }

    for (const det of detections) {
      rows.push(
        [
          inc.id,
          inc.title,
          inc.sourceType,
          inc.disasterType,
          inc.timestamp,
          inc.location.lat,
          inc.location.lng,
          inc.location.sectorName,
          score,
          riskCat,
          det.id,
          det.objectClass,
          det.label,
          det.boundingBox[0],
          det.boundingBox[1],
          det.boundingBox[2],
          det.boundingBox[3],
          det.severity,
          det.confidence.toFixed(2),
          det.damageEvidence,
          det.uncertainty,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  return rows.join('\n');
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    id: string;
    geometry: {
      type: 'Point';
      coordinates: [number, number];
    };
    properties: Record<string, unknown>;
  }>;
}

export function buildIncidentGeoJson(incidents: IncidentRecord[]): GeoJsonFeatureCollection {
  const features: GeoJsonFeatureCollection['features'] = [];

  for (const inc of incidents) {
    const detections = inc.stage1.structuredOutput?.detections ?? [];
    const riskScore = inc.stage4.structuredOutput?.overallPriorityScore ?? null;
    const riskCategory = inc.stage4.structuredOutput?.overallCategory ?? null;

    // Primary incident location feature
    features.push({
      type: 'Feature',
      id: inc.id,
      geometry: {
        type: 'Point',
        coordinates: [inc.location.lng, inc.location.lat],
      },
      properties: {
        featureRole: 'incident_epicenter',
        incidentId: inc.id,
        title: inc.title,
        sourceType: inc.sourceType,
        disasterType: inc.disasterType,
        sectorName: inc.location.sectorName,
        timestamp: inc.timestamp,
        priorityScore: riskScore,
        riskCategory,
        detectionCount: detections.length,
        boundingBoxes: detections.map((d) => ({
          id: d.id,
          objectClass: d.objectClass,
          boundingBox: d.boundingBox,
          confidence: d.confidence,
        })),
      },
    });

    // Individual detected object features with slight spatial offset around incident epicenter
    detections.forEach((det, idx) => {
      const centerY = (det.boundingBox[0] + det.boundingBox[2]) / 2 / 1000 - 0.5;
      const centerX = (det.boundingBox[1] + det.boundingBox[3]) / 2 / 1000 - 0.5;
      const offsetLng = Number((inc.location.lng + centerX * 0.0045).toFixed(6));
      const offsetLat = Number((inc.location.lat - centerY * 0.0035).toFixed(6));

      features.push({
        type: 'Feature',
        id: `${inc.id}-${det.id}-${idx}`,
        geometry: {
          type: 'Point',
          coordinates: [offsetLng, offsetLat],
        },
        properties: {
          featureRole: 'detected_object',
          incidentId: inc.id,
          sourceType: inc.sourceType,
          objectClass: det.objectClass,
          label: det.label,
          description: det.description,
          boundingBox: det.boundingBox,
          severity: det.severity,
          damageEvidence: det.damageEvidence,
          uncertainty: det.uncertainty,
          confidence: det.confidence,
          location: {
            lat: offsetLat,
            lng: offsetLng,
            sectorName: inc.location.sectorName,
          },
          timestamp: inc.timestamp,
        },
      });
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

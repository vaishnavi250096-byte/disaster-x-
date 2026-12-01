import { describe, expect, it } from 'vitest';
import { FLOOD_DEMO_INCIDENTS } from '../src/data/floodDemo.ts';
import { buildIncidentCsv, buildIncidentGeoJson } from '../src/utils/exports.ts';

describe('CSV Export Serialization (buildIncidentCsv)', () => {
  it('produces valid RFC 4180 CSV with required header columns and detection rows', () => {
    const incident = FLOOD_DEMO_INCIDENTS[0];
    const csv = buildIncidentCsv([incident]);
    const lines = csv.split('\n');

    expect(lines[0]).toBe(
      'incident_id,incident_title,source_type,disaster_type,timestamp,latitude,longitude,sector_name,priority_score,risk_category,detection_id,object_class,object_label,bbox_ymin,bbox_xmin,bbox_ymax,bbox_xmax,severity,confidence,damage_evidence,uncertainty'
    );

    const expectedDetections = incident.stage1.structuredOutput?.detections.length ?? 0;
    expect(lines.length).toBe(1 + expectedDetections);
    expect(lines[1]).toContain(incident.id);
    expect(lines[1]).toContain(String(incident.location.lat));
    expect(lines[1]).toContain(String(incident.location.lng));
  });

  it('escapes commas and double quotes properly inside CSV cells', () => {
    const clone = structuredClone(FLOOD_DEMO_INCIDENTS[0]);
    clone.title = 'Bayou "North", Sector 4';
    const csv = buildIncidentCsv([clone]);
    expect(csv).toContain('"Bayou ""North"", Sector 4"');
  });

  it('emits an incident summary row even when detections are empty', () => {
    const clone = structuredClone(FLOOD_DEMO_INCIDENTS[0]);
    if (clone.stage1.structuredOutput) {
      clone.stage1.structuredOutput.detections = [];
    }
    const csv = buildIncidentCsv([clone]);
    const lines = csv.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[1]).toContain(clone.id);
  });
});

describe('GeoJSON Export Serialization (buildIncidentGeoJson)', () => {
  it('produces a valid RFC 7946 FeatureCollection with [lng, lat] coordinates and bounding boxes', () => {
    const incident = FLOOD_DEMO_INCIDENTS[0];
    const geojson = buildIncidentGeoJson([incident]);

    expect(geojson.type).toBe('FeatureCollection');
    const detCount = incident.stage1.structuredOutput?.detections.length ?? 0;
    expect(geojson.features.length).toBe(1 + detCount);

    const epicenter = geojson.features[0];
    expect(epicenter.type).toBe('Feature');
    expect(epicenter.geometry.type).toBe('Point');
    expect(epicenter.geometry.coordinates).toEqual([
      incident.location.lng,
      incident.location.lat,
    ]);
    expect(epicenter.properties.sourceType).toBe('demo');
    expect(epicenter.properties.timestamp).toBe(incident.timestamp);
    expect(Array.isArray(epicenter.properties.boundingBoxes)).toBe(true);

    const objectFeature = geojson.features[1];
    expect(objectFeature.properties.featureRole).toBe('detected_object');
    expect(objectFeature.properties.objectClass).toBeDefined();
    expect(objectFeature.properties.confidence).toBeGreaterThan(0);
    expect(Array.isArray(objectFeature.properties.boundingBox)).toBe(true);
  });
});

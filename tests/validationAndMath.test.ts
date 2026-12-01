import { describe, expect, it } from 'vitest';
import {
  calculateWeightedPriorityScore,
  classifyRiskCategory,
  evaluateGeoreferencing,
  haversineDistanceMeters,
} from '../src/utils/riskMath.ts';
import {
  MAX_IMAGE_BYTES,
  sanitizeText,
  validateBase64Image,
  validateCoordinates,
} from '../src/utils/validation.ts';

const VALID_JPEG_BASE64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9, 0x00, 0x00,
]).toString('base64');

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]).toString('base64');

describe('Image Upload Validation (validateBase64Image)', () => {
  it('accepts a valid JPEG data URL with JPEG magic bytes', () => {
    const res = validateBase64Image(`data:image/jpeg;base64,${VALID_JPEG_BASE64}`, 'image/jpeg');
    expect(res.valid).toBe(true);
    expect(res.mimeType).toBe('image/jpeg');
    expect(res.cleanBase64).toBe(VALID_JPEG_BASE64);
    expect(res.byteLength).toBeGreaterThanOrEqual(16);
  });

  it('accepts a valid PNG raw base64 payload with PNG magic bytes', () => {
    const res = validateBase64Image(VALID_PNG_BASE64, 'image/png');
    expect(res.valid).toBe(true);
    expect(res.mimeType).toBe('image/png');
  });

  it('rejects unsupported MIME types like image/gif or image/svg+xml', () => {
    const res = validateBase64Image(`data:image/svg+xml;base64,${VALID_PNG_BASE64}`, 'image/svg+xml');
    expect(res.valid).toBe(false);
    expect(res.error).toContain('JPG and PNG');
  });

  it('rejects spoofed MIME headers when magic bytes are not JPEG or PNG', () => {
    const fakeText = Buffer.from('<script>alert("xss")</script>12345678').toString('base64');
    const res = validateBase64Image(`data:image/jpeg;base64,${fakeText}`, 'image/jpeg');
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Invalid image signature');
  });

  it('rejects empty, malformed base64, and oversized payloads', () => {
    expect(validateBase64Image('').valid).toBe(false);
    expect(validateBase64Image('not!valid@base64').valid).toBe(false);

    const oversizedChars = Math.ceil(((MAX_IMAGE_BYTES + 1024) * 4) / 3);
    const hugeBase64 = 'A'.repeat(oversizedChars);
    const oversizedRes = validateBase64Image(hugeBase64, 'image/jpeg');
    expect(oversizedRes.valid).toBe(false);
    expect(oversizedRes.error).toContain('12 MB');
  });
});

describe('Input Sanitization & Coordinate Validation', () => {
  it('strips HTML tags and control characters while enforcing length caps', () => {
    const dirty = '<b>Flood</b> Sector\u0000\n<script>evil()</script> North';
    const clean = sanitizeText(dirty, 60);
    expect(clean).not.toContain('<');
    expect(clean).not.toContain('>');
    expect(clean).toBe('Flood Sector  evil() North');
    expect(sanitizeText(12345)).toBe('');
  });

  it('validates WGS84 latitude and longitude bounds', () => {
    expect(validateCoordinates(29.7499, -95.3584)).toEqual({
      valid: true,
      lat: 29.7499,
      lng: -95.3584,
    });
    expect(validateCoordinates(95, -95.3584).valid).toBe(false);
    expect(validateCoordinates(29.7, 185).valid).toBe(false);
    expect(validateCoordinates('NaN', 0).valid).toBe(false);
  });
});

describe('Explainable Risk Scoring & Georeferencing Math', () => {
  it('classifies score thresholds accurately into Critical, High, Medium, and Low', () => {
    expect(classifyRiskCategory(95)).toBe('Critical');
    expect(classifyRiskCategory(80)).toBe('Critical');
    expect(classifyRiskCategory(79)).toBe('High');
    expect(classifyRiskCategory(60)).toBe('High');
    expect(classifyRiskCategory(59)).toBe('Medium');
    expect(classifyRiskCategory(35)).toBe('Medium');
    expect(classifyRiskCategory(34)).toBe('Low');
    expect(classifyRiskCategory(-10)).toBe('Low');
  });

  it('normalizes factor weights to 100% and computes exact weighted contributions', () => {
    const result = calculateWeightedPriorityScore([
      {
        factorName: 'Life Safety',
        weightPercent: 40,
        rawScore: 95,
        weightedContribution: 999, // intentionally wrong input to verify deterministic override
        rationale: 'Stranded civilians detected',
      },
      {
        factorName: 'Corridor Access',
        weightPercent: 30,
        rawScore: 80,
        weightedContribution: 0,
        rationale: 'Main bridge submerged',
      },
      {
        factorName: 'Structural Damage',
        weightPercent: 30,
        rawScore: 70,
        weightedContribution: 0,
        rationale: 'Waterline above first floor',
      },
    ]);

    const weightSum = result.factors.reduce((sum, f) => sum + f.weightPercent, 0);
    expect(weightSum).toBe(100);
    // 38 + 24 + 21 = 83
    expect(result.totalScore).toBe(83);
    expect(result.category).toBe('Critical');
    expect(result.factors[0].weightedContribution).toBe(38);
  });

  it('handles empty factor lists gracefully', () => {
    expect(calculateWeightedPriorityScore([])).toEqual({
      factors: [],
      totalScore: 0,
      category: 'Low',
    });
  });

  it('computes Haversine distances and georeferencing accuracy grades', () => {
    expect(haversineDistanceMeters(29.7499, -95.3584, 29.7499, -95.3584)).toBe(0);

    const exactEval = evaluateGeoreferencing({
      estimatedLat: 29.7499,
      estimatedLng: -95.3584,
      groundTruthLat: 29.75,
      groundTruthLng: -95.3585,
      referenceLabel: 'Bayou District Benchmark',
    });
    expect(exactEval.errorMeters).toBeLessThanOrEqual(50);
    expect(exactEval.accuracyGrade).toBe('Exact (< 50m)');

    const sectorEval = evaluateGeoreferencing({
      estimatedLat: 29.755,
      estimatedLng: -95.3584,
      groundTruthLat: 29.7499,
      groundTruthLng: -95.3584,
      referenceLabel: 'Bayou District Benchmark',
    });
    expect(sectorEval.errorMeters).toBeGreaterThan(250);
    expect(sectorEval.accuracyGrade).toBe('Sector-Level (< 1500m)');
  });
});

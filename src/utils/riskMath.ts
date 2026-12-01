import { GroundTruthEvaluation, RiskCategory, RiskFactor } from '../types/disaster';

/**
 * Maps a numeric 0..100 priority score to its categorical severity tier.
 */
export function classifyRiskCategory(score: number): RiskCategory {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  if (clamped >= 80) return 'Critical';
  if (clamped >= 60) return 'High';
  if (clamped >= 35) return 'Medium';
  return 'Low';
}

/**
 * Reconciles explainable factor weights to 100% and computes exact weighted
 * contributions so risk scores are mathematically transparent and auditable.
 */
export function calculateWeightedPriorityScore(rawFactors: RiskFactor[]): {
  factors: RiskFactor[];
  totalScore: number;
  category: RiskCategory;
} {
  if (!Array.isArray(rawFactors) || rawFactors.length === 0) {
    return { factors: [], totalScore: 0, category: 'Low' };
  }

  const totalWeight = rawFactors.reduce(
    (sum, f) => sum + Math.max(0, Number(f.weightPercent) || 0),
    0
  );

  const normalized = rawFactors.map((factor, idx) => {
    const rawWeight = Math.max(0, Number(factor.weightPercent) || 0);
    const weightPercent =
      totalWeight > 0
        ? Math.round((rawWeight / totalWeight) * 100)
        : Math.round(100 / rawFactors.length);
    const rawScore = Math.max(0, Math.min(100, Math.round(Number(factor.rawScore) || 0)));
    return {
      factorName: factor.factorName || `Factor ${idx + 1}`,
      weightPercent,
      rawScore,
      weightedContribution: Math.round((rawScore * weightPercent) / 100),
      rationale: factor.rationale || 'Evaluated from upstream disaster indicators.',
    };
  });

  // Adjust rounding drift on the final factor so weights sum strictly to 100
  const weightSum = normalized.reduce((sum, f) => sum + f.weightPercent, 0);
  if (normalized.length > 0 && weightSum !== 100) {
    const last = normalized[normalized.length - 1];
    last.weightPercent = Math.max(0, last.weightPercent + (100 - weightSum));
    last.weightedContribution = Math.round((last.rawScore * last.weightPercent) / 100);
  }

  const totalScore = Math.max(
    0,
    Math.min(
      100,
      normalized.reduce((sum, f) => sum + f.weightedContribution, 0)
    )
  );

  return {
    factors: normalized,
    totalScore,
    category: classifyRiskCategory(totalScore),
  };
}

/**
 * Computes great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const earthRadiusMeters = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusMeters * c);
}

/**
 * Evaluates estimated incident coordinates against known sector ground truth.
 */
export function evaluateGeoreferencing(params: {
  estimatedLat: number;
  estimatedLng: number;
  groundTruthLat: number;
  groundTruthLng: number;
  referenceLabel: string;
}): GroundTruthEvaluation {
  const errorMeters = haversineDistanceMeters(
    params.estimatedLat,
    params.estimatedLng,
    params.groundTruthLat,
    params.groundTruthLng
  );

  let accuracyGrade: GroundTruthEvaluation['accuracyGrade'] = 'Out-of-Sector';
  if (errorMeters <= 50) accuracyGrade = 'Exact (< 50m)';
  else if (errorMeters <= 250) accuracyGrade = 'Block-Level (< 250m)';
  else if (errorMeters <= 1500) accuracyGrade = 'Sector-Level (< 1500m)';

  const evaluationNote =
    errorMeters === 0
      ? 'Estimated coordinates align directly with sector ground-truth benchmark.'
      : `Georeferenced position sits ${errorMeters}m from ${params.referenceLabel} benchmark (${accuracyGrade}).`;

  return {
    referenceLabel: params.referenceLabel,
    groundTruthLat: params.groundTruthLat,
    groundTruthLng: params.groundTruthLng,
    estimatedLat: params.estimatedLat,
    estimatedLng: params.estimatedLng,
    errorMeters,
    accuracyGrade,
    evaluationNote,
  };
}

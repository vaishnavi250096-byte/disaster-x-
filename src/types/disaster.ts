export type PageId =
  | 'overview'
  | 'analysis'
  | 'agents'
  | 'geo'
  | 'damage'
  | 'risk'
  | 'resources'
  | 'reports';

export type ObjectClass =
  | 'building'
  | 'vehicle'
  | 'person'
  | 'road'
  | 'flooded_region';

export type RiskCategory = 'Critical' | 'High' | 'Medium' | 'Low';

export type SourceType = 'demo' | 'gemini-live';

export type AgentStatus = 'idle' | 'running' | 'completed' | 'error';

export type ApprovalStatus = 'pending' | 'approved' | 'modified' | 'rejected';

export type LocationConfidenceLevel = 'High' | 'Medium' | 'Low';

export interface GeoCoordinates {
  lat: number;
  lng: number;
  sectorName: string;
  elevationMeters?: number;
  locationSource?: 'Demo Ground Truth' | 'Operator GPS' | 'Sector Centroid Estimate';
  locationConfidence?: LocationConfidenceLevel;
  locationConfidenceScore?: number;
}

export interface GroundTruthEvaluation {
  referenceLabel: string;
  groundTruthLat: number;
  groundTruthLng: number;
  estimatedLat: number;
  estimatedLng: number;
  errorMeters: number;
  accuracyGrade: 'Exact (< 50m)' | 'Block-Level (< 250m)' | 'Sector-Level (< 1500m)' | 'Out-of-Sector';
  evaluationNote: string;
}

export interface DetectionObject {
  id: string;
  objectClass: ObjectClass;
  label: string;
  description: string;
  /** Normalized [ymin, xmin, ymax, xmax] in 0..1000 */
  boundingBox: [number, number, number, number];
  damageEvidence: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  uncertainty: string;
  confidence: number;
}

export interface VisionStageOutput {
  sceneSummary: string;
  disasterType: 'flood' | 'structural' | 'storm' | 'mixed';
  weatherVisibility: string;
  detections: DetectionObject[];
  countsByClass: Record<ObjectClass, number>;
}

export interface DamageAssetItem {
  assetId: string;
  category: ObjectClass;
  assetName: string;
  damageLevel: RiskCategory;
  estimatedImpact: string;
  structuralNotes: string;
  confidence: number;
}

export interface DamageStageOutput {
  overallDamageIndex: number;
  affectedBuildingsCount: number;
  affectedRoadsCount: number;
  strandedVehiclesCount: number;
  peopleAtRiskCount: number;
  floodedAreaPercent: number;
  criticalStructuralFindings: string[];
  assetBreakdown: DamageAssetItem[];
}

export interface GeospatialProximityItem {
  facilityId: string;
  facilityName: string;
  facilityType: 'hospital' | 'shelter' | 'command_post';
  distanceKm: number;
  accessStatus: 'clear' | 'restricted' | 'blocked';
  routeNote: string;
}

export interface GeoStageOutput {
  coordinates: GeoCoordinates;
  impactRadiusMeters: number;
  watershedZone: string;
  evacuationCorridors: string[];
  blockedArterials: string[];
  nearbyFacilities: GeospatialProximityItem[];
  spatialSummary: string;
  groundTruthEvaluation?: GroundTruthEvaluation;
}

export interface RiskFactor {
  factorName: string;
  weightPercent: number;
  rawScore: number;
  weightedContribution: number;
  rationale: string;
}

export interface ZoneRiskAssessment {
  zoneId: string;
  zoneName: string;
  priorityScore: number;
  category: RiskCategory;
  recommendedActionWindow: string;
  factors: RiskFactor[];
}

export interface RiskStageOutput {
  overallPriorityScore: number;
  overallCategory: RiskCategory;
  triageSummary: string;
  explainableFactors: RiskFactor[];
  zoneBreakdown: ZoneRiskAssessment[];
}

export interface ResourceRecommendation {
  id: string;
  unitType: string;
  category: 'rescue' | 'medical' | 'engineering' | 'shelter' | 'logistics';
  quantity: number;
  approvedQuantity?: number;
  targetZone: string;
  priority: RiskCategory;
  etaMinutes: number;
  justification: string;
  approvalStatus: ApprovalStatus;
  operatorNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface ResponseStageOutput {
  operationalBrief: string;
  humanApprovalRequired: boolean;
  safetyCaveat: string;
  recommendations: ResourceRecommendation[];
}

export interface AgentStageResult<T = unknown> {
  stageNumber: 1 | 2 | 3 | 4 | 5;
  agentKey: 'vision' | 'damage' | 'geospatial' | 'risk' | 'response';
  agentName: string;
  responsibility: string;
  modelUsed: string;
  status: AgentStatus;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  fromCache?: boolean;
  summary: string;
  errorMessage?: string;
  structuredOutput: T | null;
}

export interface AgentExecutionEntry {
  id: string;
  incidentId: string;
  stageNumber: 1 | 2 | 3 | 4 | 5;
  agentName: string;
  modelUsed: string;
  status: AgentStatus;
  durationMs: number;
  fromCache: boolean;
  timestamp: string;
  note: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  disasterType: 'flood' | 'structural' | 'storm' | 'mixed';
  sourceType: SourceType;
  timestamp: string;
  location: GeoCoordinates;
  imageUrl: string;
  imageMimeType: string;
  stage1: AgentStageResult<VisionStageOutput>;
  stage2: AgentStageResult<DamageStageOutput>;
  stage3: AgentStageResult<GeoStageOutput>;
  stage4: AgentStageResult<RiskStageOutput>;
  stage5: AgentStageResult<ResponseStageOutput>;
  executionHistory?: AgentExecutionEntry[];
}

export interface SampleFacility {
  id: string;
  name: string;
  type: 'hospital' | 'shelter';
  lat: number;
  lng: number;
  capacityLabel: string;
  status: 'Operational' | 'Standby' | 'Near Capacity';
  isSample: true;
  sectorNote: string;
}

export interface PresetScenario {
  id: string;
  title: string;
  subtitle: string;
  disasterType: 'flood' | 'structural' | 'storm';
  imageUrl: string;
  location: GeoCoordinates;
}

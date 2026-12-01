import { AlertOctagon, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';
import {
  ApprovalStatus,
  LocationConfidenceLevel,
  ObjectClass,
  RiskCategory,
  SourceType,
} from '../../types/disaster';

export function RiskIndicator({ category }: { category: RiskCategory }) {
  const meta: Record<
    RiskCategory,
    { color: string; Icon: typeof AlertOctagon }
  > = {
    Critical: { color: 'text-red-400', Icon: AlertOctagon },
    High: { color: 'text-orange-400', Icon: AlertTriangle },
    Medium: { color: 'text-amber-300', Icon: Info },
    Low: { color: 'text-emerald-400', Icon: CheckCircle2 },
  };
  const { color, Icon } = meta[category];

  return (
    <span className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{category} Risk</span>
    </span>
  );
}

export function ProvenanceLabel({ sourceType }: { sourceType: SourceType }) {
  if (sourceType === 'gemini-live') {
    return (
      <span className="text-xs font-medium text-cyan-300 whitespace-nowrap">
        Live Gemini Analysis
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-orange-300 whitespace-nowrap">
      Demo Scenario (Simulated)
    </span>
  );
}

export function LocationConfidenceLabel({
  level,
  score,
}: {
  level?: LocationConfidenceLevel;
  score?: number;
}) {
  const resolved = level ?? 'Medium';
  const color =
    resolved === 'High'
      ? 'text-emerald-400'
      : resolved === 'Medium'
        ? 'text-amber-300'
        : 'text-orange-400';

  return (
    <span className={`text-xs font-medium whitespace-nowrap ${color}`}>
      Location Confidence: {resolved}
      {typeof score === 'number' ? ` (${Math.round(score * 100)}%)` : ''}
    </span>
  );
}

export function ApprovalLabel({ status }: { status: ApprovalStatus }) {
  const styles: Record<ApprovalStatus, { text: string; label: string }> = {
    pending: { text: 'text-orange-300', label: 'Awaiting Human Approval' },
    approved: { text: 'text-emerald-400', label: 'Approved for Dispatch' },
    modified: { text: 'text-cyan-300', label: 'Approved with Modifications' },
    rejected: { text: 'text-red-400', label: 'Rejected by Operator' },
  };
  const item = styles[status];
  return <span className={`text-xs font-medium whitespace-nowrap ${item.text}`}>{item.label}</span>;
}

export const OBJECT_CLASS_META: Record<
  ObjectClass,
  { label: string; stroke: string; text: string; bgTint: string }
> = {
  building: {
    label: 'Building',
    stroke: '#06B6D4',
    text: 'text-cyan-300',
    bgTint: 'rgba(6, 182, 212, 0.14)',
  },
  vehicle: {
    label: 'Vehicle',
    stroke: '#F59E0B',
    text: 'text-amber-300',
    bgTint: 'rgba(245, 158, 11, 0.14)',
  },
  person: {
    label: 'Person',
    stroke: '#F97316',
    text: 'text-orange-400',
    bgTint: 'rgba(249, 115, 22, 0.18)',
  },
  road: {
    label: 'Road',
    stroke: '#A78BFA',
    text: 'text-violet-300',
    bgTint: 'rgba(167, 139, 250, 0.12)',
  },
  flooded_region: {
    label: 'Flooded Region',
    stroke: '#38BDF8',
    text: 'text-sky-300',
    bgTint: 'rgba(56, 189, 248, 0.12)',
  },
};

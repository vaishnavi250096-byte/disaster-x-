import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { DetectionObject, ObjectClass } from '../../types/disaster';
import { OBJECT_CLASS_META } from '../shared/SeverityText';

interface DetectionOverlayCanvasProps {
  imageUrl: string;
  imageAlt: string;
  detections: DetectionObject[];
  visibleClasses: Record<ObjectClass, boolean>;
  minConfidence: number;
  selectedId: string | null;
  onSelectDetection: (det: DetectionObject) => void;
  showBoxes?: boolean;
}

export function DetectionOverlayCanvas({
  imageUrl,
  imageAlt,
  detections,
  visibleClasses,
  minConfidence,
  selectedId,
  onSelectDetection,
  showBoxes = true,
}: DetectionOverlayCanvasProps) {
  const [imgError, setImgError] = useState(false);

  const filtered = detections.filter(
    (d) => visibleClasses[d.objectClass] && d.confidence >= minConfidence
  );

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-slate-800 bg-[#0B1221]">
      {imgError ? (
        <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0B1221] to-[#111827] text-slate-400">
          <ImageOff className="h-8 w-8 text-slate-500" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-300">Imagery preview unavailable</p>
          <p className="text-xs text-slate-400">Upload a JPG or PNG file to inspect detections</p>
        </div>
      ) : (
        <div className="relative w-full">
          <img
            src={imageUrl}
            alt={imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="block w-full h-auto max-h-[540px] object-contain bg-[#060B14]"
          />

          {showBoxes && filtered.length > 0 && (
            <svg
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full pointer-events-none"
              role="group"
              aria-label={`Disaster object bounding box overlays (${filtered.length} visible detections)`}
            >
              {filtered.map((det) => {
                const [ymin, xmin, ymax, xmax] = det.boundingBox;
                const width = Math.max(8, xmax - xmin);
                const height = Math.max(8, ymax - ymin);
                const meta = OBJECT_CLASS_META[det.objectClass];
                const isSelected = det.id === selectedId;

                return (
                  <g
                    key={det.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`${meta.label}: ${det.label}, confidence ${(det.confidence * 100).toFixed(0)}%`}
                    aria-pressed={isSelected}
                    className="pointer-events-auto cursor-pointer focus:outline-none"
                    onClick={() => onSelectDetection(det)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectDetection(det);
                      }
                    }}
                  >
                    <rect
                      x={xmin}
                      y={ymin}
                      width={width}
                      height={height}
                      fill={isSelected ? meta.bgTint : 'transparent'}
                      stroke={meta.stroke}
                      strokeWidth={isSelected ? 5 : 2.5}
                      strokeDasharray={det.objectClass === 'flooded_region' ? '10 6' : undefined}
                    />
                    <rect
                      x={xmin}
                      y={Math.max(0, ymin - 26)}
                      width={Math.min(340, Math.max(120, det.label.length * 8.2 + 56))}
                      height={24}
                      fill="#080E1A"
                      fillOpacity={0.9}
                      stroke={meta.stroke}
                      strokeWidth={1.5}
                    />
                    <text
                      x={xmin + 8}
                      y={Math.max(16, ymin - 9)}
                      fill="#F8FAFC"
                      fontSize="14"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={isSelected ? '700' : '500'}
                    >
                      {`${meta.label} ${(det.confidence * 100).toFixed(0)}%`}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      )}
    </div>
  );
}

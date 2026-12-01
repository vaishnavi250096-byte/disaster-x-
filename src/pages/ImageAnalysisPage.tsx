import React, { useRef, useState } from 'react';
import { Upload, Cpu, Eye, EyeOff, MapPin, ScanSearch } from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import { PRESET_SCENARIOS } from '../data/floodDemo';
import { DetectionObject, ObjectClass } from '../types/disaster';
import { DetectionOverlayCanvas } from '../components/vision/DetectionOverlayCanvas';
import { ErrorBanner } from '../components/shared/ErrorBanner';
import {
  LocationConfidenceLabel,
  OBJECT_CLASS_META,
  ProvenanceLabel,
} from '../components/shared/SeverityText';
import { optimizeUploadedImage } from '../utils/imageCompression';

export function ImageAnalysisPage() {
  const {
    activeIncident,
    runVisionOnly,
    runFullAgentPipeline,
    pipeline,
    clearPipelineError,
    setActivePage,
    announceStatus,
  } = useDisaster();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [draftTitle, setDraftTitle] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | undefined>(undefined);
  const [imageMimeType, setImageMimeType] = useState<'image/jpeg' | 'image/png'>('image/jpeg');
  const [latInput, setLatInput] = useState<string>(String(activeIncident.location.lat));
  const [lngInput, setLngInput] = useState<string>(String(activeIncident.location.lng));
  const [sectorInput, setSectorInput] = useState<string>(activeIncident.location.sectorName);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [forceRefresh, setForceRefresh] = useState(false);

  const [showBoxes, setShowBoxes] = useState(true);
  const [minConfidence, setMinConfidence] = useState(0.5);
  const [selectedDetection, setSelectedDetection] = useState<DetectionObject | null>(null);
  const [visibleClasses, setVisibleClasses] = useState<Record<ObjectClass, boolean>>({
    building: true,
    vehicle: true,
    person: true,
    road: true,
    flooded_region: true,
  });

  const displayUrl = previewUrl ?? activeIncident.imageUrl;
  const detections = previewUrl ? [] : activeIncident.stage1.structuredOutput?.detections ?? [];
  const activeSelected =
    selectedDetection && detections.some((d) => d.id === selectedDetection.id)
      ? selectedDetection
      : detections[0] ?? null;

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    clearPipelineError();

    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      const msg = 'Only JPG and PNG images are supported.';
      setUploadError(msg);
      announceStatus(msg);
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      const msg = 'Image must be 12 MB or smaller.';
      setUploadError(msg);
      announceStatus(msg);
      return;
    }

    setIsPreparingImage(true);
    try {
      const optimized = await optimizeUploadedImage(file, 1920);
      setPreviewUrl(optimized.dataUrl);
      setImageBase64(optimized.dataUrl);
      setImageMimeType(optimized.mimeType);
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      setDraftTitle(cleanName);
      setSelectedDetection(null);
      announceStatus(`Loaded image ${cleanName} for Gemini Vision analysis.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process selected image.';
      setUploadError(msg);
      announceStatus(msg);
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = PRESET_SCENARIOS.find((p) => p.id === presetId);
    if (!preset) return;
    setUploadError(null);
    clearPipelineError();
    setPreviewUrl(preset.imageUrl);
    setImageBase64(undefined);
    setImageMimeType('image/jpeg');
    setDraftTitle(preset.title);
    setLatInput(String(preset.location.lat));
    setLngInput(String(preset.location.lng));
    setSectorInput(preset.location.sectorName);
    setSelectedDetection(null);
    announceStatus(`Loaded competition preset scenario: ${preset.title}`);
  };

  const parsedLocation = {
    lat: Number.isFinite(Number(latInput)) ? Number(latInput) : activeIncident.location.lat,
    lng: Number.isFinite(Number(lngInput)) ? Number(lngInput) : activeIncident.location.lng,
    sectorName: sectorInput.trim() || 'Uploaded Disaster Sector',
    locationSource: imageBase64 ? ('Operator GPS' as const) : activeIncident.location.locationSource,
    locationConfidence: imageBase64 ? ('High' as const) : activeIncident.location.locationConfidence,
    locationConfidenceScore: imageBase64 ? 0.92 : activeIncident.location.locationConfidenceScore,
  };

  const handleRunVision = async () => {
    setUploadError(null);
    const result = await runVisionOnly({
      title: draftTitle.trim() || activeIncident.title,
      imageBase64,
      mimeType: imageMimeType,
      imageUrl: displayUrl,
      location: parsedLocation,
      forceRefresh,
    });
    if (result) {
      setPreviewUrl(null);
      setSelectedDetection(result.stage1.structuredOutput?.detections[0] ?? null);
    }
  };

  const handleRunAllAgents = async () => {
    setUploadError(null);
    const existingVision =
      previewUrl || forceRefresh ? undefined : activeIncident.stage1.structuredOutput ?? undefined;
    const result = await runFullAgentPipeline({
      title: draftTitle.trim() || `${activeIncident.title} (Gemini Live)`,
      imageBase64,
      mimeType: imageMimeType,
      imageUrl: displayUrl,
      location: parsedLocation,
      existingVisionOutput: existingVision,
      forceRefresh,
    });
    if (result) {
      setPreviewUrl(null);
      setActivePage('agents');
    }
  };

  const activeError = uploadError || pipeline.error;

  return (
    <div className="space-y-6">
      {activeError && (
        <ErrorBanner
          message={activeError}
          onDismiss={() => {
            setUploadError(null);
            clearPipelineError();
          }}
        />
      )}

      {/* Upload & Scenario Controls */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Upload Disaster Imagery</h2>
            <p className="text-xs text-slate-400">
              Supports JPG and PNG aerial or street-level photographs up to 12 MB (auto-optimized above 1920px).
            </p>
          </div>

          <div
            role="button"
            tabIndex={0}
            aria-label="Upload disaster image file (JPG or PNG up to 12 MB)"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFileSelected(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className="cursor-pointer rounded-lg border border-dashed border-slate-700 bg-[#0B1221] px-4 py-6 text-center hover:border-cyan-500/60 transition-colors"
          >
            <input
              ref={fileInputRef}
              id="disaster-image-file-input"
              type="file"
              accept="image/jpeg,image/png,.jpg,.jpeg,.png"
              className="sr-only"
              aria-label="Select JPG or PNG disaster image"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />
            <Upload className="mx-auto h-6 w-6 text-cyan-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-200">
              {isPreparingImage
                ? 'Optimizing image dimensions...'
                : 'Click or press Enter to select JPG/PNG, or drag and drop'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Analyzed server-side via Gemini Vision structured detection
            </p>
          </div>

          {/* Preset Scenario Quick Loaders */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">Or Load Competition Demo Imagery</p>
            <div className="grid grid-cols-1 gap-2">
              {PRESET_SCENARIOS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B1221] px-3 py-2 text-left hover:border-cyan-500/50 transition-colors"
                >
                  <div className="min-w-0 pr-2">
                    <p className="text-xs font-medium text-slate-100 truncate">{preset.title}</p>
                    <p className="text-[11px] text-slate-400 truncate">{preset.subtitle}</p>
                  </div>
                  <span className="text-[11px] font-medium text-cyan-400 whitespace-nowrap shrink-0">
                    Load
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Metadata Inputs */}
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <MapPin className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span>Incident Location Metadata</span>
            </div>

            <div>
              <label htmlFor="incident-title-input" className="block text-[11px] text-slate-300 mb-1">
                Incident Title
              </label>
              <input
                id="incident-title-input"
                type="text"
                value={draftTitle || activeIncident.title}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="incident-lat-input" className="block text-[11px] text-slate-300 mb-1">
                  Latitude
                </label>
                <input
                  id="incident-lat-input"
                  type="text"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-xs tabular-nums text-slate-100 focus:border-cyan-500"
                />
              </div>
              <div>
                <label htmlFor="incident-lng-input" className="block text-[11px] text-slate-300 mb-1">
                  Longitude
                </label>
                <input
                  id="incident-lng-input"
                  type="text"
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 font-mono text-xs tabular-nums text-slate-100 focus:border-cyan-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="incident-sector-input" className="block text-[11px] text-slate-300 mb-1">
                Sector Name
              </label>
              <input
                id="incident-sector-input"
                type="text"
                value={sectorInput}
                onChange={(e) => setSectorInput(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500"
              />
            </div>

            <label
              htmlFor="force-fresh-vision"
              className="flex items-center gap-2 text-xs text-slate-300 pt-1 cursor-pointer"
            >
              <input
                id="force-fresh-vision"
                type="checkbox"
                checked={forceRefresh}
                onChange={(e) => setForceRefresh(e.target.checked)}
                className="h-3.5 w-3.5 accent-cyan-500"
              />
              <span>Force fresh Gemini run (bypass SHA-256 deduplication cache)</span>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={pipeline.isRunning || isPreparingImage}
              onClick={handleRunVision}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <ScanSearch className="h-4 w-4" aria-hidden="true" />
              <span>
                {pipeline.isRunning && pipeline.activeStage === 1
                  ? 'Analyzing Image...'
                  : 'Analyze with Gemini Vision'}
              </span>
            </button>

            <button
              type="button"
              disabled={pipeline.isRunning || isPreparingImage}
              onClick={handleRunAllAgents}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-orange-500/60 bg-orange-500/15 px-4 py-2.5 text-xs font-semibold text-orange-200 hover:bg-orange-500/25 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Cpu className="h-4 w-4" aria-hidden="true" />
              <span>
                {pipeline.isRunning
                  ? `Running Stage ${pipeline.activeStage}/5...`
                  : 'Run 5-Agent Pipeline'}
              </span>
            </button>
          </div>
        </div>

        {/* Annotated Image Preview & Overlay Controls */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-100">
                  Annotated Detection Viewport
                </h2>
                {!previewUrl && (
                  <>
                    <ProvenanceLabel sourceType={activeIncident.sourceType} />
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <LocationConfidenceLabel
                      level={activeIncident.location.locationConfidence}
                      score={activeIncident.location.locationConfidenceScore}
                    />
                  </>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {previewUrl
                  ? 'Preview loaded — click "Analyze with Gemini Vision" or "Run 5-Agent Pipeline" to detect objects.'
                  : `${detections.length} detections localized · Click or Tab to any bounding box to inspect evidence`}
              </p>
            </div>

            <button
              type="button"
              aria-pressed={showBoxes}
              onClick={() => setShowBoxes((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1221] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 whitespace-nowrap"
            >
              {showBoxes ? (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{showBoxes ? 'Hide Boxes' : 'Show Boxes'}</span>
            </button>
          </div>

          <DetectionOverlayCanvas
            imageUrl={displayUrl}
            imageAlt={`Disaster aerial image for ${draftTitle || activeIncident.title}`}
            detections={detections}
            visibleClasses={visibleClasses}
            minConfidence={minConfidence}
            selectedId={activeSelected?.id ?? null}
            onSelectDetection={(det) => setSelectedDetection(det)}
            showBoxes={showBoxes}
          />

          {/* Interactive Class Filter Controls & Confidence Slider */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Object class visibility filters">
              {(Object.keys(OBJECT_CLASS_META) as ObjectClass[]).map((cls) => {
                const meta = OBJECT_CLASS_META[cls];
                const active = visibleClasses[cls];
                const count = detections.filter((d) => d.objectClass === cls).length;
                return (
                  <button
                    key={cls}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setVisibleClasses((prev) => ({ ...prev, [cls]: !prev[cls] }))
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-slate-600 bg-slate-800 text-slate-100'
                        : 'border-slate-800 bg-[#0B1221] text-slate-400'
                    }`}
                  >
                    <span className={active ? meta.text : 'text-slate-400'}>{meta.label}</span>
                    <span className="ml-1.5 font-mono tabular-nums text-slate-400">{count}</span>
                  </button>
                );
              })}
            </div>

            <label
              htmlFor="min-confidence-slider"
              className="flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap"
            >
              <span>Min Confidence:</span>
              <input
                id="min-confidence-slider"
                type="range"
                min={0.3}
                max={0.95}
                step={0.05}
                value={minConfidence}
                onChange={(e) => setMinConfidence(Number(e.target.value))}
                className="accent-cyan-500"
              />
              <span className="font-mono tabular-nums text-slate-200 w-9 text-right">
                {(minConfidence * 100).toFixed(0)}%
              </span>
            </label>
          </div>
        </div>
      </section>

      {/* Structured Detection JSON & Evidence Inspector */}
      {!previewUrl && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-100">Detected Objects Registry</h3>
            {detections.length === 0 ? (
              <p className="text-sm text-slate-400 py-6">
                No detections above {(minConfidence * 100).toFixed(0)}% confidence.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <caption className="sr-only">Detected objects, bounding boxes, and confidence scores</caption>
                  <thead className="sticky top-0 bg-[#111827] border-b border-slate-800 text-slate-400">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Class</th>
                      <th scope="col" className="py-2 px-3 font-medium">Label</th>
                      <th scope="col" className="py-2 px-3 font-medium">BBox [ymin,xmin,ymax,xmax]</th>
                      <th scope="col" className="py-2 pl-3 font-medium text-right">Confidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {detections
                      .filter((d) => visibleClasses[d.objectClass] && d.confidence >= minConfidence)
                      .map((det) => {
                        const meta = OBJECT_CLASS_META[det.objectClass];
                        const isSelected = activeSelected?.id === det.id;
                        return (
                          <tr
                            key={det.id}
                            tabIndex={0}
                            aria-selected={isSelected}
                            onClick={() => setSelectedDetection(det)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedDetection(det);
                              }
                            }}
                            className={`cursor-pointer ${
                              isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'
                            }`}
                          >
                            <td className={`py-2.5 pr-3 font-medium whitespace-nowrap ${meta.text}`}>
                              {meta.label}
                            </td>
                            <td className="py-2.5 px-3 text-slate-200">{det.label}</td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                              [{det.boundingBox.join(', ')}]
                            </td>
                            <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-200">
                              {(det.confidence * 100).toFixed(0)}%
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-100">Selected Object Evidence</h3>
            {activeSelected ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className={`font-semibold ${OBJECT_CLASS_META[activeSelected.objectClass].text}`}>
                    {OBJECT_CLASS_META[activeSelected.objectClass].label} · {activeSelected.severity.toUpperCase()}
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    Confidence {(activeSelected.confidence * 100).toFixed(0)}%
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-100">{activeSelected.label}</p>
                <div>
                  <p className="text-slate-400 mb-0.5">Visual Description</p>
                  <p className="text-slate-200 leading-relaxed">{activeSelected.description}</p>
                </div>
                <div>
                  <p className="text-slate-400 mb-0.5">Damage Evidence</p>
                  <p className="text-slate-200 leading-relaxed">{activeSelected.damageEvidence}</p>
                </div>
                <div>
                  <p className="text-slate-400 mb-0.5">Model Uncertainty Note</p>
                  <p className="text-amber-200/90 leading-relaxed">{activeSelected.uncertainty}</p>
                </div>
                <div className="pt-2 border-t border-slate-800 font-mono tabular-nums text-[11px] text-slate-400">
                  Normalized BBox: [{activeSelected.boundingBox.join(', ')}]
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Select a detection to inspect structured JSON evidence.</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

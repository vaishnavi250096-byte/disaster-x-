import { useState } from 'react';
import { Check, X, SlidersHorizontal, ShieldCheck } from 'lucide-react';
import { useDisaster } from '../context/DisasterContext';
import { ApprovalLabel, ProvenanceLabel, RiskIndicator } from '../components/shared/SeverityText';

export function EmergencyResourcesPage() {
  const { activeIncident, incidents, setActiveIncidentId, updateResourceApproval } = useDisaster();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState<number>(1);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const responsePlan = activeIncident.stage5.structuredOutput;
  const recommendations = responsePlan?.recommendations ?? [];

  const pendingCount = recommendations.filter((r) => r.approvalStatus === 'pending').length;
  const approvedCount = recommendations.filter(
    (r) => r.approvalStatus === 'approved' || r.approvalStatus === 'modified'
  ).length;

  return (
    <div className="space-y-6">
      {/* Human-in-the-Loop Command Header */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ProvenanceLabel sourceType={activeIncident.sourceType} />
              <span aria-hidden="true">·</span>
              <span>Emergency Response Agent (Stage 05)</span>
              <span aria-hidden="true">·</span>
              <span className="text-orange-300 font-medium">Human Authorization Required</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-50">{activeIncident.title}</h2>
          </div>

          <div>
            <label htmlFor="resources-incident-select" className="sr-only">
              Select incident response plan
            </label>
            <select
              id="resources-incident-select"
              value={activeIncident.id}
              onChange={(e) => setActiveIncidentId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500"
            >
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.title} ({inc.sourceType === 'demo' ? 'Demo' : 'Gemini Live'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {responsePlan ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center rounded-lg border border-slate-800 bg-[#0B1221] p-4">
            <div className="lg:col-span-8 space-y-1">
              <p className="text-xs font-medium text-cyan-300">Operational Dispatch Brief</p>
              <p className="text-sm text-slate-100 leading-relaxed">
                {responsePlan.operationalBrief}
              </p>
              <p className="text-xs text-orange-300/90 pt-1">{responsePlan.safetyCaveat}</p>
            </div>
            <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-4 text-xs">
              <div>
                <p className="text-slate-400">Pending Review</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-orange-300">
                  {pendingCount}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Authorized Units</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-emerald-400">
                  {approvedCount}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-400">
            Stage 5 Emergency Response recommendations are not yet generated for this incident.
          </p>
        )}
      </section>

      {/* Approval Queue Cards */}
      <section className="space-y-4">
        {recommendations.map((rec) => {
          const isEditing = editingId === rec.id;
          const noteVal = noteDrafts[rec.id] ?? rec.operatorNote ?? '';

          return (
            <div
              key={rec.id}
              className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <RiskIndicator category={rec.priority} />
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="capitalize text-slate-300">{rec.category}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      Est. ETA {rec.etaMinutes} min
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-50">
                    {rec.approvedQuantity ?? rec.quantity}× {rec.unitType}
                    {rec.approvedQuantity !== undefined && rec.approvedQuantity !== rec.quantity && (
                      <span className="ml-2 text-xs font-normal text-cyan-300">
                        (Adjusted from {rec.quantity})
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-400">Target Zone: {rec.targetZone}</p>
                </div>

                <div className="text-right space-y-1">
                  <ApprovalLabel status={rec.approvalStatus} />
                  {rec.reviewedAt && (
                    <p className="text-[11px] font-mono tabular-nums text-slate-400">
                      {rec.reviewedBy ?? 'EOC Commander'} ·{' '}
                      {new Date(rec.reviewedAt).toLocaleTimeString()}
                    </p>
                  )}
                </div>
              </div>

              <p className="text-sm text-slate-200 leading-relaxed">{rec.justification}</p>

              {/* Operator Note & Quantity Modification */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-800/80 items-center">
                <div className="md:col-span-6">
                  <label htmlFor={`note-${rec.id}`} className="sr-only">
                    Commander dispatch note for {rec.unitType}
                  </label>
                  <input
                    id={`note-${rec.id}`}
                    type="text"
                    placeholder="Add commander dispatch note or staging instruction..."
                    value={noteVal}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({ ...prev, [rec.id]: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#080E1A] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-400 focus:border-cyan-500"
                  />
                </div>

                <div className="md:col-span-6 flex flex-wrap items-center justify-end gap-2">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <label htmlFor={`qty-${rec.id}`} className="text-xs text-slate-300">
                        Qty:
                      </label>
                      <input
                        id={`qty-${rec.id}`}
                        type="number"
                        min={1}
                        max={25}
                        value={editQty}
                        onChange={(e) => setEditQty(Math.max(1, Number(e.target.value)))}
                        className="w-16 rounded-lg border border-cyan-500 bg-[#080E1A] px-2 py-1.5 font-mono text-xs tabular-nums text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateResourceApproval(activeIncident.id, rec.id, {
                            approvalStatus: 'modified',
                            approvedQuantity: editQty,
                            operatorNote: noteVal,
                          });
                          setEditingId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 whitespace-nowrap"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Save & Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(rec.id);
                          setEditQty(rec.approvedQuantity ?? rec.quantity);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1221] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 whitespace-nowrap"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>Modify Qty</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateResourceApproval(activeIncident.id, rec.id, {
                            approvalStatus: 'rejected',
                            operatorNote: noteVal || 'Declined by Duty Commander',
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateResourceApproval(activeIncident.id, rec.id, {
                            approvalStatus: 'approved',
                            approvedQuantity: rec.quantity,
                            operatorNote: noteVal || 'Authorized for immediate dispatch',
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve Dispatch</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

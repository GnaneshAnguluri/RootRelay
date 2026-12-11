import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  fetchEvidence,
  fetchIncidentDetail,
  getIncidentStreamUrl,
  submitApproval,
} from "../api";
import type {
  EvidenceRecord,
  IncidentDetailData,
  LiveMetricsResponse,
  TimelineEvent,
} from "../types";
import { EvidenceModal } from "./EvidenceModal";
import { GateBadge, StatusBadge } from "./StatusBadge";

interface Props {
  incidentId: string;
  liveMetrics: LiveMetricsResponse | null;
  onBack: () => void;
}

const TIMELINE_STYLES: Record<string, string> = {
  read: "border-l-slate-500 bg-slate-900/70 text-slate-200",
  info: "border-l-slate-500 bg-slate-900/70 text-slate-200",
  blocked: "border-l-rose-500 bg-rose-950/30 text-rose-200",
  approval: "border-l-amber-400 bg-amber-950/30 text-amber-200",
  executed: "border-l-blue-500 bg-blue-950/30 text-blue-200",
  verified: "border-l-emerald-500 bg-emerald-950/30 text-emerald-200",
  escalated: "border-l-rose-600 bg-rose-950/40 text-rose-200",
};

export const IncidentDetail: React.FC<Props> = ({ incidentId, liveMetrics, onBack }) => {
  const [detail, setDetail] = useState<IncidentDetailData | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceRecord | null>(null);
  const [approver, setApprover] = useState("Manas");
  const [role, setRole] = useState<"oncall" | "admin" | "viewer">("oncall");
  const [reason, setReason] = useState("Evidence verified; proceed with remediation");
  const [overrideTargetId, setOverrideTargetId] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadDetail = async () => {
    try {
      const data = await fetchIncidentDetail(incidentId);
      setDetail(data);
      setTimeline((prev) => (data.timeline.length >= prev.length ? data.timeline : prev));
      if (data.pending_approval) {
        const allowed = data.pending_approval.allowed_roles;
        if (allowed.length > 0 && !allowed.includes(role)) {
          setRole((allowed[0] as "oncall" | "admin") || "admin");
        }
      }
    } catch {
      // ignore transient errors while polling
    }
  };

  useEffect(() => {
    loadDetail();
    const timer = setInterval(loadDetail, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidentId]);

  useEffect(() => {
    const es = new EventSource(getIncidentStreamUrl(incidentId));
    const handleEvent = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as TimelineEvent;
        if (!parsed.title) return;
        setTimeline((prev) => {
          const exists = prev.some(
            (item) => item.ts === parsed.ts && item.title === parsed.title && item.detail === parsed.detail
          );
          if (exists) return prev;
          return [...prev, parsed];
        });
        loadDetail();
      } catch {
        // ignore heartbeat
      }
    };
    const eventNames = [
      "incident_created",
      "tool_result",
      "agent_plan",
      "hypotheses_validated",
      "citation_escalation",
      "gate_decision",
      "approval_granted",
      "approval_rejected",
      "admin_override",
      "action_executed",
      "execution_failed",
      "verification_started",
      "verification_window",
      "incident_resolved",
      "incident_escalated",
    ];
    eventNames.forEach((name) => es.addEventListener(name, handleEvent));
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidentId]);

  const evidenceMap = useMemo(() => {
    const map: Record<string, EvidenceRecord> = {};
    for (const ev of detail?.evidence || []) {
      map[ev.id] = ev;
    }
    return map;
  }, [detail]);

  const openEvidenceChip = async (evId: string) => {
    if (evidenceMap[evId]) {
      setSelectedEvidence(evidenceMap[evId]);
      return;
    }
    try {
      const rec = await fetchEvidence(evId);
      setSelectedEvidence(rec);
    } catch {
      // ignore
    }
  };

  const handleApproval = async (decision: "approve" | "reject") => {
    if (!detail?.pending_approval) return;
    setActionError(null);
    setSubmitting(true);
    try {
      await submitApproval(incidentId, {
        proposal_id: detail.pending_approval.proposal_id,
        decision,
        approver,
        role,
        reason,
      });
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOverride = async (proposalId: string) => {
    setActionError(null);
    setSubmitting(true);
    try {
      await submitApproval(incidentId, {
        proposal_id: proposalId,
        decision: "override",
        approver,
        role: "admin",
        reason: overrideReason || "Manual admin override after external verification",
      });
      setOverrideTargetId(null);
      setOverrideReason("");
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Build verification chart series from live shop-api series + verification windows
  const chartData = useMemo(() => {
    const series = liveMetrics?.metrics?.series || [];
    if (series.length > 0) {
      return series.slice(-30).map((pt) => ({
        time: pt.ts.slice(11, 19),
        error_pct: Number((pt.error_rate * 100).toFixed(2)),
        p95: pt.p95_latency_ms,
      }));
    }
    const verWindows = detail?.verifications?.[0]?.windows || [];
    return verWindows.map((w) => ({
      time: `+${w.elapsed_sec}s`,
      error_pct: Number((w.error_rate * 100).toFixed(2)),
      p95: w.p95_latency_ms,
    }));
  }, [liveMetrics, detail]);

  const executionMarkerLabel = useMemo(() => {
    const exec = detail?.executions?.[0];
    if (!exec?.started_at || chartData.length === 0) return undefined;
    const execTime = exec.started_at.slice(11, 19);
    // Find nearest bucket timestamp on x-axis
    let best = chartData[0].time;
    for (const pt of chartData) {
      if (pt.time <= execTime) best = pt.time;
    }
    return best;
  }, [detail, chartData]);

  if (!detail) {
    return (
      <div className="p-10 text-center text-slate-400">
        Loading incident {incidentId}...
      </div>
    );
  }

  const { incident, hypotheses, proposals, pending_approval, evidence_passport, verifications, report } = detail;
  const elapsedDisplay =
    incident.mttr_seconds !== null
      ? `${incident.mttr_seconds}s`
      : `${Math.max(1, Math.round((Date.now() - Date.parse(incident.created_at)) / 1000))}s`;

  return (
    <div className="space-y-6">
      {/* 1. Header */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/85 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
              title="Back to Incidents"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono font-bold text-lg text-sky-300">{incident.id}</span>
                <h1 className="text-xl font-bold text-slate-100">
                  {String(incident.alert?.name || "Incident")}
                </h1>
                <StatusBadge status={incident.status} />
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Service: <span className="font-mono text-slate-200">{incident.service}</span> ·{" "}
                {String(incident.alert?.description || "")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5 text-sm">
            <div className="text-right">
              <div className="text-xs text-slate-400 flex items-center gap-1 justify-end">
                <Clock className="w-3.5 h-3.5" /> Elapsed / MTTR
              </div>
              <div className="font-mono font-bold text-slate-100">{elapsedDisplay}</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">Tool Calls</div>
              <div className="font-mono font-bold text-slate-100">{incident.tool_calls}/8</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">LLM Mode</div>
              <div className="font-mono text-xs text-slate-300">
                {incident.llm_mode || "auto"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Live Timeline (SSE) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-slate-100">Live Investigation Timeline</h2>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">Read</span>
            <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-500/30">
              Blocked
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-500/30">
              Approval
            </span>
            <span className="px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-500/30">
              Executed
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
              Verified
            </span>
          </div>
        </div>

        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {timeline.map((ev, idx) => (
            <div
              key={`${ev.ts}-${idx}`}
              className={`border-l-4 rounded-r-lg px-3.5 py-2.5 text-sm ${
                TIMELINE_STYLES[ev.category] || TIMELINE_STYLES.info
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{ev.title}</span>
                <span className="font-mono text-[11px] opacity-75">{ev.ts.slice(11, 19)}</span>
              </div>
              {ev.detail && <div className="text-xs opacity-90 mt-0.5 break-words">{ev.detail}</div>}
            </div>
          ))}
        </div>
      </div>

      {/* 3. Hypotheses Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <h2 className="text-base font-semibold text-slate-100 mb-3">
          Competing Root-Cause Hypotheses{" "}
          <span className="text-xs font-normal text-slate-400">
            (click any EV-xxx chip to inspect raw facts & excerpt)
          </span>
        </h2>
        {hypotheses.length === 0 ? (
          <div className="text-sm text-slate-400">Collecting evidence before ranking hypotheses...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">Cause</th>
                  <th className="py-2.5 pr-4 w-44">Confidence</th>
                  <th className="py-2.5 pr-4">Supporting</th>
                  <th className="py-2.5 pr-4">Contradicting</th>
                  <th className="py-2.5">Citation Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {hypotheses.map((h) => (
                  <tr key={h.id} className={!h.valid ? "opacity-60" : ""}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-100">{h.cause}</div>
                      <div className="text-xs text-slate-400">{h.description}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              h.confidence >= 0.6 ? "bg-sky-400" : "bg-amber-400"
                            }`}
                            style={{ width: `${Math.round(h.confidence * 100)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs text-slate-200">
                          {Math.round(h.confidence * 100)}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1.5">
                        {h.supporting_ids.length === 0 ? (
                          <span className="text-xs text-slate-500">—</span>
                        ) : (
                          h.supporting_ids.map((eid) => (
                            <button
                              key={eid}
                              onClick={() => openEvidenceChip(eid)}
                              className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30"
                            >
                              {eid}
                            </button>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-1.5">
                        {h.contradicting_ids.length === 0 ? (
                          <span className="text-xs text-slate-500">—</span>
                        ) : (
                          h.contradicting_ids.map((eid) => (
                            <button
                              key={eid}
                              onClick={() => openEvidenceChip(eid)}
                              className="font-mono text-xs px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/30"
                            >
                              {eid}
                            </button>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="py-3 text-xs">
                      {h.valid ? (
                        <span className="text-emerald-400 font-medium">Valid</span>
                      ) : (
                        <span className="text-rose-400 font-medium">
                          Dropped ({h.validation_reason})
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Policy Gateway Panel */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center gap-2 mb-3">
          <ShieldAlert className="w-4 h-4 text-sky-400" />
          <h2 className="text-base font-semibold text-slate-100">
            Policy Gateway Decisions (Deterministic · Zero LLM)
          </h2>
        </div>

        {proposals.length === 0 ? (
          <div className="text-sm text-slate-400">
            No remediation action proposed (waiting on evidence or escalated cleanly).
          </div>
        ) : (
          <div className="space-y-3">
            {proposals.map((p) => {
              const gd = p.gate_decision;
              return (
                <div
                  key={p.id}
                  className={`rounded-lg border p-4 ${
                    gd?.decision === "BLOCK"
                      ? "border-rose-500/40 bg-rose-950/20"
                      : gd?.decision === "NEEDS_APPROVAL"
                      ? "border-amber-500/40 bg-amber-950/15"
                      : "border-emerald-500/40 bg-emerald-950/15"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {gd && <GateBadge decision={gd.decision} />}
                      <span className="font-mono font-bold text-sm text-slate-100">
                        {p.action}({p.target})
                      </span>
                      {p.hypothesis_cause && (
                        <span className="text-xs text-slate-400">for {p.hypothesis_cause}</span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-400">
                      risk={gd?.risk} · blast_radius={gd?.blast_radius}
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-slate-200 list-disc list-inside">
                    {(gd?.reasons || []).map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                  {gd?.decision === "BLOCK" && incident.status === "escalated" && (
                    <div className="mt-3 pt-2 border-t border-rose-500/20">
                      {overrideTargetId === p.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            placeholder="Admin written justification for override..."
                            className="flex-1 min-w-[220px] rounded bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
                          />
                          <button
                            onClick={() => handleOverride(p.id)}
                            disabled={submitting}
                            className="rounded bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Confirm Admin Override
                          </button>
                          <button
                            onClick={() => setOverrideTargetId(null)}
                            className="rounded bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setOverrideTargetId(p.id)}
                          className="text-xs text-rose-300 underline hover:text-rose-200"
                        >
                          Admin Override (logged to audit trail)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Approval Card + Evidence Passport */}
      <div
        className={`rounded-xl border p-5 ${
          incident.status === "awaiting_approval"
            ? "border-amber-500/60 bg-amber-950/20 shadow-lg shadow-amber-950/20"
            : "border-slate-800 bg-slate-900/80"
        }`}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Evidence Passport & Target-Specific Approval
            </h2>
          </div>
          {pending_approval && (
            <span className="font-mono text-xs text-amber-300">
              token: {pending_approval.token_hash.slice(0, 14)}…
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm rounded-lg border border-slate-800 bg-slate-950/70 p-4">
          <div>
            <div className="text-xs text-slate-400">Proposed Action</div>
            <div className="font-mono font-semibold text-slate-100 mt-0.5">
              {evidence_passport.proposed_action}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Root Cause Claim</div>
            <div className="font-medium text-slate-100 mt-0.5">
              {evidence_passport.root_cause_claim}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Supporting Evidence</div>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {evidence_passport.supporting_evidence.map((s) => (
                <button
                  key={s.id}
                  onClick={() => openEvidenceChip(s.id)}
                  className="font-mono text-xs px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/30"
                >
                  {s.id}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Gate Decision & Expected Impact</div>
            <div className="text-xs text-slate-200 mt-0.5">{evidence_passport.gate_decision}</div>
            <div className="text-xs text-slate-400 mt-0.5">{evidence_passport.expected_impact}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Contradicted / Blocked Alternatives</div>
            {evidence_passport.contradicting_or_blocked.length === 0 ? (
              <div className="text-xs text-slate-500 mt-0.5">None</div>
            ) : (
              evidence_passport.contradicting_or_blocked.map((b, i) => (
                <div key={i} className="text-xs text-rose-300 mt-0.5">
                  {b.action}({b.target}) BLOCKED: {b.reasons[0]}
                </div>
              ))
            )}
          </div>
          <div>
            <div className="text-xs text-slate-400">Approval & Outcome</div>
            <div className="text-xs text-slate-200 mt-0.5">{evidence_passport.approval}</div>
            <div className="font-mono text-xs mt-1">
              executed:{" "}
              <span className={evidence_passport.outcome.executed ? "text-blue-300" : "text-slate-400"}>
                {String(evidence_passport.outcome.executed)}
              </span>{" "}
              · recovered:{" "}
              <span
                className={
                  evidence_passport.outcome.recovered ? "text-emerald-400" : "text-rose-400"
                }
              >
                {String(evidence_passport.outcome.recovered)}
              </span>
            </div>
          </div>
        </div>

        {actionError && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {actionError}
          </div>
        )}

        {incident.status === "awaiting_approval" && pending_approval && (
          <div className="mt-4 pt-4 border-t border-amber-500/30 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Approver Name</label>
                <input
                  type="text"
                  value={approver}
                  onChange={(e) => setApprover(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Role (RBAC enforced)</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as "oncall" | "admin" | "viewer")}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="oncall">oncall</option>
                  <option value="admin">admin</option>
                  <option value="viewer">viewer (denied)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Justification Reason</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => handleApproval("approve")}
                disabled={submitting || !approver.trim() || !reason.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                Approve {pending_approval.action} ({pending_approval.target})
              </button>
              <button
                onClick={() => handleApproval("reject")}
                disabled={submitting || !approver.trim() || !reason.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <XCircle className="w-4 h-4" />
                Reject & Escalate
              </button>
              <span className="text-xs text-slate-400">
                Allowed roles: {pending_approval.allowed_roles.join(", ")} · Expires:{" "}
                {pending_approval.expires_at.slice(11, 19)} UTC
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 6. Verification Chart */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Recovery Verification Chart (Error Rate % & 3 Clean Windows)
            </h2>
          </div>
          {verifications.length > 0 && (
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded border ${
                verifications[verifications.length - 1].recovered
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/40"
              }`}
            >
              {verifications[verifications.length - 1].summary}
            </span>
          )}
        </div>

        <div className="h-64 w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              Waiting for time-series telemetry...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 24, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" stroke="#94a3b8" fontSize={12} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={12}
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    borderColor: "#334155",
                    color: "#f8fafc",
                  }}
                />
                <ReferenceLine
                  y={1}
                  stroke="#10b981"
                  strokeDasharray="6 4"
                  label={{ value: "Recovery < 1%", position: "right", fill: "#10b981", fontSize: 11 }}
                />
                {executionMarkerLabel && (
                  <ReferenceLine
                    x={executionMarkerLabel}
                    stroke="#3b82f6"
                    strokeWidth={2}
                    label={{ value: "Action Executed", position: "top", fill: "#60a5fa", fontSize: 11 }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="error_pct"
                  name="Error Rate (%)"
                  stroke="#f43f5e"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {verifications.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {verifications[verifications.length - 1].windows.map((w) => (
              <button
                key={w.evidence_id}
                onClick={() => openEvidenceChip(w.evidence_id)}
                className={`text-xs font-mono px-3 py-1.5 rounded-lg border ${
                  w.clean
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                    : "bg-rose-500/15 text-rose-300 border-rose-500/40"
                }`}
              >
                {w.evidence_id} · +{w.elapsed_sec}s · err={(w.error_rate * 100).toFixed(1)}% ·{" "}
                {w.clean ? "CLEAN" : "FAIL"}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 7. Final Report */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-400" />
            <h2 className="text-base font-semibold text-slate-100">Final Incident Report</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                downloadFile(
                  JSON.stringify(report.json, null, 2),
                  `${incident.id}-report.json`,
                  "application/json"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON
            </button>
            <button
              onClick={() =>
                downloadFile(report.markdown, `${incident.id}-report.md`, "text/markdown")
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> Export Markdown
            </button>
          </div>
        </div>

        {evidence_passport.outcome.escalation_reason && (
          <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-sm text-rose-200 flex items-center gap-2">
            <AlertOctagon className="w-4 h-4 shrink-0" />
            <span>Escalated: {evidence_passport.outcome.escalation_reason}</span>
          </div>
        )}

        <pre className="rounded-lg bg-slate-950 border border-slate-800 p-4 font-mono text-xs text-slate-300 whitespace-pre-wrap overflow-x-auto">
          {report.markdown}
        </pre>
      </div>

      <EvidenceModal evidence={selectedEvidence} onClose={() => setSelectedEvidence(null)} />
    </div>
  );
};

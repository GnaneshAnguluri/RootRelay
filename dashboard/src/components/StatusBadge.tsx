import React from "react";
import type { GateDecisionType, IncidentStatus } from "../types";

const STATUS_STYLES: Record<IncidentStatus, string> = {
  investigating: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  awaiting_approval: "bg-amber-500/15 text-amber-300 border-amber-500/40 animate-pulse",
  executing: "bg-blue-500/15 text-blue-300 border-blue-500/40",
  verifying: "bg-indigo-500/15 text-indigo-300 border-indigo-500/40",
  resolved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  escalated: "bg-rose-500/15 text-rose-300 border-rose-500/40",
};

const GATE_STYLES: Record<GateDecisionType, string> = {
  ALLOW: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  NEEDS_APPROVAL: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  BLOCK: "bg-rose-500/15 text-rose-300 border-rose-500/40",
};

export const StatusBadge: React.FC<{ status: IncidentStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border uppercase tracking-wide ${
      STATUS_STYLES[status] || "bg-slate-800 text-slate-300 border-slate-700"
    }`}
  >
    {status.replace("_", " ")}
  </span>
);

export const GateBadge: React.FC<{ decision: GateDecisionType }> = ({ decision }) => (
  <span
    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold border uppercase tracking-wider ${
      GATE_STYLES[decision] || "bg-slate-800 text-slate-300 border-slate-700"
    }`}
  >
    {decision}
  </span>
);

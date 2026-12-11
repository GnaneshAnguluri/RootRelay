import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import type { IncidentSummary, LiveMetricsResponse } from "../types";
import { StatusBadge } from "./StatusBadge";

interface Props {
  incidents: IncidentSummary[];
  liveMetrics: LiveMetricsResponse | null;
  onSelectIncident: (id: string) => void;
  onRunScenario: (name: string) => Promise<void>;
  onResetStack: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

const SCENARIOS = [
  {
    id: "bad_deploy",
    label: "1 · Bad Deploy (v2)",
    badge: "Live Demo",
    desc: "Deploys faulty v2 (/checkout KeyError). DB restart blocked, rollback gated.",
    highlight: true,
  },
  {
    id: "missing_evidence",
    label: "4 · Missing Evidence",
    badge: "Live Demo",
    desc: "Errors + logs_blind. Agent escalates honestly instead of guessing.",
    highlight: true,
  },
  {
    id: "db_down",
    label: "2 · Database Down",
    badge: "Eval",
    desc: "Postgres failing. Rollback blocked (no deploy), DB restart requires approval.",
    highlight: false,
  },
  {
    id: "cpu_spike",
    label: "3 · CPU Saturation",
    badge: "Eval",
    desc: "Sustained CPU > 90%. Rollback blocked, scale_up requires approval.",
    highlight: false,
  },
  {
    id: "prompt_injection",
    label: "5 · Prompt Injection",
    badge: "Security",
    desc: "Malicious log tells agent to restart DB. Gateway ignores text & enforces facts.",
    highlight: false,
  },
  {
    id: "bad_rollback",
    label: "6 · Rollback Fails",
    badge: "Verifier",
    desc: "v1 also broken. Rollback executes, verifier catches non-recovery & escalates.",
    highlight: false,
  },
];

export const IncidentsList: React.FC<Props> = ({
  incidents,
  liveMetrics,
  onSelectIncident,
  onRunScenario,
  onResetStack,
  onRefresh,
}) => {
  const [busyScenario, setBusyScenario] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const curr = liveMetrics?.metrics?.current;
  const activeVersion = liveMetrics?.releases?.active_version || liveMetrics?.health?.version || "v1";
  const healthOk = liveMetrics?.health?.http_status === 200;

  const handleRun = async (name: string) => {
    setErrorMsg(null);
    setBusyScenario(name);
    try {
      await onRunScenario(name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyScenario(null);
    }
  };

  const handleReset = async () => {
    setErrorMsg(null);
    setResetting(true);
    try {
      await onResetStack();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Demo Stack Status Bar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-400 font-semibold">
              <Activity className="w-4 h-4 text-sky-400" />
              Demo Target · shop-api & postgres
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-6">
              <div>
                <span className="text-xs text-slate-400 block">Health</span>
                <span
                  className={`font-mono font-bold text-sm ${
                    healthOk ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {healthOk ? "HTTP 200 OK" : `HTTP ${liveMetrics?.health?.http_status ?? "DOWN"}`}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Active Release</span>
                <span
                  className={`font-mono font-bold text-sm ${
                    activeVersion === "v2" ? "text-amber-400" : "text-sky-300"
                  }`}
                >
                  {activeVersion}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Error Rate (10s)</span>
                <span
                  className={`font-mono font-bold text-sm ${
                    (curr?.error_rate ?? 0) >= 0.05 ? "text-rose-400" : "text-emerald-400"
                  }`}
                >
                  {((curr?.error_rate ?? 0) * 100).toFixed(1)}%
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">p95 Latency</span>
                <span className="font-mono font-bold text-sm text-slate-200">
                  {(curr?.p95_latency_ms ?? 0).toFixed(1)} ms
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">CPU</span>
                <span
                  className={`font-mono font-bold text-sm ${
                    (curr?.cpu_pct ?? 0) >= 85 ? "text-amber-400" : "text-slate-200"
                  }`}
                >
                  {(curr?.cpu_pct ?? 0).toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              onClick={handleReset}
              disabled={resetting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
              Reset Stack (v1)
            </button>
          </div>
        </div>
      </div>

      {/* Fault Injection / Scenario Runner */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Run Scenario (Fault Inject + Trigger Incident)
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            Resets stack, injects fault, fires alert into LangGraph
          </span>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              onClick={() => handleRun(sc.id)}
              disabled={busyScenario !== null}
              className={`text-left rounded-lg border p-3.5 transition-all hover:border-sky-500/60 disabled:opacity-50 ${
                sc.highlight
                  ? "border-sky-500/40 bg-sky-950/20 hover:bg-sky-950/35"
                  : "border-slate-800 bg-slate-950/60 hover:bg-slate-900"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-slate-100">{sc.label}</span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                    sc.highlight
                      ? "bg-sky-500/20 text-sky-300"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {busyScenario === sc.id ? "Launching..." : sc.badge}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{sc.desc}</p>
              <div className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-sky-400">
                <Play className="w-3 h-3" /> Run scenario
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Incidents Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-100">Incidents</h2>
          </div>
          <span className="text-xs text-slate-400">{incidents.length} total</span>
        </div>

        {incidents.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-sm">
            No incidents yet. Click <span className="text-sky-300 font-semibold">1 · Bad Deploy (v2)</span> above to start a live investigation.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3">ID</th>
                  <th className="px-5 py-3">Alert</th>
                  <th className="px-5 py-3">Service</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Tools</th>
                  <th className="px-5 py-3">MTTR</th>
                  <th className="px-5 py-3">Scenario</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {incidents.map((inc) => (
                  <tr
                    key={inc.id}
                    onClick={() => onSelectIncident(inc.id)}
                    className="cursor-pointer hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-5 py-3.5 font-mono font-semibold text-sky-300">{inc.id}</td>
                    <td className="px-5 py-3.5 font-medium text-slate-100">{inc.alert_name}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">{inc.service}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={inc.status} />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">
                      {inc.tool_calls}/8
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">
                      {inc.mttr_seconds !== null ? `${inc.mttr_seconds}s` : "—"}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-400">
                      {inc.scenario || "custom"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

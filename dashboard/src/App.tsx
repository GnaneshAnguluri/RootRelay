import React, { useEffect, useState } from "react";
import { BarChart3, Monitor, Shield } from "lucide-react";
import {
  fetchIncidents,
  fetchLatestEval,
  fetchLiveMetrics,
  resetDemoStack,
  runScenario,
} from "./api";
import { IncidentDetail } from "./components/IncidentDetail";
import { IncidentsList } from "./components/IncidentsList";
import type { IncidentSummary, LiveMetricsResponse } from "./types";

export const App: React.FC = () => {
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<LiveMetricsResponse | null>(null);
  const [projectorMode, setProjectorMode] = useState(false);
  const [showEval, setShowEval] = useState(false);
  const [evalMarkdown, setEvalMarkdown] = useState<string | null>(null);

  const refreshAll = async () => {
    try {
      const [list, live] = await Promise.all([fetchIncidents(), fetchLiveMetrics()]);
      setIncidents(list);
      setLiveMetrics(live);
    } catch {
      // backend may still be starting up
    }
  };

  useEffect(() => {
    refreshAll();
    const timer = setInterval(refreshAll, 2500);
    return () => clearInterval(timer);
  }, []);

  const handleRunScenario = async (name: string) => {
    const res = await runScenario(name);
    await refreshAll();
    setShowEval(false);
    setSelectedId(res.incident_id);
  };

  const handleResetStack = async () => {
    await resetDemoStack();
    await refreshAll();
  };

  const toggleEval = async () => {
    if (!showEval) {
      try {
        const res = await fetchLatestEval();
        setEvalMarkdown(
          res.available && res.markdown
            ? res.markdown
            : "No evaluation results yet. Run `python eval/run_eval.py` to measure RootRelay vs naive baseline."
        );
      } catch {
        setEvalMarkdown("Failed to load evaluation summary.");
      }
    }
    setShowEval(!showEval);
    setSelectedId(null);
  };

  return (
    <div className={`min-h-screen bg-slate-950 text-slate-100 ${projectorMode ? "projector-mode" : ""}`}>
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => {
              setSelectedId(null);
              setShowEval(false);
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="rounded-lg bg-sky-500/20 border border-sky-500/40 p-2 text-sky-300">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-lg tracking-tight text-slate-100 leading-tight">
                RootRelay
              </div>
              <div className="text-[11px] text-slate-400">
                Evidence-Gated Incident Response · LLM proposes, gateway decides
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleEval}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                showEval
                  ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Eval Table
            </button>
            <button
              onClick={() => setProjectorMode(!projectorMode)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                projectorMode
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Projector Mode {projectorMode ? "ON" : "OFF"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6">
        {showEval ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-100">
                Evaluation: RootRelay vs Naive First-Fix Baseline
              </h2>
              <button
                onClick={() => setShowEval(false)}
                className="text-xs text-sky-400 hover:underline"
              >
                Back to Incidents
              </button>
            </div>
            <pre className="rounded-lg bg-slate-950 border border-slate-800 p-4 font-mono text-xs text-slate-200 whitespace-pre-wrap overflow-x-auto">
              {evalMarkdown}
            </pre>
          </div>
        ) : selectedId ? (
          <IncidentDetail
            incidentId={selectedId}
            liveMetrics={liveMetrics}
            onBack={() => setSelectedId(null)}
          />
        ) : (
          <IncidentsList
            incidents={incidents}
            liveMetrics={liveMetrics}
            onSelectIncident={(id) => setSelectedId(id)}
            onRunScenario={handleRunScenario}
            onResetStack={handleResetStack}
            onRefresh={refreshAll}
          />
        )}
      </main>
    </div>
  );
};

export default App;

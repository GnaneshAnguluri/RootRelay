import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Cpu,
  Gauge,
  Home,
  LayoutDashboard,
  Monitor,
  Scale,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  fetchIncidents,
  createCustomIncident,
  fetchLiveMetrics,
  fetchSettings,
  resetDemoStack,
  runScenario,
  updateSettings,
} from "./api";
import { AiBadge } from "./components/AiSettings";
import { Console } from "./pages/Console";
import { Evaluation } from "./pages/Evaluation";
import { Guide } from "./pages/Guide";
import { IncidentDetail } from "./pages/IncidentDetail";
import { Overview } from "./pages/Overview";
import { Policy } from "./pages/Policy";
import { Telemetry } from "./pages/Telemetry";
import type { IncidentSummary, LiveMetricsResponse } from "./types";

type PageKey = "overview" | "console" | "incident" | "telemetry" | "policy" | "eval" | "guide";

export const App: React.FC = () => {
  const [page, setPage] = useState<PageKey>("overview");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [liveMetrics, setLiveMetrics] = useState<LiveMetricsResponse | null>(null);
  const [projector, setProjector] = useState(false);
  const [pace, setPace] = useState<"fast" | "realtime">("fast");
  const [busyScenario, setBusyScenario] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const refreshAll = async () => {
    const [list, live] = await Promise.allSettled([fetchIncidents(), fetchLiveMetrics()]);
    if (list.status === "fulfilled") setIncidents(list.value);
    setLiveMetrics(live.status === "fulfilled" ? live.value : null);
  };

  useEffect(() => {
    refreshAll();
    fetchSettings()
      .then((s) => setPace(s.pace))
      .catch(() => {});
    const timer = setInterval(refreshAll, 2500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [page, selectedId]);

  const navigate = (target: string) => {
    setMoreOpen(false);
    setDemoError(null);
    if (target.startsWith("incident:")) {
      const id = target.split(":")[1];
      setSelectedId(id);
      setPage("incident");
      return;
    }
    setSelectedId(null);
    setPage(target as PageKey);
  };

  const handleRunScenario = async (name: string) => {
    setBusyScenario(name);
    try {
      const res = await runScenario(name);
      navigate(`incident:${res.incident_id}`);
      void refreshAll();
    } finally {
      setBusyScenario(null);
    }
  };

  const startDemo = async () => {
    setDemoError(null);
    try {
      await handleRunScenario("bad_deploy");
    } catch (error) {
      setDemoError(error instanceof Error ? error.message : "The demo could not start.");
    }
  };

  const handleResetStack = async () => {
    await resetDemoStack();
    await refreshAll();
  };

  const handlePace = async (next: "fast" | "realtime") => {
    setPace(next);
    try {
      await updateSettings(next);
    } catch {
      // ignore
    }
  };

  const waiting = incidents.filter((i) => i.status === "awaiting_approval").length;
  const activeNav = page === "incident" ? "console" : page;

  return (
    <div className={`min-h-screen bg-[radial-gradient(ellipse_at_top,_#eff6ff_0%,_#f6f8fc_38%,_#f6f8fc_100%)] text-slate-900 ${projector ? "projector-mode" : ""}`}>
      <header className="relative z-30 lg:sticky lg:top-0 border-b border-slate-200/80 bg-white/90 shadow-[0_2px_14px_rgba(15,23,42,0.045)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3.5 sm:px-8">
          <button
            onClick={() => navigate("overview")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="grid h-9 w-9 place-items-center rounded-xl border border-sky-300 bg-blue-50 text-blue-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-bold tracking-tight text-slate-900">RootRelay</div>
              <div className="text-[11px] text-slate-500">Evidence-gated incident response</div>
            </div>
          </button>

          <nav aria-label="Main navigation" className="order-last grid w-full grid-cols-4 items-center gap-1 sm:w-auto lg:order-none lg:flex rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 shadow-inner shadow-slate-200/40">
            {[
              { key: "overview", label: "Overview", icon: <Home className="h-4 w-4" /> },
              { key: "console", label: "Console", icon: <LayoutDashboard className="h-4 w-4" /> },
              { key: "guide", label: "Guide", icon: <BookOpen className="h-4 w-4" /> },
            ].map((item) => (
              <button
                key={item.key}
                onClick={() => navigate(item.key)}
                aria-current={activeNav === item.key ? "page" : undefined}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-1 py-2 text-sm font-medium transition-colors duration-150 sm:px-3 ${
                  activeNav === item.key
                    ? "bg-white text-blue-700 shadow-sm ring-1 ring-blue-100"
                    : "text-slate-600 hover:bg-white hover:text-slate-900"
                }`}
              >
                <span className="hidden sm:inline-flex" aria-hidden="true">{item.icon}</span>
                {item.label}
                {item.key === "console" && waiting > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 text-xs font-bold text-slate-950">
                    {waiting}
                  </span>
                )}
              </button>
            ))}

            <div
              className="relative"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMoreOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && moreOpen) {
                  event.currentTarget.querySelector("button")?.focus();
                  setMoreOpen(false);
                }
              }}
            >
              <button
                type="button"
                onClick={() => setMoreOpen(!moreOpen)}
                aria-expanded={moreOpen}
                aria-controls={moreOpen ? "more-navigation" : undefined}
                className={`w-full rounded-lg px-1 py-2 text-sm sm:px-3 font-medium ${
                  ["telemetry", "policy", "eval"].includes(activeNav)
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-white hover:text-slate-900"
                }`}
              >
                More ▾
              </button>
              {moreOpen && (
                <div id="more-navigation" className="absolute right-0 top-full z-50 sm:left-0 sm:right-auto mt-2 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  {[
                    { key: "telemetry", label: "Telemetry", icon: <Gauge className="h-4 w-4" /> },
                    { key: "policy", label: "Policy Gateway", icon: <Scale className="h-4 w-4" /> },
                    { key: "eval", label: "Evaluation", icon: <Cpu className="h-4 w-4" /> },
                  ].map((m) => (
                    <button
                      key={m.key}
                      onClick={() => navigate(m.key)}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-100"
                    >
                      {m.icon}
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </nav>

          <div className="flex w-full flex-wrap items-center gap-2 text-xs sm:ml-auto sm:w-auto">
            <AiBadge />

            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {(["fast", "realtime"] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => handlePace(mode)}
                  aria-pressed={pace === mode}
                  title={
                    mode === "fast"
                      ? "3s verification windows (quick demo)"
                      : "10s verification windows (per spec)"
                  }
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                    pace === mode ? "bg-slate-200 text-slate-900" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {mode === "fast" && <Zap className="h-3.5 w-3.5" />}
                  {mode === "fast" ? "Fast" : "Real-time"}
                </button>
              ))}
            </div>

            <button
              onClick={() => setProjector(!projector)}
              aria-label="Projector mode"
              aria-pressed={projector}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium ${
                projector
                  ? "border-blue-400 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Projector</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 lg:py-9">
        {(page === "overview" || page === "guide") && demoError && (
          <p role="alert" className="mb-5 break-words rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {demoError}
          </p>
        )}
        {page === "overview" && (
          <Overview
            liveMetrics={liveMetrics}
            latestIncident={incidents[0]}
            onStartDemo={startDemo}
            demoPending={busyScenario !== null}
            onNavigate={navigate}
          />
        )}
        {page === "console" && (
          <Console
            incidents={incidents}
            liveMetrics={liveMetrics}
            onSelectIncident={(id) => navigate(`incident:${id}`)}
            busyScenario={busyScenario}
            onRunScenario={handleRunScenario}
            onResetStack={handleResetStack}
            onRefresh={refreshAll}
            onCreateCustomIncident={async (payload) => {
              const result = await createCustomIncident(payload);
              await refreshAll();
              return result;
            }}
          />
        )}
        {page === "incident" && selectedId && (
          <IncidentDetail
            incidentId={selectedId}
            liveMetrics={liveMetrics}
            onBack={() => navigate("console")}
          />
        )}
        {page === "telemetry" && <Telemetry />}
        {page === "policy" && (
          <Policy incidents={incidents} onGoConsole={() => navigate("console")} />
        )}
        {page === "eval" && <Evaluation />}
        {page === "guide" && (
          <Guide
            onStartDemo={startDemo}
            demoPending={busyScenario !== null}
            onNavigate={navigate}
          />
        )}
      </main>
    </div>
  );
};

export default App;

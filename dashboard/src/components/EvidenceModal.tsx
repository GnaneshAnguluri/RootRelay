import React from "react";
import { ShieldAlert, X } from "lucide-react";
import type { EvidenceRecord } from "../types";

interface Props {
  evidence: EvidenceRecord | null;
  onClose: () => void;
}

export const EvidenceModal: React.FC<Props> = ({ evidence, onClose }) => {
  if (!evidence) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-bold px-2.5 py-1 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40">
              {evidence.id}
            </span>
            <span className="font-mono text-sm text-slate-200">{evidence.tool}</span>
            <span
              className={`text-xs px-2 py-0.5 rounded border font-semibold ${
                evidence.status === "ok"
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/30"
              }`}
            >
              {evidence.status}
            </span>
            {evidence.untrusted && (
              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40 font-semibold">
                <ShieldAlert className="w-3.5 h-3.5" />
                untrusted: true
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-100 p-1 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div>
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-1">Summary</div>
            <div className="text-sm text-slate-100 font-medium">{evidence.summary}</div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-slate-400 mb-1">Args</div>
              <pre className="font-mono text-slate-200 whitespace-pre-wrap break-all">
                {JSON.stringify(evidence.args, null, 2)}
              </pre>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
              <div className="text-slate-400 mb-1">Collected At</div>
              <div className="font-mono text-slate-200">{evidence.collected_at}</div>
            </div>
          </div>

          <div>
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-1">
              Computed Facts (Deterministic)
            </div>
            <pre className="rounded-lg bg-slate-950 border border-slate-800 p-3 font-mono text-xs text-emerald-300 overflow-x-auto max-h-48">
              {JSON.stringify(evidence.facts, null, 2)}
            </pre>
          </div>

          {evidence.excerpt && evidence.excerpt.length > 0 && (
            <div>
              <div className="text-xs uppercase tracking-wider text-slate-400 mb-1">
                Excerpt {evidence.untrusted ? "(Untrusted Data — Never Executed)" : ""}
              </div>
              <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 font-mono text-xs text-slate-300 space-y-1 max-h-48 overflow-y-auto">
                {evidence.excerpt.map((line, i) => (
                  <div key={i} className="break-all">
                    {line}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

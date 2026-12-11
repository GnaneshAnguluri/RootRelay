import type {
  EvidenceRecord,
  IncidentDetailData,
  IncidentSummary,
  LiveMetricsResponse,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) || "/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      msg = parsed.detail || text;
    } catch {
      // keep raw text
    }
    throw new Error(msg || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchIncidents(): Promise<IncidentSummary[]> {
  const data = await req<{ incidents: IncidentSummary[] }>("/incidents");
  return data.incidents;
}

export async function fetchIncidentDetail(id: string): Promise<IncidentDetailData> {
  return await req<IncidentDetailData>(`/incidents/${id}`);
}

export async function fetchEvidence(id: string): Promise<EvidenceRecord> {
  return await req<EvidenceRecord>(`/evidence/${id}`);
}

export async function runScenario(name: string): Promise<{ scenario: string; incident_id: string }> {
  return await req<{ scenario: string; incident_id: string }>(`/scenarios/${name}/run`, {
    method: "POST",
  });
}

export async function resetDemoStack(): Promise<{ reset: boolean }> {
  return await req<{ reset: boolean }>("/scenarios/reset", { method: "POST" });
}

export async function submitApproval(
  incidentId: string,
  payload: {
    proposal_id: string;
    decision: "approve" | "reject" | "override";
    approver: string;
    role: "viewer" | "oncall" | "admin";
    reason: string;
  }
): Promise<{ accepted: boolean }> {
  return await req<{ accepted: boolean }>(`/incidents/${incidentId}/approvals`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchLiveMetrics(): Promise<LiveMetricsResponse> {
  return await req<LiveMetricsResponse>("/metrics/live");
}

export async function fetchLatestEval(): Promise<{
  available: boolean;
  file?: string;
  data?: Record<string, unknown>;
  markdown?: string;
}> {
  return await req("/eval/latest");
}

export function getIncidentStreamUrl(incidentId: string): string {
  return `${API_BASE}/incidents/${incidentId}/stream`;
}

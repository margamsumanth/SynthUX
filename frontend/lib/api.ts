import type {
  ApiHealthResponse,
  DefectReport,
  Mission,
  PersonaId,
  ReplayStep,
} from "@/types/synthux";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof body === "object" && body !== null && "message" in body
        ? String((body as { message: unknown }).message)
        : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, body);
  }

  return body as T;
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function checkBackendHealth(): Promise<ApiHealthResponse> {
  return request<ApiHealthResponse>("/api/health");
}

export function createMission(payload: {
  targetUrl: string;
  personas: PersonaId[];
}): Promise<{ success: boolean; mission: Mission }> {
  return request<{ success: boolean; mission: Mission }>("/api/missions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listMissions(): Promise<{ success: boolean; missions: Mission[] }> {
  return request<{ success: boolean; missions: Mission[] }>("/api/missions");
}

export function getMission(
  id: string,
): Promise<{
  success: boolean;
  mission: Mission;
  steps: ReplayStep[];
  defects: DefectReport[];
}> {
  return request(`/api/missions/${encodeURIComponent(id)}`);
}

export function startMission(
  id: string,
): Promise<{ success: boolean; mission: Mission }> {
  return request(`/api/missions/${encodeURIComponent(id)}/start`, {
    method: "POST",
  });
}

export function stopMission(
  id: string,
): Promise<{ success: boolean; mission: Mission }> {
  return request(`/api/missions/${encodeURIComponent(id)}/stop`, {
    method: "POST",
  });
}

export function listDefects(): Promise<{
  success: boolean;
  defects: DefectReport[];
}> {
  return request<{ success: boolean; defects: DefectReport[] }>("/api/defects");
}

export interface GithubSyncResponse {
  success: boolean;
  mode: "mock" | "github";
  githubIssue: {
    issueNumber: number;
    issueUrl: string;
    prNumber?: number | null;
    prUrl?: string | null;
    syncStatus: string;
  };
  sourceMapping?: {
    candidateFiles: string[];
    method: string;
    disclaimer: string;
  };
}

export function createDefectGithubIssue(
  defectId: string,
): Promise<GithubSyncResponse> {
  return request<GithubSyncResponse>(
    `/api/defects/${encodeURIComponent(defectId)}/github-issue`,
    { method: "POST" },
  );
}

export function proposeSelfHealingPR(
  defectId: string,
): Promise<GithubSyncResponse> {
  return request<GithubSyncResponse>(
    `/api/defects/${encodeURIComponent(defectId)}/self-heal`,
    { method: "POST" },
  );
}

export type PersonaId =
  | "first_time_visitor"
  | "accessibility_user"
  | "mobile_user"
  | "ecommerce_customer"
  | "experienced_user";

export type MissionStatus =
  | "pending"
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "stopped";

export type AgentStatus = "idle" | "running" | "completed" | "failed" | "stopped";

export type DefectSeverity = "low" | "medium" | "high" | "critical";

export interface AgentSummary {
  id: string;
  missionId: string;
  persona: PersonaId;
  personaLabel: string;
  status: AgentStatus;
  currentUrl: string;
  stepCount: number;
  latestScreenshotUrl?: string;
}

export interface ReplayStep {
  stepNumber: number;
  timestamp: string;
  agentId: string;
  personaLabel: string;
  url: string;
  action: string;
  thought: string;
  screenshotUrl?: string;
}

export interface DefectReport {
  id: string;
  missionId: string;
  agentId?: string;
  title: string;
  description: string;
  severity: DefectSeverity;
  category: "visual" | "accessibility" | "functional" | "ux";
  pageUrl: string;
  personaLabel: string;
  screenshotUrl?: string;
  githubIssueUrl?: string;
  githubPrUrl?: string;
  createdAt: string;
}

export interface Mission {
  id: string;
  targetUrl: string;
  status: MissionStatus;
  personas: PersonaId[];
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  agents: AgentSummary[];
  defectsCount: number;
  stepsCount: number;
}

export const PERSONA_LABELS: Record<PersonaId, string> = {
  first_time_visitor: "First-Time Visitor",
  accessibility_user: "Accessibility User",
  mobile_user: "Mobile User",
  ecommerce_customer: "E-Commerce Customer",
  experienced_user: "Experienced User",
};

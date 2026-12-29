export type PersonaId =
  | "first_time_visitor"
  | "accessibility_user"
  | "mobile_user"
  | "ecommerce_customer"
  | "experienced_user";

export interface PersonaDefinition {
  id: PersonaId;
  label: string;
  description: string;
  viewport: string;
}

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

export interface TelemetryEvent {
  id: string;
  timestamp: string;
  type:
    | "connection"
    | "mission_started"
    | "agent_started"
    | "agent_action"
    | "screenshot_updated"
    | "defect_detected"
    | "mission_completed"
    | "error";
  missionId?: string;
  agentId?: string;
  label: string;
  message: string;
  currentUrl?: string;
  screenshotUrl?: string;
}

export interface ApiHealthResponse {
  status: string;
  service: string;
  timestamp: string;
}

export const AVAILABLE_PERSONAS: PersonaDefinition[] = [
  {
    id: "first_time_visitor",
    label: "First-Time Visitor",
    description: "Evaluates clarity, onboarding, navigation, and primary CTAs.",
    viewport: "1280×800",
  },
  {
    id: "accessibility_user",
    label: "Accessibility User",
    description: "Audits contrast, labels, focus states, and alt text.",
    viewport: "1280×800",
  },
  {
    id: "mobile_user",
    label: "Mobile User",
    description: "Tests responsive layout, touch targets, and horizontal overflow.",
    viewport: "390×844",
  },
  {
    id: "ecommerce_customer",
    label: "E-Commerce Customer",
    description: "Explores product discovery, pricing clarity, and cart flows.",
    viewport: "1440×900",
  },
  {
    id: "experienced_user",
    label: "Experienced User",
    description: "Tests fast workflows, shortcuts, edge cases, and form validation.",
    viewport: "1440×900",
  },
];

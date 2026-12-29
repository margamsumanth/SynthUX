import { prisma } from "../lib/prisma.js";
import { getArtifactReadUrl } from "./s3.service.js";
import {
  PERSONA_LABELS,
  type AgentStatus,
  type AgentSummary,
  type DefectReport,
  type DefectSeverity,
  type Mission,
  type MissionStatus,
  type PersonaId,
  type ReplayStep,
} from "../types/synthux.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

function mapAgent(agent: {
  id: string;
  missionId: string;
  persona: string;
  personaLabel: string;
  status: string;
  currentUrl: string;
  stepCount: number;
}): AgentSummary {
  return {
    id: agent.id,
    missionId: agent.missionId,
    persona: agent.persona as PersonaId,
    personaLabel: agent.personaLabel,
    status: agent.status as AgentStatus,
    currentUrl: agent.currentUrl,
    stepCount: agent.stepCount,
  };
}

function mapMission(mission: {
  id: string;
  targetUrl: string;
  status: string;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  agents: Array<{
    id: string;
    missionId: string;
    persona: string;
    personaLabel: string;
    status: string;
    currentUrl: string;
    stepCount: number;
  }>;
  _count?: { defects: number };
}): Mission {
  const mappedAgents = mission.agents.map(mapAgent);
  const stepsCount = mappedAgents.reduce(
    (total, agent) => total + agent.stepCount,
    0,
  );

  const dto: Mission = {
    id: mission.id,
    targetUrl: mission.targetUrl,
    status: mission.status as MissionStatus,
    personas: mappedAgents.map((a) => a.persona),
    createdAt: mission.createdAt.toISOString(),
    agents: mappedAgents,
    defectsCount: mission._count?.defects ?? 0,
    stepsCount,
  };

  if (mission.startedAt) {
    dto.startedAt = mission.startedAt.toISOString();
  }
  if (mission.completedAt) {
    dto.completedAt = mission.completedAt.toISOString();
  }

  return dto;
}

function mapDefect(defect: {
  id: string;
  missionId: string;
  agentId: string | null;
  title: string;
  description: string;
  severity: string;
  category: string;
  pageUrl: string;
  createdAt: Date;
  agent: { personaLabel: string } | null;
  githubIssue: { issueUrl: string; prUrl: string | null } | null;
}): DefectReport {
  const dto: DefectReport = {
    id: defect.id,
    missionId: defect.missionId,
    title: defect.title,
    description: defect.description,
    severity: defect.severity as DefectSeverity,
    category: defect.category as DefectReport["category"],
    pageUrl: defect.pageUrl,
    personaLabel: defect.agent?.personaLabel ?? "System",
    createdAt: defect.createdAt.toISOString(),
  };

  if (defect.agentId) dto.agentId = defect.agentId;
  if (defect.githubIssue?.issueUrl) {
    dto.githubIssueUrl = defect.githubIssue.issueUrl;
  }
  if (defect.githubIssue?.prUrl) {
    dto.githubPrUrl = defect.githubIssue.prUrl;
  }

  return dto;
}

export async function createMissionRecord(
  targetUrl: string,
  personas: PersonaId[],
): Promise<Mission> {
  const created = await prisma.mission.create({
    data: {
      targetUrl,
      status: "pending",
      agents: {
        create: personas.map((persona) => ({
          persona,
          personaLabel: PERSONA_LABELS[persona],
          status: "idle",
          currentUrl: targetUrl,
          stepCount: 0,
        })),
      },
    },
    include: {
      agents: true,
      _count: { select: { defects: true } },
    },
  });

  return mapMission(created);
}

export async function listMissionRecords(): Promise<Mission[]> {
  const rows = await prisma.mission.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      agents: true,
      _count: { select: { defects: true } },
    },
  });

  return rows.map(mapMission);
}

export async function getMissionDetails(id: string): Promise<{
  mission: Mission;
  steps: ReplayStep[];
  defects: DefectReport[];
} | null> {
  if (!isValidUuid(id)) return null;

  const row = await prisma.mission.findUnique({
    where: { id },
    include: {
      agents: true,
      defects: {
        include: { agent: true, githubIssue: true },
        orderBy: { createdAt: "desc" },
      },
      telemetry: {
        include: { agent: true },
        orderBy: { createdAt: "asc" },
      },
      screenshots: {
        orderBy: { stepNumber: "asc" },
      },
      _count: { select: { defects: true } },
    },
  });

  if (!row) return null;

  const screenshotUrls = await Promise.all(
    row.screenshots.map((shot) => getArtifactReadUrl(shot.s3Key)),
  );

  const steps: ReplayStep[] = row.telemetry.map((entry, idx) => {
    const shot = row.screenshots[idx];
    const shotUrl = screenshotUrls[idx];
    const step: ReplayStep = {
      stepNumber: idx + 1,
      timestamp: entry.createdAt.toISOString(),
      agentId: entry.agentId ?? "system",
      personaLabel: entry.agent?.personaLabel ?? "System",
      url: shot?.pageUrl ?? row.targetUrl,
      action: entry.eventType,
      thought: entry.message,
    };
    if (shotUrl) step.screenshotUrl = shotUrl;
    return step;
  });

  return {
    mission: mapMission(row),
    steps,
    defects: row.defects.map(mapDefect),
  };
}

export async function startMissionRecord(id: string): Promise<Mission | null> {
  if (!isValidUuid(id)) return null;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.mission.findUnique({ where: { id } });
    if (!existing) return null;

    await tx.mission.update({
      where: { id },
      data: {
        status: "running",
        startedAt: new Date(),
      },
    });

    await tx.agent.updateMany({
      where: { missionId: id },
      data: { status: "running" },
    });

    await tx.telemetry.create({
      data: {
        missionId: id,
        eventType: "mission_started",
        message: `Mission ${id} started against ${existing.targetUrl}`,
      },
    });

    const updated = await tx.mission.findUniqueOrThrow({
      where: { id },
      include: {
        agents: true,
        _count: { select: { defects: true } },
      },
    });

    return mapMission(updated);
  });
}

export async function stopMissionRecord(id: string): Promise<Mission | null> {
  if (!isValidUuid(id)) return null;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.mission.findUnique({ where: { id } });
    if (!existing) return null;

    await tx.mission.update({
      where: { id },
      data: {
        status: "stopped",
        completedAt: new Date(),
      },
    });

    await tx.agent.updateMany({
      where: { missionId: id, status: "running" },
      data: { status: "stopped" },
    });

    await tx.telemetry.create({
      data: {
        missionId: id,
        eventType: "mission_stopped",
        message: `Mission ${id} stopped by user`,
      },
    });

    const updated = await tx.mission.findUniqueOrThrow({
      where: { id },
      include: {
        agents: true,
        _count: { select: { defects: true } },
      },
    });

    return mapMission(updated);
  });
}

export async function getAgentDetails(id: string): Promise<{
  agent: AgentSummary;
  steps: ReplayStep[];
} | null> {
  if (!isValidUuid(id)) return null;

  const agent = await prisma.agent.findUnique({
    where: { id },
    include: {
      telemetry: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!agent) return null;

  const steps: ReplayStep[] = agent.telemetry.map((entry, idx) => ({
    stepNumber: idx + 1,
    timestamp: entry.createdAt.toISOString(),
    agentId: agent.id,
    personaLabel: agent.personaLabel,
    url: agent.currentUrl,
    action: entry.eventType,
    thought: entry.message,
  }));

  return {
    agent: mapAgent(agent),
    steps,
  };
}

export async function listDefectRecords(filters?: {
  missionId?: string;
  severity?: string;
}): Promise<DefectReport[]> {
  if (filters?.missionId && !isValidUuid(filters.missionId)) {
    return [];
  }

  const rows = await prisma.defect.findMany({
    where: {
      ...(filters?.missionId ? { missionId: filters.missionId } : {}),
      ...(filters?.severity ? { severity: filters.severity } : {}),
    },
    include: {
      agent: true,
      githubIssue: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(mapDefect);
}

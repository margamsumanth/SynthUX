import type { Request, Response } from "express";
import { z } from "zod";
import { abortMissionRun, runMissionAgents } from "../agents/ux-agent.js";
import {
  createMissionRecord,
  getMissionDetails,
  listMissionRecords,
  startMissionRecord,
  stopMissionRecord,
} from "../services/mission.service.js";
import { broadcastTelemetry } from "../services/websocket.service.js";
import type { PersonaId } from "../types/synthux.js";
import { AppError } from "../utils/errors.js";

const personaEnum = z.enum([
  "first_time_visitor",
  "accessibility_user",
  "mobile_user",
  "ecommerce_customer",
  "experienced_user",
]);

const createMissionSchema = z.object({
  targetUrl: z
    .url()
    .refine((value) => {
      const parsed = new URL(value);
      const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
      const isMetadataIp = parsed.hostname === "169.254.169.254";
      return isHttp && !isMetadataIp;
    }, "Only http:// or https:// public/authorized URLs are allowed"),
  personas: z
    .array(personaEnum)
    .min(1, "Select at least one persona")
    .default(["first_time_visitor"]),
});

function requireParam(value: string | string[] | undefined, name: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new AppError(`Missing route parameter: ${name}`, 400, "INVALID_PARAM");
  }
  return value;
}

export async function createMission(req: Request, res: Response): Promise<void> {
  const { targetUrl, personas } = createMissionSchema.parse(req.body);
  const mission = await createMissionRecord(targetUrl, personas as PersonaId[]);

  res.status(201).json({
    success: true,
    mission,
  });
}

export async function listMissions(_req: Request, res: Response): Promise<void> {
  const missions = await listMissionRecords();
  res.json({
    success: true,
    missions,
  });
}

export async function getMissionById(req: Request, res: Response): Promise<void> {
  const id = requireParam(req.params.id, "id");
  const details = await getMissionDetails(id);

  if (!details) {
    throw new AppError(`Mission "${id}" not found`, 404, "MISSION_NOT_FOUND");
  }

  res.json({
    success: true,
    ...details,
  });
}

export async function startMission(req: Request, res: Response): Promise<void> {
  const id = requireParam(req.params.id, "id");
  const existing = await getMissionDetails(id);

  if (!existing) {
    throw new AppError(`Mission "${id}" not found`, 404, "MISSION_NOT_FOUND");
  }

  if (existing.mission.status === "running") {
    throw new AppError(
      `Mission "${id}" is already running`,
      409,
      "MISSION_ALREADY_RUNNING",
    );
  }

  const mission = await startMissionRecord(id);
  if (!mission) {
    throw new AppError(`Mission "${id}" not found`, 404, "MISSION_NOT_FOUND");
  }

  void runMissionAgents(mission.id);

  res.json({
    success: true,
    mission,
  });
}

export async function stopMission(req: Request, res: Response): Promise<void> {
  const id = requireParam(req.params.id, "id");
  abortMissionRun(id);
  const mission = await stopMissionRecord(id);

  if (!mission) {
    throw new AppError(`Mission "${id}" not found`, 404, "MISSION_NOT_FOUND");
  }

  broadcastTelemetry({
    type: "mission_completed",
    missionId: mission.id,
    label: "Mission",
    message: `Mission ${mission.id} stopped by user`,
    currentUrl: mission.targetUrl,
  });

  res.json({
    success: true,
    mission,
  });
}

export async function getMissionResults(
  req: Request,
  res: Response,
): Promise<void> {
  const id = requireParam(req.params.id, "id");
  const details = await getMissionDetails(id);

  if (!details) {
    throw new AppError(`Mission "${id}" not found`, 404, "MISSION_NOT_FOUND");
  }

  res.json({
    success: true,
    missionId: details.mission.id,
    status: details.mission.status,
    summary: {
      targetUrl: details.mission.targetUrl,
      agentsCount: details.mission.agents.length,
      stepsCount: details.steps.length,
      defectsCount: details.defects.length,
    },
    steps: details.steps,
    defects: details.defects,
  });
}

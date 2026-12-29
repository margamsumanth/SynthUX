import type { Request, Response } from "express";
import {
  createGitHubIssueForDefect,
  proposeSelfHealingPRForDefect,
} from "../services/github.service.js";
import { listDefectRecords } from "../services/mission.service.js";
import { AppError } from "../utils/errors.js";

function requireDefectId(req: Request): string {
  const id = req.params.id;
  if (typeof id !== "string" || id.trim().length === 0) {
    throw new AppError("Missing route parameter: id", 400, "INVALID_PARAM");
  }
  return id;
}

export async function listDefects(req: Request, res: Response): Promise<void> {
  const missionId =
    typeof req.query.missionId === "string" ? req.query.missionId : undefined;
  const severity =
    typeof req.query.severity === "string" ? req.query.severity : undefined;

  const filters: { missionId?: string; severity?: string } = {};
  if (missionId) filters.missionId = missionId;
  if (severity) filters.severity = severity;

  const defects = await listDefectRecords(filters);

  res.json({
    success: true,
    defects,
  });
}

export async function createDefectGithubIssue(
  req: Request,
  res: Response,
): Promise<void> {
  const id = requireDefectId(req);
  const result = await createGitHubIssueForDefect(id);

  res.status(result.alreadyExisted ? 200 : 201).json({
    success: true,
    ...result,
  });
}

export async function triggerSelfHealingPr(
  req: Request,
  res: Response,
): Promise<void> {
  const id = requireDefectId(req);
  const result = await proposeSelfHealingPRForDefect(id);

  res.status(result.alreadyExisted ? 200 : 201).json({
    success: true,
    ...result,
  });
}

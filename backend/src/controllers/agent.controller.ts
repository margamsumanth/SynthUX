import type { Request, Response } from "express";
import { getAgentDetails } from "../services/mission.service.js";
import { AppError } from "../utils/errors.js";

export async function getAgentById(req: Request, res: Response): Promise<void> {
  const id = req.params.id;
  if (typeof id !== "string" || id.trim().length === 0) {
    throw new AppError("Missing route parameter: id", 400, "INVALID_PARAM");
  }

  const details = await getAgentDetails(id);
  if (!details) {
    throw new AppError(`Agent "${id}" not found`, 404, "AGENT_NOT_FOUND");
  }

  res.json({
    success: true,
    ...details,
  });
}

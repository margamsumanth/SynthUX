import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { isValidUuid } from "../services/mission.service.js";
import {
  buildMissionArtifactKey,
  getArtifactReadUrl,
  readLocalArtifact,
  uploadArtifact,
} from "../services/s3.service.js";
import { AppError } from "../utils/errors.js";

// Valid 1x1 transparent PNG bytes so Phase 6 test uploads produce a real viewable image
const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const testUploadSchema = z.object({
  missionId: z.string().optional(),
  pageUrl: z.url().default("https://example.com"),
  stepNumber: z.coerce.number().int().min(1).default(1),
});

export async function testUploadArtifact(
  req: Request,
  res: Response,
): Promise<void> {
  const { missionId, pageUrl, stepNumber } = testUploadSchema.parse(req.body);
  const effectiveMissionId = missionId ?? `test_${Date.now()}`;
  const key = buildMissionArtifactKey(
    effectiveMissionId,
    "screenshots",
    `step-${stepNumber}-${Date.now()}.png`,
  );

  const uploaded = await uploadArtifact({
    key,
    body: Buffer.from(SAMPLE_PNG_BASE64, "base64"),
    contentType: "image/png",
  });

  if (missionId && isValidUuid(missionId)) {
    const mission = await prisma.mission.findUnique({
      where: { id: missionId },
    });
    if (mission) {
      await prisma.screenshot.create({
        data: {
          missionId,
          stepNumber,
          pageUrl,
          s3Bucket: uploaded.bucket,
          s3Key: uploaded.key,
        },
      });
    }
  }

  const readUrl = await getArtifactReadUrl(uploaded.key, 900);

  res.status(201).json({
    success: true,
    artifact: {
      ...uploaded,
      readUrl,
      expiresInSeconds: 900,
    },
  });
}

export async function presignArtifact(
  req: Request,
  res: Response,
): Promise<void> {
  const key = req.query.key;
  if (typeof key !== "string" || key.trim().length === 0) {
    throw new AppError("Missing query parameter: key", 400, "INVALID_PARAM");
  }

  const readUrl = await getArtifactReadUrl(key, 900);
  res.json({
    success: true,
    key,
    readUrl,
    expiresInSeconds: 900,
  });
}

export async function serveLocalArtifact(
  req: Request,
  res: Response,
): Promise<void> {
  const key = req.query.key;
  if (typeof key !== "string" || key.trim().length === 0) {
    throw new AppError("Missing query parameter: key", 400, "INVALID_PARAM");
  }

  const { buffer, contentType } = await readLocalArtifact(key);
  res.setHeader("Content-Type", contentType);
  res.send(buffer);
}

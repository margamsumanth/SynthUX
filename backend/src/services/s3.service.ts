import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_STORAGE_ROOT = path.resolve(__dirname, "../../.local-storage");

let s3Client: S3Client | null = null;

function getS3Client(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      region: env.AWS_REGION,
      ...(env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
        ? {
            credentials: {
              accessKeyId: env.AWS_ACCESS_KEY_ID,
              secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
            },
          }
        : {}),
    });
  }
  return s3Client;
}

function sanitizeKey(rawKey: string): string {
  const normalized = rawKey.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!normalized || normalized.includes("..")) {
    throw new AppError("Invalid storage object key", 400, "INVALID_OBJECT_KEY");
  }
  return normalized;
}

export interface UploadArtifactInput {
  key: string;
  body: Buffer | string;
  contentType: string;
}

export interface UploadArtifactResult {
  storageMode: "local" | "s3";
  bucket: string;
  key: string;
}

export async function uploadArtifact(
  input: UploadArtifactInput,
): Promise<UploadArtifactResult> {
  const safeKey = sanitizeKey(input.key);

  if (env.STORAGE_MODE === "s3") {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: env.AWS_S3_BUCKET,
        Key: safeKey,
        Body: input.body,
        ContentType: input.contentType,
        ServerSideEncryption: "AES256",
      }),
    );

    return {
      storageMode: "s3",
      bucket: env.AWS_S3_BUCKET,
      key: safeKey,
    };
  }

  const targetPath = path.resolve(LOCAL_STORAGE_ROOT, safeKey);
  if (!targetPath.startsWith(LOCAL_STORAGE_ROOT + path.sep)) {
    throw new AppError("Invalid storage path", 400, "INVALID_OBJECT_KEY");
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, input.body);

  return {
    storageMode: "local",
    bucket: "local-dev-storage",
    key: safeKey,
  };
}

export async function getArtifactReadUrl(
  rawKey: string,
  expiresInSeconds = 900,
): Promise<string> {
  const safeKey = sanitizeKey(rawKey);

  if (env.STORAGE_MODE === "s3") {
    const client = getS3Client();
    return getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: env.AWS_S3_BUCKET,
        Key: safeKey,
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  return `${env.PUBLIC_API_URL}/api/artifacts/file?key=${encodeURIComponent(safeKey)}`;
}

export async function readLocalArtifact(rawKey: string): Promise<{
  buffer: Buffer;
  contentType: string;
}> {
  if (env.STORAGE_MODE !== "local") {
    throw new AppError(
      "Local artifact serving is disabled in S3 mode",
      403,
      "LOCAL_STORAGE_DISABLED",
    );
  }

  const safeKey = sanitizeKey(rawKey);
  const targetPath = path.resolve(LOCAL_STORAGE_ROOT, safeKey);
  if (!targetPath.startsWith(LOCAL_STORAGE_ROOT + path.sep)) {
    throw new AppError("Invalid storage path", 400, "INVALID_OBJECT_KEY");
  }

  try {
    const buffer = await fs.readFile(targetPath);
    const ext = path.extname(safeKey).toLowerCase();
    const contentType =
      ext === ".png"
        ? "image/png"
        : ext === ".jpg" || ext === ".jpeg"
          ? "image/jpeg"
          : ext === ".json"
            ? "application/json"
            : ext === ".html"
              ? "text/html"
              : "application/octet-stream";

    return { buffer, contentType };
  } catch {
    throw new AppError("Artifact not found", 404, "ARTIFACT_NOT_FOUND");
  }
}

export function buildMissionArtifactKey(
  missionId: string,
  folder: "screenshots" | "snapshots" | "replays" | "reports",
  filename: string,
): string {
  return `missions/${missionId}/${folder}/${filename}`;
}

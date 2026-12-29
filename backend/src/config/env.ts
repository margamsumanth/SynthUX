import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const envSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    CORS_ORIGIN: z.string().default("http://localhost:3000"),
    PUBLIC_API_URL: z.string().default("http://localhost:4000"),
    DATABASE_URL: z
      .string()
      .min(1, "DATABASE_URL is required")
      .default(
        "postgresql://synthux_user:synthux_dev_password@localhost:5432/synthux?schema=public",
      ),
    STORAGE_MODE: z.enum(["local", "s3"]).default("local"),
    AWS_REGION: z.string().default("us-east-1"),
    AWS_S3_BUCKET: z.string().default("synthux-artifacts-dev"),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),
    AI_MODE: z.enum(["mock", "openai"]).default("mock"),
    OPENAI_VISION_MODEL: z.string().default("gpt-4o"),
    OPENAI_API_KEY: z.string().optional(),
    GITHUB_MODE: z.enum(["mock", "github"]).default("mock"),
    GITHUB_TOKEN: z.string().optional(),
    GITHUB_OWNER: z.string().optional(),
    GITHUB_REPO: z.string().optional(),
    GITHUB_BASE_BRANCH: z.string().default("main"),
  })
  .superRefine((data, ctx) => {
    if (data.STORAGE_MODE === "s3") {
      if (!data.AWS_S3_BUCKET) {
        ctx.addIssue({
          code: "custom",
          path: ["AWS_S3_BUCKET"],
          message: "AWS_S3_BUCKET is required when STORAGE_MODE=s3",
        });
      }
      if (!data.AWS_ACCESS_KEY_ID || !data.AWS_SECRET_ACCESS_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["AWS_ACCESS_KEY_ID"],
          message:
            "AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are required when STORAGE_MODE=s3",
        });
      }
    }
    if (data.AI_MODE === "openai" && !data.OPENAI_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["OPENAI_API_KEY"],
        message: "OPENAI_API_KEY is required when AI_MODE=openai",
      });
    }
    if (
      data.GITHUB_MODE === "github" &&
      (!data.GITHUB_TOKEN || !data.GITHUB_OWNER || !data.GITHUB_REPO)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["GITHUB_TOKEN"],
        message:
          "GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO are required when GITHUB_MODE=github",
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten());
  process.exit(1);
}

export const env = parsed.data;

import cors from "cors";
import express from "express";
import http from "http";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestLogger } from "./middleware/requestLogger.js";
import agentRoutes from "./routes/agents.js";
import artifactRoutes from "./routes/artifacts.js";
import defectRoutes from "./routes/defects.js";
import missionRoutes from "./routes/mission.js";
import { closeBrowser } from "./services/playwright.service.js";
import { initWebSocketServer } from "./services/websocket.service.js";

const app = express();

app.use(
  cors({
    origin: env.CORS_ORIGIN,
  }),
);
app.use(express.json());
app.use(requestLogger);

app.get("/", (_req, res) => {
  res.json({
    name: "SynthUX Backend",
    status: "online",
    version: "1.0.0",
  });
});

app.get("/api/health", async (_req, res) => {
  let database: "connected" | "disconnected" = "disconnected";
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = "connected";
  } catch {
    database = "disconnected";
  }

  res.json({
    status: "ok",
    service: "synthux-api",
    database,
    storageMode: env.STORAGE_MODE,
    aiMode: env.AI_MODE,
    visionModel: env.OPENAI_VISION_MODEL,
    githubMode: env.GITHUB_MODE,
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/missions", missionRoutes);
app.use("/api/agents", agentRoutes);
app.use("/api/defects", defectRoutes);
app.use("/api/artifacts", artifactRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const server = http.createServer(app);
initWebSocketServer(server);

server.listen(env.PORT, () => {
  console.log("");
  console.log("========================================");
  console.log("       SynthUX Backend Online");
  console.log("========================================");
  console.log(`API:       http://localhost:${env.PORT}`);
  console.log(`Health:    http://localhost:${env.PORT}/api/health`);
  console.log(`WebSocket: ws://localhost:${env.PORT}`);
  console.log("========================================");
});

const shutdown = async () => {
  await closeBrowser().catch(() => {});
  await prisma.$disconnect().catch(() => {});
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

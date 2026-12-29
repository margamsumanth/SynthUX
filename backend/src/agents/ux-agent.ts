import type { BrowserContext } from "playwright";
import { prisma } from "../lib/prisma.js";
import {
  attachRuntimeListeners,
  capturePageScreenshot,
  createIsolatedContext,
  executeVisionAction,
  inspectVisiblePage,
  type RuntimeIssue,
} from "../services/playwright.service.js";
import {
  buildMissionArtifactKey,
  getArtifactReadUrl,
  uploadArtifact,
} from "../services/s3.service.js";
import { analyzePageWithVision } from "../services/vision.service.js";
import { broadcastTelemetry } from "../services/websocket.service.js";
import type { PersonaId } from "../types/synthux.js";

const MAX_CONCURRENT_AGENTS = 3;
const MAX_STEPS_PER_AGENT = 4;
const activeMissionRuns = new Map<string, AbortController>();

export function abortMissionRun(missionId: string): boolean {
  const controller = activeMissionRuns.get(missionId);
  if (!controller) return false;
  controller.abort();
  return true;
}

export function isMissionRunningInMemory(missionId: string): boolean {
  return activeMissionRuns.has(missionId);
}

async function recordTelemetryAndBroadcast(params: {
  missionId: string;
  agentId?: string;
  label: string;
  eventType:
    | "mission_started"
    | "agent_started"
    | "agent_action"
    | "screenshot_updated"
    | "defect_detected"
    | "mission_completed"
    | "error";
  message: string;
  currentUrl?: string;
  screenshotUrl?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await prisma.telemetry.create({
    data: {
      missionId: params.missionId,
      ...(params.agentId ? { agentId: params.agentId } : {}),
      eventType: params.eventType,
      message: params.message,
      ...(params.metadata ? { metadata: params.metadata as object } : {}),
    },
  });

  broadcastTelemetry({
    type: params.eventType,
    missionId: params.missionId,
    ...(params.agentId ? { agentId: params.agentId } : {}),
    label: params.label,
    message: params.message,
    ...(params.currentUrl ? { currentUrl: params.currentUrl } : {}),
    ...(params.screenshotUrl ? { screenshotUrl: params.screenshotUrl } : {}),
  });
}

async function recordDefectIfNew(params: {
  missionId: string;
  agentId: string;
  personaLabel: string;
  title: string;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  category: "visual" | "accessibility" | "functional" | "ux";
  pageUrl: string;
}): Promise<void> {
  const existing = await prisma.defect.findFirst({
    where: {
      missionId: params.missionId,
      title: params.title,
      pageUrl: params.pageUrl,
    },
  });
  if (existing) return;

  await prisma.defect.create({
    data: {
      missionId: params.missionId,
      agentId: params.agentId,
      title: params.title,
      description: params.description,
      severity: params.severity,
      category: params.category,
      pageUrl: params.pageUrl,
    },
  });

  await recordTelemetryAndBroadcast({
    missionId: params.missionId,
    agentId: params.agentId,
    label: `${params.personaLabel} • Defect`,
    eventType: "defect_detected",
    message: `[${params.severity.toUpperCase()}] ${params.title}`,
    currentUrl: params.pageUrl,
  });
}

async function saveStepScreenshot(params: {
  missionId: string;
  agentId: string;
  sessionId: string;
  personaLabel: string;
  stepNumber: number;
  pageUrl: string;
  pngBuffer: Buffer;
  actionSummary: string;
}): Promise<string> {
  const key = buildMissionArtifactKey(
    params.missionId,
    "screenshots",
    `${params.agentId}-step-${params.stepNumber}-${Date.now()}.png`,
  );

  const uploaded = await uploadArtifact({
    key,
    body: params.pngBuffer,
    contentType: "image/png",
  });

  await prisma.screenshot.create({
    data: {
      missionId: params.missionId,
      sessionId: params.sessionId,
      stepNumber: params.stepNumber,
      pageUrl: params.pageUrl,
      s3Bucket: uploaded.bucket,
      s3Key: uploaded.key,
    },
  });

  const readUrl = await getArtifactReadUrl(uploaded.key, 900);

  await prisma.agent.update({
    where: { id: params.agentId },
    data: {
      currentUrl: params.pageUrl,
      stepCount: params.stepNumber,
    },
  });

  await recordTelemetryAndBroadcast({
    missionId: params.missionId,
    agentId: params.agentId,
    label: params.personaLabel,
    eventType: "screenshot_updated",
    message: `Step ${params.stepNumber}: ${params.actionSummary}`,
    currentUrl: params.pageUrl,
    screenshotUrl: readUrl,
  });

  return readUrl;
}

async function runSingleAgent(params: {
  missionId: string;
  targetUrl: string;
  agent: {
    id: string;
    persona: string;
    personaLabel: string;
  };
  signal: AbortSignal;
}): Promise<"completed" | "stopped" | "failed"> {
  const { missionId, targetUrl, agent, signal } = params;
  let context: BrowserContext | null = null;
  let sessionId: string | null = null;
  let stepCount = 0;

  try {
    const isolated = await createIsolatedContext(agent.persona as PersonaId);
    context = isolated.context;
    const page = isolated.page;

    const session = await prisma.agentSession.create({
      data: {
        agentId: agent.id,
        viewportWidth: isolated.viewport.width,
        viewportHeight: isolated.viewport.height,
        browserName: "chromium",
      },
    });
    sessionId = session.id;

    const runtimeIssues: RuntimeIssue[] = [];
    attachRuntimeListeners(page, runtimeIssues);

    await recordTelemetryAndBroadcast({
      missionId,
      agentId: agent.id,
      label: agent.personaLabel,
      eventType: "agent_started",
      message: `Launched headless Chromium (${isolated.viewport.width}x${isolated.viewport.height}) -> ${targetUrl}`,
      currentUrl: targetUrl,
    });

    if (signal.aborted) return "stopped";

    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 20_000 });
    await page.waitForTimeout(500);

    const actionHistory: string[] = [];
    let lastActionSummary = `Loaded "${(await page.title()) || page.url()}"`;

    // ReAct Loop: Capture Screenshot -> Analyze via Vision AI -> Validate JSON (Zod) -> Act safely
    for (let step = 1; step <= MAX_STEPS_PER_AGENT; step++) {
      if (signal.aborted) return "stopped";

      stepCount = step;
      const pngBuffer = await capturePageScreenshot(page);
      await saveStepScreenshot({
        missionId,
        agentId: agent.id,
        sessionId,
        personaLabel: agent.personaLabel,
        stepNumber: stepCount,
        pageUrl: page.url(),
        pngBuffer,
        actionSummary: lastActionSummary,
      });

      const inspection = await inspectVisiblePage(page);

      // Deterministic DOM & accessibility guardrails alongside Vision AI
      if (inspection.hasHorizontalOverflow) {
        await recordDefectIfNew({
          missionId,
          agentId: agent.id,
          personaLabel: agent.personaLabel,
          title: "Horizontal viewport overflow detected",
          description: `Page content exceeds viewport width on ${agent.personaLabel}, causing horizontal scrolling.`,
          severity: agent.persona === "mobile_user" ? "high" : "medium",
          category: "visual",
          pageUrl: inspection.url,
        });
      }

      if (inspection.missingAltImagesCount > 0) {
        await recordDefectIfNew({
          missionId,
          agentId: agent.id,
          personaLabel: agent.personaLabel,
          title: "Images missing descriptive alt text",
          description: `Detected ${inspection.missingAltImagesCount} <img> element(s) without non-empty alt attributes.`,
          severity: "medium",
          category: "accessibility",
          pageUrl: inspection.url,
        });
      }

      const aiResult = await analyzePageWithVision({
        persona: agent.persona as PersonaId,
        screenshotBuffer: pngBuffer,
        stepNumber: step,
        maxSteps: MAX_STEPS_PER_AGENT,
        inspection,
        actionHistory,
      });

      const { decision } = aiResult;

      await recordTelemetryAndBroadcast({
        missionId,
        agentId: agent.id,
        label: `${agent.personaLabel} • AI (${aiResult.mode})`,
        eventType: "agent_action",
        message: `${decision.observation} | Next: ${decision.nextAction.type} (${decision.nextAction.reason})`,
        currentUrl: inspection.url,
        metadata: {
          mode: aiResult.mode,
          model: aiResult.model,
          usage: aiResult.usage ?? null,
          nextAction: decision.nextAction,
        },
      });

      for (const defect of decision.defects) {
        await recordDefectIfNew({
          missionId,
          agentId: agent.id,
          personaLabel: agent.personaLabel,
          title: defect.title,
          description: defect.description,
          severity: defect.severity,
          category: defect.category,
          pageUrl: inspection.url,
        });
      }

      if (decision.nextAction.type === "done" || step >= MAX_STEPS_PER_AGENT) {
        break;
      }

      const outcome = await executeVisionAction(
        page,
        decision.nextAction,
        inspection.interactiveElements,
      );
      actionHistory.push(`${decision.nextAction.type}:${outcome}`);
      lastActionSummary = outcome;
      await page.waitForTimeout(400);
    }

    for (const issue of runtimeIssues.slice(0, 5)) {
      await recordDefectIfNew({
        missionId,
        agentId: agent.id,
        personaLabel: agent.personaLabel,
        title:
          issue.type === "network_error"
            ? "Failed network asset or API response"
            : "Browser JavaScript runtime/console error",
        description: issue.message,
        severity: issue.type === "page_error" ? "high" : "medium",
        category: "functional",
        pageUrl: page.url(),
      });
    }

    await prisma.agent.update({
      where: { id: agent.id },
      data: { status: "completed", stepCount },
    });

    return "completed";
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown Playwright error";
    const status = signal.aborted ? "stopped" : "failed";

    await prisma.agent.update({
      where: { id: agent.id },
      data: { status, stepCount },
    });

    await recordTelemetryAndBroadcast({
      missionId,
      agentId: agent.id,
      label: agent.personaLabel,
      eventType: status === "stopped" ? "agent_action" : "error",
      message:
        status === "stopped"
          ? `${agent.personaLabel} stopped`
          : `Agent failed: ${message}`,
      currentUrl: targetUrl,
    });

    return status;
  } finally {
    if (sessionId) {
      await prisma.agentSession
        .update({
          where: { id: sessionId },
          data: { endedAt: new Date() },
        })
        .catch(() => {});
    }
    await context?.close().catch(() => {});
  }
}

export async function runMissionAgents(missionId: string): Promise<void> {
  if (activeMissionRuns.has(missionId)) {
    return;
  }

  const controller = new AbortController();
  activeMissionRuns.set(missionId, controller);

  try {
    const mission = await prisma.mission.findUnique({
      where: { id: missionId },
      include: { agents: true },
    });

    if (!mission) return;

    const queue = [...mission.agents];
    const results: Array<"completed" | "stopped" | "failed"> = [];

    const workers = Array.from(
      { length: Math.min(MAX_CONCURRENT_AGENTS, queue.length) },
      async () => {
        while (queue.length > 0 && !controller.signal.aborted) {
          const nextAgent = queue.shift();
          if (!nextAgent) break;
          const outcome = await runSingleAgent({
            missionId: mission.id,
            targetUrl: mission.targetUrl,
            agent: nextAgent,
            signal: controller.signal,
          });
          results.push(outcome);
        }
      },
    );

    await Promise.all(workers);

    const finalStatus = controller.signal.aborted
      ? "stopped"
      : results.length > 0 && results.every((r) => r === "failed")
        ? "failed"
        : "completed";

    const [totalDefects, agentTotals] = await Promise.all([
      prisma.defect.count({ where: { missionId } }),
      prisma.agent.aggregate({
        where: { missionId },
        _sum: { stepCount: true },
      }),
    ]);

    const totalSteps = agentTotals._sum.stepCount ?? 0;
    const uxScore = Math.max(40, 100 - totalDefects * 10);

    await prisma.mission.update({
      where: { id: missionId },
      data: {
        status: finalStatus,
        completedAt: new Date(),
      },
    });

    await prisma.testResult.upsert({
      where: { missionId },
      update: {
        totalSteps,
        totalDefects,
        uxScore,
        summary: `AI persona swarm finished with status "${finalStatus}" (${totalSteps} steps, ${totalDefects} defects).`,
      },
      create: {
        missionId,
        totalSteps,
        totalDefects,
        uxScore,
        summary: `AI persona swarm finished with status "${finalStatus}" (${totalSteps} steps, ${totalDefects} defects).`,
      },
    });

    await recordTelemetryAndBroadcast({
      missionId,
      label: "Mission",
      eventType: "mission_completed",
      message: `Mission finished (${finalStatus}): ${totalSteps} steps, ${totalDefects} defect(s) found.`,
      currentUrl: mission.targetUrl,
    });
  } catch (error) {
    console.error(`Mission ${missionId} runner crashed:`, error);
    await prisma.mission
      .update({
        where: { id: missionId },
        data: { status: "failed", completedAt: new Date() },
      })
      .catch(() => {});
  } finally {
    activeMissionRuns.delete(missionId);
  }
}

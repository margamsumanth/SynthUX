import OpenAI from "openai";
import { z } from "zod";
import { PERSONA_PROFILES } from "../agents/personas.js";
import { env } from "../config/env.js";
import type { PersonaId } from "../types/synthux.js";
import type { PageInspectionResult } from "./playwright.service.js";

export const visionDefectSchema = z.object({
  title: z.string().min(3).max(140),
  description: z.string().min(5).max(500),
  severity: z.enum(["low", "medium", "high", "critical"]),
  category: z.enum(["visual", "accessibility", "functional", "ux"]),
});

export const visionNextActionSchema = z.object({
  type: z.enum(["click", "scroll", "back", "done"]),
  targetIndex: z.number().int().min(0).optional(),
  reason: z.string().min(3).max(300),
});

export const visionDecisionSchema = z.object({
  observation: z.string().min(5).max(600),
  reasoning: z.string().min(5).max(600),
  nextAction: visionNextActionSchema,
  defects: z.array(visionDefectSchema).max(5),
});

export type VisionDecision = z.infer<typeof visionDecisionSchema>;

export interface VisionAnalysisResult {
  mode: "openai" | "mock";
  model: string;
  decision: VisionDecision;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

let openaiClient: OpenAI | null = null;

function getOpenAIClient(): OpenAI {
  if (!openaiClient) {
    openaiClient = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      timeout: 30_000,
    });
  }
  return openaiClient;
}

function buildUserPrompt(params: {
  persona: PersonaId;
  stepNumber: number;
  maxSteps: number;
  inspection: PageInspectionResult;
  actionHistory: string[];
}): string {
  const profile = PERSONA_PROFILES[params.persona];
  const elementList = params.inspection.interactiveElements
    .map(
      (el) =>
        `[${el.index}] <${el.tag}> role="${el.role}" text="${el.text || "(empty)"}" href="${el.href ?? ""}"`,
    )
    .join("\n");

  return [
    `Persona: ${profile.label}`,
    `Persona Goal: ${profile.goal}`,
    `Focus Areas: ${profile.focusAreas.join("; ")}`,
    `Current Step: ${params.stepNumber} of ${params.maxSteps}`,
    `Current URL: ${params.inspection.url}`,
    `Page Title: ${params.inspection.title || "(untitled)"}`,
    `Horizontal Overflow: ${params.inspection.hasHorizontalOverflow}`,
    `Images Missing Alt: ${params.inspection.missingAltImagesCount}`,
    `Previous Actions: ${params.actionHistory.length > 0 ? params.actionHistory.join(" -> ") : "None yet"}`,
    "",
    "Visible Interactive Elements:",
    elementList || "(none detected)",
    "",
    "Respond ONLY with valid JSON matching this exact structure:",
    `{
  "observation": "what you visually observe in the screenshot",
  "reasoning": "why your persona chooses the next action",
  "nextAction": {
    "type": "click" | "scroll" | "back" | "done",
    "targetIndex": 0, // required only when type === "click"
    "reason": "short explanation of this action"
  },
  "defects": [
    {
      "title": "short bug title",
      "description": "specific visual, layout, UX, or accessibility issue seen",
      "severity": "low" | "medium" | "high" | "critical",
      "category": "visual" | "accessibility" | "functional" | "ux"
    }
  ]
}`,
  ].join("\n");
}

function runMockVisionAnalysis(params: {
  persona: PersonaId;
  stepNumber: number;
  maxSteps: number;
  inspection: PageInspectionResult;
  actionHistory: string[];
}): VisionAnalysisResult {
  const profile = PERSONA_PROFILES[params.persona];
  const defects: VisionDecision["defects"] = [];

  // Persona-specific mock visual insight for step 1
  if (params.stepNumber === 1) {
    const vagueLink = params.inspection.interactiveElements.find((el) =>
      /more information|click here|learn more/i.test(el.text),
    );
    if (vagueLink && params.persona === "accessibility_user") {
      defects.push({
        title: `Ambiguous link label "${vagueLink.text}"`,
        description:
          "Screen-reader users navigating by links hear generic text without destination context.",
        severity: "low",
        category: "accessibility",
      });
    }
  }

  let nextAction: VisionDecision["nextAction"];
  const alreadyScrolled = params.actionHistory.some((a) =>
    a.startsWith("scroll"),
  );
  const alreadyClicked = params.actionHistory.some((a) =>
    a.startsWith("click"),
  );

  const safeLink = params.inspection.interactiveElements.find(
    (el) =>
      el.tag === "a" &&
      el.href &&
      !el.href.startsWith("mailto:") &&
      !el.href.startsWith("tel:") &&
      !/delete|remove|logout|purchase|pay|submit/i.test(el.text),
  );

  if (params.stepNumber >= params.maxSteps) {
    nextAction = {
      type: "done",
      reason: "Reached maximum step budget for this mission.",
    };
  } else if (!alreadyScrolled) {
    nextAction = {
      type: "scroll",
      reason: `${profile.label} scrolls down to inspect below-the-fold layout.`,
    };
  } else if (!alreadyClicked && safeLink) {
    nextAction = {
      type: "click",
      targetIndex: safeLink.index,
      reason: `${profile.label} inspects destination of "${safeLink.text || safeLink.href}".`,
    };
  } else {
    nextAction = {
      type: "done",
      reason: `${profile.label} completed visual & interactive evaluation.`,
    };
  }

  const parsed = visionDecisionSchema.parse({
    observation: `Visible page "${params.inspection.title || params.inspection.url}" has ${params.inspection.interactiveElements.length} interactive element(s) and horizontalOverflow=${params.inspection.hasHorizontalOverflow}.`,
    reasoning: `${profile.label} checks ${profile.focusAreas[0] ?? "layout"} and decides to ${nextAction.type}.`,
    nextAction,
    defects,
  });

  return {
    mode: "mock",
    model: "mock-vision-simulator",
    decision: parsed,
  };
}

function isRetryableOpenAIError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const status = (err as { status?: number }).status;
  return status === 429 || (typeof status === "number" && status >= 500);
}

export async function analyzePageWithVision(params: {
  persona: PersonaId;
  screenshotBuffer: Buffer;
  stepNumber: number;
  maxSteps: number;
  inspection: PageInspectionResult;
  actionHistory: string[];
}): Promise<VisionAnalysisResult> {
  if (env.AI_MODE === "mock") {
    return runMockVisionAnalysis(params);
  }

  const client = getOpenAIClient();
  const profile = PERSONA_PROFILES[params.persona];
  const base64Image = params.screenshotBuffer.toString("base64");
  const userPrompt = buildUserPrompt(params);

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const completion = await client.chat.completions.create({
        model: env.OPENAI_VISION_MODEL,
        temperature: 0.2,
        max_tokens: 700,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `${profile.systemPrompt} You must respond strictly in JSON.`,
          },
          {
            role: "user",
            content: [
              { type: "text", text: userPrompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:image/png;base64,${base64Image}`,
                  detail: "low",
                },
              },
            ],
          },
        ],
      });

      const rawText = completion.choices[0]?.message?.content ?? "{}";
      const rawJson = JSON.parse(rawText) as unknown;
      const decision = visionDecisionSchema.parse(rawJson);

      const result: VisionAnalysisResult = {
        mode: "openai",
        model: env.OPENAI_VISION_MODEL,
        decision,
      };

      if (completion.usage) {
        result.usage = {
          promptTokens: completion.usage.prompt_tokens,
          completionTokens: completion.usage.completion_tokens,
          totalTokens: completion.usage.total_tokens,
        };
      }

      return result;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts && isRetryableOpenAIError(error)) {
        const delayMs = attempt * 1500;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      break;
    }
  }

  console.warn("Vision AI call failed, stopping agent safely:", lastError);
  return {
    mode: "openai",
    model: env.OPENAI_VISION_MODEL,
    decision: {
      observation: `Vision AI analysis failed on ${params.inspection.url}.`,
      reasoning: "Falling back to safe stop after AI error/validation failure.",
      nextAction: {
        type: "done",
        reason: "AI analysis unavailable; stopping gracefully.",
      },
      defects: [],
    },
  };
}

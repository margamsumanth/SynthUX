"use client";

import { useState } from "react";
import type { AgentSummary } from "@/types/synthux";

export function BrowserCanvas({
  agents,
  targetUrl,
  missionStatus,
}: {
  agents: AgentSummary[];
  targetUrl: string;
  missionStatus: string;
}) {
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const activeAgent =
    agents.find((agent) => agent.id === selectedAgentId) ?? agents[0] ?? null;

  const totalFrames = agents.reduce((acc, a) => acc + a.stepCount, 0);

  const badgeClass =
    missionStatus === "running"
      ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
      : missionStatus === "completed"
        ? "border-green-500/30 bg-green-500/10 text-green-300"
        : missionStatus === "failed"
          ? "border-red-500/30 bg-red-500/10 text-red-300"
          : "border-yellow-500/30 bg-yellow-500/10 text-yellow-400";

  return (
    <div className="rounded-xl border border-white/10 bg-[#0b0f18]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-white">Browser Swarm</h2>
          <p className="text-xs text-gray-500">
            Event-driven Playwright viewport stream ({totalFrames} frame
            {totalFrames === 1 ? "" : "s"} captured)
          </p>
        </div>

        <span
          className={`rounded-full border px-3 py-1 text-xs capitalize ${badgeClass}`}
        >
          {missionStatus}
        </span>
      </div>

      {agents.length > 0 ? (
        <div className="flex flex-wrap gap-2 border-b border-white/10 bg-[#080b12] px-5 py-2.5">
          {agents.map((agent) => {
            const isSelected = activeAgent?.id === agent.id;
            const dotColor =
              agent.status === "running"
                ? "bg-cyan-300 animate-pulse"
                : agent.status === "completed"
                  ? "bg-green-400"
                  : agent.status === "failed"
                    ? "bg-red-400"
                    : "bg-gray-500";

            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => setSelectedAgentId(agent.id)}
                className={`flex items-center gap-2 rounded-md px-3 py-1 text-xs font-medium transition ${
                  isSelected
                    ? "bg-cyan-500 text-black"
                    : "border border-white/10 bg-[#0b0f18] text-gray-300 hover:border-cyan-400/50"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${isSelected ? "bg-black" : dotColor}`}
                />
                <span>
                  {agent.personaLabel} ({agent.stepCount} steps)
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#05070d] px-4 py-2 text-xs text-gray-400">
        <div className="truncate">
          URL:{" "}
          <span className="font-mono text-gray-200">
            {activeAgent?.currentUrl || targetUrl || "about:blank"}
          </span>
        </div>
        {activeAgent ? (
          <span className="text-[11px] capitalize text-gray-500">
            Agent: {activeAgent.status}
          </span>
        ) : null}
      </div>

      <div className="flex aspect-video items-center justify-center overflow-hidden rounded-b-xl bg-black">
        {activeAgent?.latestScreenshotUrl ? (
          // Presigned S3 URLs are rendered directly
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={activeAgent.latestScreenshotUrl}
            alt={`${activeAgent.personaLabel} browser frame`}
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="px-6 text-center">
            <p className="text-sm font-medium text-gray-300">
              {activeAgent
                ? `${activeAgent.personaLabel} — awaiting next screenshot frame`
                : "Browser viewport will appear here"}
            </p>
            <p className="mt-1 text-xs text-gray-600">
              Playwright streams live Chromium frames here over WebSockets once
              a mission starts
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

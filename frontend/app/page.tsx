"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { BrowserCanvas } from "@/components/BrowserCanvas";
import { StatusCard } from "@/components/StatusCard";
import { TelemetryFeed } from "@/components/TelemetryFeed";
import { useMissionStream } from "@/hooks/useMissionStream";
import {
  ApiError,
  createMission,
  getMission,
  startMission,
  stopMission,
} from "@/lib/api";
import {
  AVAILABLE_PERSONAS,
  type Mission,
  type PersonaId,
} from "@/types/synthux";

export default function HomePage() {
  const [targetUrl, setTargetUrl] = useState("");
  const [selectedPersonas, setSelectedPersonas] = useState<PersonaId[]>([
    "first_time_visitor",
    "accessibility_user",
  ]);
  const [activeMission, setActiveMission] = useState<Mission | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleReconnectResync = useCallback(async () => {
    if (!activeMission) return;
    try {
      const latest = await getMission(activeMission.id);
      setActiveMission(latest.mission);
    } catch {
      // Ignore transient resync failures
    }
  }, [activeMission]);

  const { connectionState, reconnectAttempt, events, appendEvent, clearEvents } =
    useMissionStream(activeMission?.id, handleReconnectResync);

  const togglePersona = (personaId: PersonaId) => {
    setSelectedPersonas((prev) =>
      prev.includes(personaId)
        ? prev.filter((id) => id !== personaId)
        : [...prev, personaId],
    );
  };

  const handleStartMission = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedUrl = targetUrl.trim();
    if (!trimmedUrl) {
      setErrorMessage("Please enter a valid website URL (e.g. https://example.com).");
      return;
    }

    if (selectedPersonas.length === 0) {
      setErrorMessage("Select at least one AI persona to run the mission.");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createMission({
        targetUrl: trimmedUrl,
        personas: selectedPersonas,
      });

      const started = await startMission(created.mission.id);
      setActiveMission(started.mission);
      appendEvent({
        id: `local-${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: "mission_started",
        missionId: started.mission.id,
        label: "Mission Control",
        message: `Mission ${started.mission.id} created & started for ${started.mission.targetUrl}`,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(
          error.status === 404
            ? "Backend endpoint POST /api/missions returned 404 — we will implement this route in Phase 3."
            : `Backend error (${error.status}): ${error.message}`,
        );
      } else {
        setErrorMessage(
          "Could not reach the backend API. Make sure the Express server is running on port 4000.",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStopMission = async () => {
    if (!activeMission) return;
    try {
      const response = await stopMission(activeMission.id);
      setActiveMission(response.mission);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : "Failed to stop mission.",
      );
    }
  };

  const completedEvent = useMemo(
    () =>
      activeMission
        ? events.find(
            (ev) =>
              ev.missionId === activeMission.id &&
              ev.type === "mission_completed",
          )
        : undefined,
    [activeMission, events],
  );

  const missionStatus = completedEvent
    ? completedEvent.message.includes("(failed)")
      ? "failed"
      : completedEvent.message.includes("(stopped)")
        ? "stopped"
        : "completed"
    : (activeMission?.status ?? "standby");

  const liveAgents = useMemo(() => {
    if (!activeMission) return [];
    return activeMission.agents.map((agent) => {
      const agentEvents = events.filter((ev) => ev.agentId === agent.id);
      const latestShot = agentEvents.find((ev) => ev.screenshotUrl);
      const latestUrl = agentEvents.find((ev) => ev.currentUrl)?.currentUrl;
      const screenshotSteps = agentEvents.filter(
        (ev) => ev.type === "screenshot_updated",
      ).length;
      const hasAgentError = agentEvents.some((ev) => ev.type === "error");

      const derivedStatus =
        missionStatus === "completed" ||
        missionStatus === "stopped" ||
        missionStatus === "failed"
          ? hasAgentError
            ? "failed"
            : missionStatus
          : agent.status;

      return {
        ...agent,
        status: derivedStatus,
        currentUrl: latestUrl ?? agent.currentUrl,
        stepCount: Math.max(agent.stepCount, screenshotSteps),
        latestScreenshotUrl:
          latestShot?.screenshotUrl ?? agent.latestScreenshotUrl,
      };
    });
  }, [activeMission, events, missionStatus]);

  const liveDefectsCount = useMemo(() => {
    if (!activeMission) return 0;
    const streamedDefects = events.filter(
      (ev) =>
        ev.missionId === activeMission.id && ev.type === "defect_detected",
    ).length;
    return Math.max(activeMission.defectsCount, streamedDefects);
  }, [activeMission, events]);

  const activeAgentsCount = liveAgents.length;

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      {/* Mission Configuration */}
      <section className="mb-6 rounded-xl border border-white/10 bg-[#0b0f18] p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Mission Control</h2>
            <p className="mt-1 text-sm text-gray-400">
              Configure an autonomous UX testing mission across multiple AI
              personas.
            </p>
          </div>

          {activeMission ? (
            <Link
              href={`/missions/${activeMission.id}`}
              className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-4 py-2 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
            >
              Open Mission Details →
            </Link>
          ) : null}
        </div>

        <form onSubmit={handleStartMission} className="space-y-5">
          <div className="flex flex-col gap-3 md:flex-row">
            <input
              type="url"
              placeholder="https://example.com"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              className="flex-1 rounded-lg border border-white/10 bg-[#05070d] px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-400"
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-cyan-500 px-6 py-3 text-sm font-semibold text-black transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? "Creating Mission..." : "Start UX Mission"}
            </button>

            {activeMission?.status === "running" ? (
              <button
                type="button"
                onClick={handleStopMission}
                className="rounded-lg border border-red-500/40 bg-red-500/10 px-5 py-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/20"
              >
                Stop
              </button>
            ) : null}
          </div>

          <div>
            <p className="mb-2.5 text-xs font-medium uppercase tracking-wider text-gray-400">
              Select AI Personas ({selectedPersonas.length} selected)
            </p>
            <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
              {AVAILABLE_PERSONAS.map((persona) => {
                const isSelected = selectedPersonas.includes(persona.id);
                return (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => togglePersona(persona.id)}
                    className={`rounded-lg border p-3 text-left transition ${
                      isSelected
                        ? "border-cyan-400 bg-cyan-500/10"
                        : "border-white/10 bg-[#05070d] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        {persona.label}
                      </span>
                      <span className="font-mono text-[10px] text-gray-500">
                        {persona.viewport}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">
                      {persona.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage ? (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {errorMessage}
            </div>
          ) : null}
        </form>
      </section>

      {/* Live Status Cards */}
      <section className="mb-6 grid gap-4 md:grid-cols-4">
        <StatusCard
          title="Mission"
          value={missionStatus}
          subtext={activeMission?.id ?? "No active mission"}
        />
        <StatusCard
          title="Selected Personas"
          value={`${selectedPersonas.length} Configured`}
          subtext="Ready for swarm"
        />
        <StatusCard
          title="Browser Agents"
          value={`${activeAgentsCount} Active`}
          subtext="Playwright Chromium"
        />
        <StatusCard
          title="Telemetry Stream"
          value={connectionState}
          subtext={`${events.length} events • ${liveDefectsCount} defect(s)`}
        />
      </section>

      {/* Live Workspace */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <BrowserCanvas
            agents={liveAgents}
            targetUrl={activeMission?.targetUrl ?? targetUrl}
            missionStatus={missionStatus}
          />
        </div>

        <div>
          <TelemetryFeed
            events={events}
            connectionState={connectionState}
            reconnectAttempt={reconnectAttempt}
            onClear={clearEvents}
          />
        </div>
      </section>
    </main>
  );
}

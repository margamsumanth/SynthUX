
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ApiError, getMission } from "@/lib/api";
import type { DefectReport, Mission, ReplayStep } from "@/types/synthux";

function MissionDetailContent() {
  const params = useParams<{ id: string }>();
  const missionId = params.id;

  const [mission, setMission] = useState<Mission | null>(null);
  const [steps, setSteps] = useState<ReplayStep[]>([]);
  const [defects, setDefects] = useState<DefectReport[]>([]);
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!missionId) return;
    let active = true;

    const load = async () => {
      try {
        const res = await getMission(missionId);
        if (!active) return;
        setMission(res.mission);
        setSteps(res.steps);
        setDefects(res.defects);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setError(
            `Mission "${missionId}" not found or GET /api/missions/:id is not implemented yet (Phase 3).`,
          );
        } else {
          setError(
            err instanceof Error ? err.message : "Failed to load mission.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [missionId]);

  const currentStep = steps[selectedStepIndex] ?? null;

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <Link
            href="/missions"
            className="text-xs text-cyan-400 hover:underline"
          >
            ← Back to Test History
          </Link>
          <h2 className="mt-2 text-2xl font-bold">
            Mission Detail &amp; Session Replay
          </h2>
          <p className="mt-1 font-mono text-xs text-gray-400">
            ID: {missionId}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-white/10 bg-[#0b0f18] p-8 text-sm text-gray-400">
          Loading mission details...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-6 text-sm text-yellow-200">
          {error}
        </div>
      ) : mission ? (
        <div className="space-y-6">
          <section className="grid gap-4 rounded-xl border border-white/10 bg-[#0b0f18] p-5 md:grid-cols-4">
            <div>
              <p className="text-xs text-gray-500">Target URL</p>
              <p className="mt-1 truncate font-mono text-sm text-cyan-300">
                {mission.targetUrl}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Status</p>
              <p className="mt-1 text-sm font-semibold capitalize">
                {mission.status}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Agents</p>
              <p className="mt-1 text-sm font-semibold">
                {mission.agents.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Defects Detected</p>
              <p className="mt-1 text-sm font-semibold text-red-300">
                {defects.length}
              </p>
            </div>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#0b0f18] p-6">
            <h3 className="text-sm font-semibold">Session Replay</h3>
            <p className="mt-1 text-xs text-gray-500">
              Scrub through recorded Playwright steps and AI reasoning.
            </p>

            {steps.length === 0 ? (
              <p className="mt-4 text-xs text-gray-400">
                No replay frames captured yet for this mission.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <input
                  type="range"
                  min={0}
                  max={steps.length - 1}
                  value={selectedStepIndex}
                  onChange={(e) => setSelectedStepIndex(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />

                {currentStep ? (
                  <div className="grid gap-6 lg:grid-cols-3">
                    <div className="lg:col-span-2 flex aspect-video items-center justify-center rounded-lg border border-white/10 bg-black">
                      {currentStep.screenshotUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={currentStep.screenshotUrl}
                          alt={`Step ${currentStep.stepNumber}`}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-gray-500">
                          No screenshot for step {currentStep.stepNumber}
                        </span>
                      )}
                    </div>

                    <div className="space-y-3 rounded-lg border border-white/10 bg-[#05070d] p-4 text-xs">
                      <p className="font-semibold text-cyan-400">
                        Step {currentStep.stepNumber} —{" "}
                        {currentStep.personaLabel}
                      </p>
                      <p className="text-gray-400">
                        URL:{" "}
                        <span className="font-mono text-gray-200">
                          {currentStep.url}
                        </span>
                      </p>
                      <p className="text-gray-400">
                        Action:{" "}
                        <span className="text-white">{currentStep.action}</span>
                      </p>
                      <p className="text-gray-400">
                        AI Reasoning:{" "}
                        <span className="text-gray-200">
                          {currentStep.thought}
                        </span>
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-white/10 bg-[#0b0f18] p-6">
            <h3 className="text-sm font-semibold">Detected Defects</h3>
            {defects.length === 0 ? (
              <p className="mt-3 text-xs text-gray-400">
                No defects reported for this mission yet.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {defects.map((defect) => (
                  <div
                    key={defect.id}
                    className="rounded-lg border border-white/10 bg-[#05070d] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">
                        {defect.title}
                      </span>
                      <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-xs uppercase text-red-300">
                        {defect.severity}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-gray-400">
                      {defect.description}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}

export default function MissionDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-7xl px-6 py-8 text-sm text-gray-400">
          Loading mission details...
        </main>
      }
    >
      <MissionDetailContent />
    </Suspense>
  );
}

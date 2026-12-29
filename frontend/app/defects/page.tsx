"use client";

import { useEffect, useState } from "react";
import {
  ApiError,
  createDefectGithubIssue,
  listDefects,
  proposeSelfHealingPR,
  type GithubSyncResponse,
} from "@/lib/api";
import type { DefectReport, DefectSeverity } from "@/types/synthux";

const SEVERITY_FILTERS: Array<"all" | DefectSeverity> = [
  "all",
  "critical",
  "high",
  "medium",
  "low",
];

export default function DefectsPage() {
  const [defects, setDefects] = useState<DefectReport[]>([]);
  const [filter, setFilter] = useState<"all" | DefectSeverity>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyDefectId, setBusyDefectId] = useState<string | null>(null);
  const [sourceMappings, setSourceMappings] = useState<
    Record<string, NonNullable<GithubSyncResponse["sourceMapping"]>>
  >({});

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const res = await listDefects();
        if (active) setDefects(res.defects);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load defects.",
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, []);

  const handleCreateIssue = async (defectId: string) => {
    setBusyDefectId(defectId);
    setError(null);
    try {
      const res = await createDefectGithubIssue(defectId);
      setDefects((prev) =>
        prev.map((d) =>
          d.id === defectId
            ? { ...d, githubIssueUrl: res.githubIssue.issueUrl }
            : d,
        ),
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create GitHub issue.",
      );
    } finally {
      setBusyDefectId(null);
    }
  };

  const handleSelfHeal = async (defectId: string) => {
    setBusyDefectId(defectId);
    setError(null);
    try {
      const res = await proposeSelfHealingPR(defectId);
      setDefects((prev) =>
        prev.map((d) =>
          d.id === defectId
            ? {
                ...d,
                githubIssueUrl: res.githubIssue.issueUrl,
                githubPrUrl: res.githubIssue.prUrl ?? undefined,
              }
            : d,
        ),
      );
      if (res.sourceMapping) {
        setSourceMappings((prev) => ({
          ...prev,
          [defectId]: res.sourceMapping!,
        }));
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to propose self-healing PR.",
      );
    } finally {
      setBusyDefectId(null);
    }
  };

  const visibleDefects =
    filter === "all"
      ? defects
      : defects.filter((defect) => defect.severity === filter);

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Defect Reports</h2>
          <p className="mt-1 text-sm text-gray-400">
            Visual, accessibility, and UX defects detected by AI personas,
            with human-reviewed GitHub Issues and Draft Pull Requests.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {SEVERITY_FILTERS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setFilter(level)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                filter === level
                  ? "bg-cyan-500 text-black"
                  : "border border-white/10 bg-[#0b0f18] text-gray-300 hover:border-white/25"
              }`}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-xl border border-white/10 bg-[#0b0f18] p-8 text-sm text-gray-400">
          Loading defect reports...
        </div>
      ) : visibleDefects.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#0b0f18] p-8 text-center">
          <p className="text-sm font-medium text-gray-300">
            No defects found for filter &ldquo;{filter}&rdquo;.
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Defects detected by GPT-4o Vision and Playwright will appear here.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleDefects.map((defect) => {
            const isBusy = busyDefectId === defect.id;
            const mapping = sourceMappings[defect.id];

            return (
              <article
                key={defect.id}
                className="rounded-xl border border-white/10 bg-[#0b0f18] p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-cyan-400">
                      {defect.category} • {defect.personaLabel}
                    </span>
                    <h3 className="mt-1 text-base font-semibold text-white">
                      {defect.title}
                    </h3>
                  </div>
                  <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-xs uppercase text-red-300">
                    {defect.severity}
                  </span>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-gray-400">
                  {defect.description}
                </p>
                <p className="mt-3 truncate font-mono text-[11px] text-gray-500">
                  Page: {defect.pageUrl}
                </p>

                {mapping ? (
                  <div className="mt-3 rounded-lg border border-white/10 bg-[#05070d] p-3 text-[11px]">
                    <p className="font-semibold text-gray-300">
                      Candidate Source Files ({mapping.method}):
                    </p>
                    <ul className="mt-1 list-inside list-disc font-mono text-cyan-300">
                      {mapping.candidateFiles.map((file) => (
                        <li key={file}>{file}</li>
                      ))}
                    </ul>
                    <p className="mt-1.5 text-gray-500">{mapping.disclaimer}</p>
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
                  {!defect.githubIssueUrl ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleCreateIssue(defect.id)}
                      className="rounded-md border border-white/15 bg-[#05070d] px-3 py-1.5 text-xs font-medium text-gray-200 hover:border-cyan-400 disabled:opacity-50"
                    >
                      {isBusy ? "Working..." : "Create GitHub Issue"}
                    </button>
                  ) : (
                    <a
                      href={defect.githubIssueUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-cyan-400 hover:underline"
                    >
                      View GitHub Issue →
                    </a>
                  )}

                  {!defect.githubPrUrl ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSelfHeal(defect.id)}
                      className="rounded-md bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/25 disabled:opacity-50"
                    >
                      {isBusy ? "Generating..." : "Propose Self-Healing PR"}
                    </button>
                  ) : (
                    <a
                      href={defect.githubPrUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-green-400 hover:underline"
                    >
                      Review Draft PR →
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, listMissions } from "@/lib/api";
import type { Mission } from "@/types/synthux";

export default function MissionsHistoryPage() {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const res = await listMissions();
        if (active) setMissions(res.missions);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setError(
            "GET /api/missions is not implemented yet — we will build it in Phase 3 and connect PostgreSQL in Phase 4–5.",
          );
        } else {
          setError(
            err instanceof Error ? err.message : "Failed to load missions.",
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
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Test History</h2>
          <p className="mt-1 text-sm text-gray-400">
            Browse past autonomous UX missions, inspect session replays, and
            review findings.
          </p>
        </div>

        <Link
          href="/"
          className="rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-cyan-400"
        >
          + New Mission
        </Link>
      </div>

      {loading ? (
        <div className="rounded-xl border border-white/10 bg-[#0b0f18] p-8 text-sm text-gray-400">
          Loading missions from backend API...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-6 text-sm text-yellow-200">
          {error}
        </div>
      ) : missions.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#0b0f18] p-8 text-center">
          <p className="text-sm font-medium text-gray-300">
            No missions recorded yet.
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Start a mission from Mission Control to see it listed here.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0b0f18]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 bg-[#080b12] text-xs uppercase text-gray-400">
              <tr>
                <th className="px-5 py-3.5">Target URL</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Personas</th>
                <th className="px-5 py-3.5">Defects</th>
                <th className="px-5 py-3.5">Created</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {missions.map((mission) => (
                <tr key={mission.id} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-4 font-mono text-xs text-cyan-300">
                    {mission.targetUrl}
                  </td>
                  <td className="px-5 py-4 capitalize text-gray-200">
                    {mission.status}
                  </td>
                  <td className="px-5 py-4 text-gray-400">
                    {mission.personas.length}
                  </td>
                  <td className="px-5 py-4 text-gray-400">
                    {mission.defectsCount}
                  </td>
                  <td className="px-5 py-4 text-xs text-gray-500">
                    {new Date(mission.createdAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      href={`/missions/${mission.id}`}
                      className="text-xs font-medium text-cyan-400 hover:underline"
                    >
                      Inspect / Replay →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

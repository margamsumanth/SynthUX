"use client";

import { useState } from "react";
import type { SocketConnectionState } from "@/hooks/useMissionStream";
import type { TelemetryEvent } from "@/types/synthux";

type FeedFilter = "all" | "screenshots" | "ai" | "defects";

export function TelemetryFeed({
  events,
  connectionState,
  reconnectAttempt = 0,
  onClear,
}: {
  events: TelemetryEvent[];
  connectionState: SocketConnectionState;
  reconnectAttempt?: number;
  onClear?: () => void;
}) {
  const [filter, setFilter] = useState<FeedFilter>("all");

  const statusColor =
    connectionState === "connected"
      ? "text-green-400"
      : connectionState === "connecting" || connectionState === "reconnecting"
        ? "text-yellow-400"
        : "text-red-400";

  const visibleEvents = events.filter((event) => {
    if (filter === "screenshots") return event.type === "screenshot_updated";
    if (filter === "ai") return event.type === "agent_action";
    if (filter === "defects") return event.type === "defect_detected";
    return true;
  });

  return (
    <div className="flex h-full flex-col rounded-xl border border-white/10 bg-[#0b0f18]">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-white">Live Telemetry</h2>
          <p className="text-xs text-gray-500">Real-time WebSocket stream</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-medium capitalize ${statusColor}`}>
            WS: {connectionState}
            {connectionState === "reconnecting" && reconnectAttempt > 0
              ? ` (#${reconnectAttempt})`
              : ""}
          </span>
          {onClear && events.length > 0 ? (
            <button
              type="button"
              onClick={onClear}
              className="rounded border border-white/10 px-2 py-0.5 text-[10px] text-gray-400 hover:border-white/25 hover:text-white"
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex gap-1.5 border-b border-white/10 bg-[#080b12] px-4 py-2">
        {(["all", "screenshots", "ai", "defects"] as FeedFilter[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded px-2.5 py-1 text-[11px] font-medium capitalize transition ${
              filter === tab
                ? "bg-cyan-500 text-black"
                : "text-gray-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="max-h-[420px] flex-1 space-y-3.5 overflow-y-auto p-5">
        {visibleEvents.length === 0 ? (
          <div className="border-l-2 border-white/10 pl-3">
            <p className="text-xs font-medium text-gray-400">System</p>
            <p className="mt-1 text-xs text-gray-500">
              {events.length === 0
                ? "Waiting for backend WebSocket events or mission start..."
                : `No "${filter}" events captured yet.`}
            </p>
          </div>
        ) : (
          visibleEvents.map((event) => {
            const borderColor =
              event.type === "defect_detected"
                ? "border-red-400"
                : event.type === "mission_completed"
                  ? "border-green-400"
                  : event.type === "error"
                    ? "border-orange-400"
                    : "border-cyan-400/60";

            const labelColor =
              event.type === "defect_detected"
                ? "text-red-400"
                : event.type === "mission_completed"
                  ? "text-green-400"
                  : event.type === "error"
                    ? "text-orange-400"
                    : "text-cyan-400";

            return (
              <div key={event.id} className={`border-l-2 ${borderColor} pl-3`}>
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-xs font-medium ${labelColor}`}>
                    {event.label}
                  </p>
                  <span className="font-mono text-[10px] text-gray-600">
                    {new Date(event.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-300">{event.message}</p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

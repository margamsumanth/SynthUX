"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TelemetryEvent } from "@/types/synthux";

const WS_BASE_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:4000";

export type SocketConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

interface RawSocketMessage {
  type?: string;
  message?: string;
  missionId?: string;
  agentId?: string;
  label?: string;
  currentUrl?: string;
  screenshotUrl?: string;
  timestamp?: string;
}

export function useMissionStream(
  missionId?: string,
  onReconnect?: () => void,
) {
  const [connectionState, setConnectionState] =
    useState<SocketConnectionState>("connecting");
  const [events, setEvents] = useState<TelemetryEvent[]>([]);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  const hasConnectedOnceRef = useRef(false);
  const onReconnectRef = useRef(onReconnect);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  const appendEvent = useCallback((event: TelemetryEvent) => {
    setEvents((prev) => [event, ...prev].slice(0, 150));
  }, []);

  const clearEvents = useCallback(() => {
    setEvents([]);
  }, []);

  useEffect(() => {
    let isDisposed = false;

    const connect = () => {
      if (isDisposed) return;
      setConnectionState(attemptRef.current > 0 ? "reconnecting" : "connecting");

      const ws = new WebSocket(WS_BASE_URL);
      socketRef.current = ws;

      ws.onopen = () => {
        if (isDisposed) return;
        const wasReconnect = hasConnectedOnceRef.current;
        hasConnectedOnceRef.current = true;
        attemptRef.current = 0;
        setReconnectAttempt(0);
        setConnectionState("connected");

        if (missionId) {
          ws.send(JSON.stringify({ type: "subscribe", missionId }));
        }

        if (wasReconnect) {
          onReconnectRef.current?.();
        }
      };

      ws.onmessage = (rawEvent) => {
        if (isDisposed) return;
        try {
          const parsed = JSON.parse(String(rawEvent.data)) as RawSocketMessage;

          if (missionId && parsed.missionId && parsed.missionId !== missionId) {
            return;
          }

          const telemetry: TelemetryEvent = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            timestamp: parsed.timestamp ?? new Date().toISOString(),
            type: (parsed.type as TelemetryEvent["type"]) ?? "agent_action",
            missionId: parsed.missionId,
            agentId: parsed.agentId,
            label: parsed.label ?? parsed.type ?? "System",
            message: parsed.message ?? "Event received",
            currentUrl: parsed.currentUrl,
            screenshotUrl: parsed.screenshotUrl,
          };

          appendEvent(telemetry);
        } catch {
          appendEvent({
            id: `${Date.now()}-raw`,
            timestamp: new Date().toISOString(),
            type: "error",
            label: "WebSocket",
            message: String(rawEvent.data),
          });
        }
      };

      ws.onclose = () => {
        if (isDisposed) return;
        attemptRef.current += 1;
        setReconnectAttempt(attemptRef.current);
        setConnectionState("reconnecting");

        // Exponential backoff capped at 15 seconds
        const delayMs = Math.min(15_000, 1000 * 2 ** (attemptRef.current - 1));
        reconnectTimerRef.current = setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      isDisposed = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [missionId, appendEvent]);

  return {
    connectionState,
    reconnectAttempt,
    events,
    appendEvent,
    clearEvents,
  };
}

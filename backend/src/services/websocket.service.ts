import type http from "http";
import { WebSocket, WebSocketServer } from "ws";

export interface TelemetryBroadcastPayload {
  type:
    | "connection"
    | "mission_started"
    | "agent_started"
    | "agent_action"
    | "screenshot_updated"
    | "defect_detected"
    | "mission_completed"
    | "error";
  missionId?: string;
  agentId?: string;
  label: string;
  message: string;
  currentUrl?: string;
  screenshotUrl?: string;
  timestamp?: string;
}

interface ClientSubscription {
  socket: WebSocket;
  missionId?: string;
  isAlive: boolean;
}

const clients = new Set<ClientSubscription>();

export function getConnectedClientsCount(): number {
  return clients.size;
}

export function initWebSocketServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ server });

  // Heartbeat detects dead/half-open TCP sockets (e.g., laptop sleep or Wi-Fi drop)
  const heartbeatInterval = setInterval(() => {
    for (const client of clients) {
      if (!client.isAlive) {
        clients.delete(client);
        client.socket.terminate();
        continue;
      }
      client.isAlive = false;
      client.socket.ping();
    }
  }, 30_000);

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  wss.on("connection", (socket) => {
    const subscription: ClientSubscription = { socket, isAlive: true };
    clients.add(subscription);
    console.log(`WebSocket client connected (total: ${clients.size})`);

    socket.on("pong", () => {
      subscription.isAlive = true;
    });

    socket.send(
      JSON.stringify({
        type: "connection",
        label: "WebSocket",
        message: "Connected to SynthUX WebSocket stream",
        timestamp: new Date().toISOString(),
      }),
    );

    socket.on("message", (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as {
          type?: string;
          missionId?: string;
        };
        if (parsed.type === "subscribe" && parsed.missionId) {
          subscription.missionId = parsed.missionId;
        } else if (parsed.type === "unsubscribe") {
          delete subscription.missionId;
        }
      } catch {
        // Ignore malformed client control frames
      }
    });

    socket.on("close", () => {
      clients.delete(subscription);
      console.log(`WebSocket client disconnected (total: ${clients.size})`);
    });
  });

  return wss;
}

export function broadcastTelemetry(payload: TelemetryBroadcastPayload): void {
  const serialized = JSON.stringify({
    ...payload,
    timestamp: payload.timestamp ?? new Date().toISOString(),
  });

  for (const client of clients) {
    if (client.socket.readyState !== WebSocket.OPEN) continue;
    if (
      payload.missionId &&
      client.missionId &&
      client.missionId !== payload.missionId
    ) {
      continue;
    }
    client.socket.send(serialized);
  }
}

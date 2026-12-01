"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { WS_URL } from "@/lib/robot-config";

export type Value = number | string | boolean;
export type Telemetry = Record<string, Value>;
export type Sample = { t: number } & Telemetry;
export type RobotEvent = { t: number; text: string };
type Status = "connecting" | "online" | "offline";
type Ctx = {
  status: Status;
  telemetry: Telemetry;
  history: Sample[];
  events: RobotEvent[];
  send: (msg: object) => void;
};

const RobotContext = createContext<Ctx | null>(null);

export function useRobot() {
  const ctx = useContext(RobotContext);
  if (!ctx) throw new Error("useRobot debe usarse dentro de RobotProvider");
  return ctx;
}

export function RobotProvider({ children }: { children: React.ReactNode }) {
  const ws = useRef<WebSocket | null>(null);
  const latest = useRef<Telemetry>({});
  const [status, setStatus] = useState<Status>("connecting");
  const [telemetry, setTelemetry] = useState<Telemetry>({});
  const [history, setHistory] = useState<Sample[]>([]);
  const [events, setEvents] = useState<RobotEvent[]>([]);

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;

    const connect = () => {
      setStatus("connecting");
      const socket = new WebSocket(WS_URL);
      ws.current = socket;
      socket.onopen = () => setStatus("online");
      socket.onmessage = (e) => {
        let data: Telemetry;
        try {
          data = JSON.parse(e.data);
        } catch {
          return;
        }
        const { event, ...rest } = data;
        const now = Date.now();
        if (typeof event === "string" && event) {
          setEvents((ev) => [{ t: now, text: event }, ...ev].slice(0, 30));
        }
        if (Object.keys(rest).length) {
          latest.current = { ...latest.current, ...rest };
          setTelemetry(latest.current);
          setHistory((h) => [...h.slice(-119), { t: now, ...latest.current }]);
        }
      };
      socket.onclose = () => {
        setStatus("offline");
        if (!closed) timer = setTimeout(connect, 2000);
      };
      socket.onerror = () => socket.close();
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws.current?.close();
    };
  }, []);

  const send = useCallback((msg: object) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg));
  }, []);

  return (
    <RobotContext.Provider value={{ status, telemetry, history, events, send }}>
      {children}
    </RobotContext.Provider>
  );
}

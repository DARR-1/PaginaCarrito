"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type Telemetry = Record<string, number | string | boolean>;
export type Status = "connecting" | "online" | "offline";

export function useRobot(url: string) {
  const ws = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [telemetry, setTelemetry] = useState<Telemetry>({});
  const [history, setHistory] = useState<Telemetry[]>([]);

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;

    const connect = () => {
      setStatus("connecting");
      const socket = new WebSocket(url);
      ws.current = socket;
      socket.onopen = () => setStatus("online");
      socket.onmessage = (e) => {
        try {
          const data: Telemetry = JSON.parse(e.data);
          setTelemetry((prev) => ({ ...prev, ...data }));
          setHistory((h) => [...h.slice(-59), data]);
        } catch {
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
  }, [url]);

  const send = useCallback((msg: object) => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify(msg));
    }
  }, []);

  return { status, telemetry, history, send };
}

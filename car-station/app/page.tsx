"use client";
import { useEffect, useRef } from "react";
import { ScanSearch, CircleStop, Save } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DrivePad } from "@/components/drive-pad";
import { RadarView } from "@/components/radar-view";
import { useRobot } from "@/components/robot-provider";
import { STATES, interruptMsg, measureMsg, moveMsg } from "@/lib/robot-config";

export default function ControlPage() {
  const { send, telemetry, events, status } = useRobot();
  const state = typeof telemetry.state === "string" ? telemetry.state : null;
  const measuring = state !== null && state !== "MANEJO" && state !== "ERROR";

  const keys = useRef(new Set<string>());
  useEffect(() => {
    const vec = () => {
      const k = keys.current;
      const y = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
      const x = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
      return [x, y] as const;
    };
    const emit = () => send(moveMsg(...vec()));
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === " ") { e.preventDefault(); keys.current.clear(); return send(interruptMsg()); }
      if ((key.length === 1 && "wasd".includes(key)) || key.startsWith("arrow")) {
        e.preventDefault();
        if (!keys.current.has(key)) { keys.current.add(key); emit(); }
      }
    };
    const up = (e: KeyboardEvent) => { if (keys.current.delete(e.key.toLowerCase())) emit(); };
    const blur = () => { if (keys.current.size) { keys.current.clear(); emit(); } };
    const repeat = setInterval(() => { if (keys.current.size) emit(); }, 200);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      clearInterval(repeat);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [send]);

  const detected = telemetry.result_detected;
  const hasResult = detected !== undefined;
  const isDetected = detected === true || detected === 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Card>
        <CardHeader>
          <CardTitle>Radar</CardTitle>
          <CardDescription>Vista desde arriba, el frente del robot apunta hacia arriba. Láseres, micrófonos y sensores de presencia.</CardDescription>
        </CardHeader>
        <CardContent><RadarView data={telemetry} /></CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              Control
              <Badge variant={state === "ERROR" ? "destructive" : measuring ? "default" : "outline"}>
                {state ? STATES[state] ?? state : "—"}
              </Badge>
            </CardTitle>
            <CardDescription>Joystick, W A S D o flechas. Espacio para parar.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-4">
            <div className={measuring ? "pointer-events-none opacity-40" : undefined}>
              <DrivePad onChange={(x, y) => send(moveMsg(x, y))} />
            </div>
            <Button variant="secondary" disabled={status !== "online"} size="lg" className="w-full bg-blue-500 text-white hover:bg-blue-600" onClick={() => fetch("/api/historial", { method: "POST" })}>
              <Save /> Guardar
            </Button>
            <div className="grid w-full grid-cols-2 gap-2">
              <Button variant="outline" disabled={measuring || status !== "online"} onClick={() => send(measureMsg())}>
                <ScanSearch /> Medir
              </Button>
              <Button variant="outline" disabled={!measuring || status !== "online"} onClick={() => send(interruptMsg())}>
                <CircleStop /> Interrumpir
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Última medición</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {hasResult ? (
              <div className="space-y-1">
                <p className={isDetected ? "font-semibold text-emerald-500" : "font-semibold text-muted-foreground"}>
                  {isDetected ? "Posible señal de vida" : "Sin señales"}
                </p>
                <p className="text-muted-foreground">
                  Confianza {String(telemetry.result_confidence ?? "—")}% · {String(telemetry.result_source ?? "—")}
                </p>
                <p className="text-xs text-muted-foreground">{String(telemetry.result_time ?? "")}</p>
              </div>
            ) : (
              <p className="text-muted-foreground">Aún no hay mediciones.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Avisos</CardTitle>
          </CardHeader>
          <CardContent>
            {events.length ? (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                {events.map((e, i) => (
                  <li key={e.t + "-" + i} className="flex gap-2">
                    <span className="shrink-0 tabular-nums text-muted-foreground">{new Date(e.t).toLocaleTimeString("es-MX")}</span>
                    <span>{e.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Sin avisos.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

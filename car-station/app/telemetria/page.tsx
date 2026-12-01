"use client";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useRobot } from "@/components/robot-provider";
import { METRICS, SENSOR_MAX_CM } from "@/lib/robot-config";

const outOfRange = (unit: string, v: unknown) => unit === "cm" && typeof v === "number" && (v <= 0 || v >= SENSOR_MAX_CM);

export default function TelemetryPage() {
  const { telemetry, history } = useRobot();
  const known = METRICS.map((m) => m.key);
  const extra = Object.entries(telemetry).filter(([k]) => !known.includes(k));
  const chartData = history.map((h) => {
    const row: Record<string, unknown> = { ...h };
    for (const m of METRICS) if (outOfRange(m.unit, row[m.key])) row[m.key] = null;
    return row;
  });

  return (
    <div className="space-y-4">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {METRICS.map((m) => {
          const v = telemetry[m.key];
          return (
            <Card key={m.key}>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>{m.label}</CardDescription>
                <m.icon className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-semibold tabular-nums">
                  {v === undefined ? "—" : outOfRange(m.unit, v) ? <span className="text-xl">fuera de rango</span> : String(v)}
                  {!outOfRange(m.unit, v) && <span className="ml-1 text-base font-normal text-muted-foreground">{m.unit}</span>}
                </p>
                {m.progress && typeof v === "number" && <Progress value={v} className="mt-3" />}
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {METRICS.map((m) => (
          <Card key={m.key}>
            <CardHeader>
              <CardTitle className="text-base">{m.label}</CardTitle>
              <CardDescription>Últimas {history.length} lecturas</CardDescription>
            </CardHeader>
            <CardContent className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ left: -10, right: 4, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="t" hide />
                  <YAxis width={44} tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" domain={["auto", "auto"]} />
                  <Tooltip
                    labelFormatter={(t) => new Date(t as number).toLocaleTimeString()}
                    formatter={(v) => [`${v} ${m.unit}`, m.label]}
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" }}
                  />
                  <Area type="monotone" dataKey={m.key} stroke={m.color} fill={m.color} fillOpacity={0.15} strokeWidth={2} dot={false} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        ))}
      </section>

      {extra.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Otros datos</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              {extra.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 border-b pb-1">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="tabular-nums">{String(v)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

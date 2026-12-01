"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Deteccion, Lectura, Pagina, Rango, Resumen } from "@/lib/historial";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const PAGE = 50;
const SENSOR_MAX_CM = 200;

const PRESETS = [
  { id: "1h", label: "Última hora" },
  { id: "hoy", label: "Hoy" },
  { id: "24h", label: "24 h" },
  { id: "7d", label: "7 días" },
  { id: "todo", label: "Todo" },
] as const;
type PresetId = (typeof PRESETS)[number]["id"];

const TIPOS: Record<string, { label: string; color: string }> = {
  presencia: { label: "Presencia", color: "#38bdf8" },
  sonido: { label: "Sonido", color: "#a855f7" },
  obstaculo: { label: "Obstáculo", color: "#ef4444" },
  medicion: { label: "Medición", color: "#10b981" },
  aviso: { label: "Aviso", color: "#f59e0b" },
  estado: { label: "Estado", color: "#94a3b8" },
  conexion: { label: "Conexión", color: "#64748b" },
};

type Linea = { key: string; name: string; color: string; dashed?: boolean };
const GRUPOS: Record<string, { label: string; unit: string; step?: boolean; lines: Linea[] }> = {
  laseres: {
    label: "Láseres",
    unit: "cm",
    lines: [
      { key: "dist_frente", name: "Frente", color: "#10b981" },
      { key: "dist_izq", name: "Izquierda", color: "#38bdf8" },
      { key: "dist_der", name: "Derecha", color: "#f59e0b" },
    ],
  },
  microfonos: {
    label: "Micrófonos",
    unit: "",
    lines: [
      { key: "mic_izq", name: "Mic. izquierdo", color: "#a855f7" },
      { key: "mic_der", name: "Mic. derecho", color: "#f472b6" },
      { key: "sonido_nivel", name: "Nivel de sonido", color: "#e5e7eb", dashed: true },
    ],
  },
  presencia: {
    label: "Presencia",
    unit: "",
    step: true,
    lines: [
      { key: "hb100_mov", name: "HB100", color: "#38bdf8" },
      { key: "rcwl_mov", name: "RCWL-0516", color: "#f472b6", dashed: true },
    ],
  },
  hb100: { label: "HB100 crudo", unit: "mV", lines: [{ key: "hb100", name: "HB100", color: "#38bdf8" }] },
  bateria: { label: "Batería", unit: "%", lines: [{ key: "bateria", name: "Batería", color: "#22c55e" }] },
};

const p2 = (n: number) => String(n).padStart(2, "0");
const toInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
const fmtHora = (ms: number, conFecha: boolean) => {
  const d = new Date(ms);
  const hora = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  return conFecha ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${hora}` : hora;
};
const fmtNum = (n: number) => n.toLocaleString("es-MX");
const fmtDur = (ms: number | null) => {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${Math.round(s % 60)} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};
const r0 = (v: number | null, suf = "") => (v === null ? "—" : `${Math.round(v)}${suf}`);
const laser = (v: number | null) => (v === null ? "—" : v > 0 && v < SENSOR_MAX_CM ? `${Math.round(v)}` : "fuera");
const flag = (v: number | null) => (v === null ? "—" : v ? "Sí" : "No");

function resolve(id: PresetId): Rango {
  const now = Date.now();
  if (id === "1h") return { desde: now - HOUR, hasta: now };
  if (id === "24h") return { desde: now - DAY, hasta: now };
  if (id === "7d") return { desde: now - 7 * DAY, hasta: now };
  if (id === "hoy") {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return { desde: d.getTime(), hasta: now };
  }
  return { desde: 0, hasta: now };
}

function useApi<T>(url: string | null) {
  const [state, setState] = useState<{ url: string; data?: T; error?: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    fetch(url)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? r.statusText);
        return body as T;
      })
      .then(
        (data) => { if (alive) setState({ url, data }); },
        (e: unknown) => { if (alive) setState((s) => ({ url, data: s?.data, error: e instanceof Error ? e.message : String(e) })); }
      );
    return () => { alive = false; };
  }, [url]);
  return {
    data: state?.data,
    error: state?.url === url ? state.error : undefined,
    loading: url !== null && state?.url !== url,
  };
}

const noop = () => () => {};

export default function HistorialPage() {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? <Historial /> : <p className="text-sm text-muted-foreground">Cargando…</p>;
}

function Historial() {
  const [preset, setPreset] = useState<PresetId | null>("24h");
  const [rango, setRango] = useState<Rango>(() => resolve("24h"));
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState<"detecciones" | "lecturas">("detecciones");
  const [tipo, setTipo] = useState("");
  const [detOffset, setDetOffset] = useState(0);
  const [lecOffset, setLecOffset] = useState(0);
  const [grupo, setGrupo] = useState("laseres");

  const base = `desde=${rango.desde}&hasta=${rango.hasta}`;
  const resumen = useApi<Resumen>(`/api/historial?vista=resumen&${base}&_=${tick}`);
  const dets = useApi<Pagina<Deteccion>>(
    tab === "detecciones" ? `/api/historial?vista=detecciones&${base}&tipo=${tipo}&offset=${detOffset}&limit=${PAGE}&_=${tick}` : null
  );
  const lecs = useApi<Pagina<Lectura>>(
    tab === "lecturas" ? `/api/historial?vista=lecturas&${base}&offset=${lecOffset}&limit=${PAGE}&_=${tick}` : null
  );

  const changeRango = (r: Rango, p: PresetId | null) => {
    setRango(r);
    setPreset(p);
    setDetOffset(0);
    setLecOffset(0);
  };
  const refresh = () => {
    if (preset) setRango(resolve(preset));
    setTick((t) => t + 1);
  };
  const filtrarTipo = (t: string) => {
    setTab("detecciones");
    setTipo(t);
    setDetOffset(0);
  };

  const r = resumen.data;
  const count = (t: string, s?: string) =>
    (r?.conteos ?? []).filter((c) => c.tipo === t && (s === undefined || c.sensor === s)).reduce((a, c) => a + c.n, 0);
  const span = r?.primera != null && r?.ultima != null ? r.ultima - r.primera : rango.hasta - rango.desde;
  const conFecha = span > DAY || new Date(rango.desde).toDateString() !== new Date(rango.hasta).toDateString();
  const g = GRUPOS[grupo];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Historial</CardTitle>
          <CardDescription>Datos guardados en la base de datos. Elige un rango de tiempo para consultarlos.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <Button key={p.id} size="sm" variant={preset === p.id ? "default" : "outline"} onClick={() => changeRango(resolve(p.id), p.id)}>
                {p.label}
              </Button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Desde
            <input
              type="datetime-local"
              className="h-7 rounded-md border bg-background px-2 text-sm text-foreground"
              value={toInput(rango.desde)}
              onChange={(e) => e.target.value && changeRango({ ...rango, desde: new Date(e.target.value).getTime() }, null)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Hasta
            <input
              type="datetime-local"
              className="h-7 rounded-md border bg-background px-2 text-sm text-foreground"
              value={toInput(rango.hasta)}
              onChange={(e) => e.target.value && changeRango({ ...rango, hasta: new Date(e.target.value).getTime() + 59_999 }, null)}
            />
          </label>
          <Button size="sm" variant="outline" onClick={refresh}>
            <RefreshCw className={cn(resumen.loading && "animate-spin")} /> Actualizar
          </Button>
          {resumen.error && <p className="w-full text-sm text-destructive">No se pudo leer la base de datos: {resumen.error}</p>}
        </CardContent>
      </Card>

      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Presencia HB100" value={count("presencia", "HB100")} color={TIPOS.presencia.color} onClick={() => filtrarTipo("presencia")} />
        <Stat label="Presencia RCWL" value={count("presencia", "RCWL-0516")} color="#f472b6" onClick={() => filtrarTipo("presencia")} />
        <Stat label="Sonidos" value={count("sonido")} color={TIPOS.sonido.color} onClick={() => filtrarTipo("sonido")} />
        <Stat label="Obstáculos" value={count("obstaculo")} color={TIPOS.obstaculo.color} onClick={() => filtrarTipo("obstaculo")} />
        <Stat label="Mediciones" value={count("medicion")} color={TIPOS.medicion.color} onClick={() => filtrarTipo("medicion")} />
        <Stat label="Lecturas" value={r?.lecturas ?? 0} onClick={() => setTab("lecturas")} />
      </section>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Gráfica</CardTitle>
            <CardDescription>
              {r && r.lecturas
                ? `Promedio cada ${fmtDur(r.bucket_ms)} · ${fmtHora(r.primera!, true)} a ${fmtHora(r.ultima!, true)}`
                : "Sin lecturas en este rango"}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1">
            {Object.entries(GRUPOS).map(([k, v]) => (
              <Button key={k} size="xs" variant={grupo === k ? "default" : "outline"} onClick={() => setGrupo(k)}>
                {v.label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="h-72">
          {r && r.serie.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={r.serie} margin={{ left: -10, right: 8, top: 4 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="t"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(t) => fmtHora(t as number, conFecha)}
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                  minTickGap={40}
                />
                <YAxis
                  width={44}
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                  domain={g.step ? [0, 1] : ["auto", "auto"]}
                  ticks={g.step ? [0, 1] : undefined}
                  tickFormatter={g.step ? (v) => (v ? "Sí" : "No") : undefined}
                />
                <Tooltip
                  labelFormatter={(t) => fmtHora(t as number, true)}
                  formatter={(v, name) => [v === null || v === undefined ? "—" : g.step ? (v ? "Sí" : "No") : `${Math.round(Number(v) * 10) / 10} ${g.unit}`, name]}
                  contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" }}
                />
                {g.lines.map((l) => (
                  <Line
                    key={l.key}
                    dataKey={l.key}
                    name={l.name}
                    stroke={l.color}
                    strokeWidth={2}
                    strokeDasharray={l.dashed ? "4 3" : undefined}
                    type={g.step ? "stepAfter" : "monotone"}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <Empty loading={resumen.loading} />
          )}
        </CardContent>
        {r && r.serie.length > 0 && (
          <div className="flex flex-wrap gap-4 px-6 pb-4 text-xs text-muted-foreground">
            {g.lines.map((l) => (
              <span key={l.key} className="flex items-center gap-1.5">
                <span className="h-0.5 w-4" style={{ background: l.color }} /> {l.name}
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1">
            <Button size="sm" variant={tab === "detecciones" ? "default" : "ghost"} onClick={() => setTab("detecciones")}>Detecciones</Button>
            <Button size="sm" variant={tab === "lecturas" ? "default" : "ghost"} onClick={() => setTab("lecturas")}>Lecturas</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tab === "detecciones" && (
              <select
                className="h-7 rounded-md border bg-background px-2 text-sm"
                value={tipo}
                onChange={(e) => filtrarTipo(e.target.value)}
                aria-label="Tipo de detección"
              >
                <option value="">Todos los tipos</option>
                {Object.entries(TIPOS).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            )}
            <a
              href={`/api/historial?vista=${tab}&${base}${tab === "detecciones" ? `&tipo=${tipo}` : ""}&formato=csv`}
              className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[0.8rem] font-medium hover:bg-muted"
            >
              <Download className="size-3.5" /> CSV
            </a>
          </div>
        </CardHeader>
        <CardContent>
          {tab === "detecciones" ? (
            <Tabla
              loading={dets.loading}
              error={dets.error}
              data={dets.data}
              offset={detOffset}
              onPage={setDetOffset}
              head={["Inicio", "Fin", "Duración", "Tipo", "Sensor", "Valor", "Detalle"]}
              row={(d: Deteccion) => (
                <tr key={d.id} className="border-b last:border-0">
                  <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{fmtHora(d.inicio_ts, conFecha)}</td>
                  <td className="whitespace-nowrap pr-3 tabular-nums text-muted-foreground">
                    {d.fin_ts === null ? <span className="text-amber-500">en curso</span> : d.duracion_ms ? fmtHora(d.fin_ts, conFecha) : "—"}
                  </td>
                  <td className="whitespace-nowrap pr-3 tabular-nums">{d.duracion_ms ? fmtDur(d.duracion_ms) : "—"}</td>
                  <td className="pr-3"><TipoBadge tipo={d.tipo} /></td>
                  <td className="whitespace-nowrap pr-3">{d.sensor ?? "—"}</td>
                  <td className="whitespace-nowrap pr-3 tabular-nums">{valorDeteccion(d)}</td>
                  <td className="pr-3 text-muted-foreground">{d.detalle ?? ""}</td>
                </tr>
              )}
            />
          ) : (
            <Tabla
              loading={lecs.loading}
              error={lecs.error}
              data={lecs.data}
              offset={lecOffset}
              onPage={setLecOffset}
              head={["Hora", "Estado", "Batería %", "Frente cm", "Izq. cm", "Der. cm", "HB100", "Mov. HB100", "Mov. RCWL", "Mic. izq.", "Mic. der.", "Sonido"]}
              row={(l: Lectura) => (
                <tr key={l.id} className="border-b last:border-0">
                  <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{l.fecha.slice(conFecha ? 5 : 11, 23)}</td>
                  <td className="whitespace-nowrap pr-3">{l.estado ?? "—"}</td>
                  <td className="pr-3 tabular-nums">{l.bateria === null ? "—" : l.bateria.toFixed(1)}</td>
                  <td className="pr-3 tabular-nums">{laser(l.dist_frente)}</td>
                  <td className="pr-3 tabular-nums">{laser(l.dist_izq)}</td>
                  <td className="pr-3 tabular-nums">{laser(l.dist_der)}</td>
                  <td className="pr-3 tabular-nums">{r0(l.hb100)}</td>
                  <td className={cn("pr-3", l.hb100_mov ? "font-medium text-sky-400" : "text-muted-foreground")}>{flag(l.hb100_mov)}</td>
                  <td className={cn("pr-3", l.rcwl_mov ? "font-medium text-pink-400" : "text-muted-foreground")}>{flag(l.rcwl_mov)}</td>
                  <td className="pr-3 tabular-nums">{r0(l.mic_izq)}</td>
                  <td className="pr-3 tabular-nums">{r0(l.mic_der)}</td>
                  <td className="whitespace-nowrap pr-3 tabular-nums">
                    {l.sonido ? <span className="text-purple-400">{r0(l.sonido_angulo, "°")} · nivel {r0(l.sonido_nivel)}</span> : <span className="text-muted-foreground">No</span>}
                  </td>
                </tr>
              )}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function valorDeteccion(d: Deteccion) {
  if (d.valor === null) return "—";
  if (d.tipo === "presencia") return `${Math.round(d.valor)} mV máx.`;
  if (d.tipo === "sonido") return `nivel ${Math.round(d.valor)}${d.angulo === null ? "" : ` · ${Math.round(d.angulo)}°`}`;
  if (d.tipo === "obstaculo") return `${Math.round(d.valor)} cm mín.`;
  if (d.tipo === "medicion") return `${Math.round(d.valor)} %`;
  return String(d.valor);
}

function TipoBadge({ tipo }: { tipo: string }) {
  const t = TIPOS[tipo] ?? { label: tipo, color: "#94a3b8" };
  return (
    <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-medium" style={{ color: t.color, background: `${t.color}22` }}>
      {t.label}
    </span>
  );
}

function Stat({ label, value, color, onClick }: { label: string; value: number; color?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted/50">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums" style={{ color: value ? color : undefined }}>{fmtNum(value)}</p>
    </button>
  );
}

function Empty({ loading }: { loading: boolean }) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
      {loading ? "Cargando…" : "No hay datos guardados en este rango. Revisa que npm run dev esté corriendo con el robot conectado."}
    </div>
  );
}

function Tabla<T>({
  loading, error, data, offset, onPage, head, row,
}: {
  loading: boolean;
  error?: string;
  data?: Pagina<T>;
  offset: number;
  onPage: (o: number) => void;
  head: string[];
  row: (item: T) => React.ReactNode;
}) {
  if (error) return <p className="text-sm text-destructive">No se pudo leer la base de datos: {error}</p>;
  if (!data || !data.total) return <Empty loading={loading} />;
  const end = Math.min(offset + PAGE, data.total);
  return (
    <div className={cn("transition-opacity", loading && "opacity-60")}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              {head.map((h) => <th key={h} className="whitespace-nowrap py-2 pr-3 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>{data.rows.map(row)}</tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
        <span className="tabular-nums">{fmtNum(offset + 1)}–{fmtNum(end)} de {fmtNum(data.total)}</span>
        <div className="flex gap-1">
          <Button size="icon-sm" variant="outline" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - PAGE))} aria-label="Página anterior">
            <ChevronLeft />
          </Button>
          <Button size="icon-sm" variant="outline" disabled={end >= data.total} onClick={() => onPage(offset + PAGE)} aria-label="Página siguiente">
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}

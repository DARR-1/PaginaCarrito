import { Ear, Mic, Radar, Waves } from "lucide-react";
import { cn } from "@/lib/utils";
import { LASERS, MID_CM, NEAR_CM, SENSOR_MAX_CM } from "@/lib/robot-config";
import type { Telemetry } from "@/components/robot-provider";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const on = (v: unknown) => v === 1 || v === true || v === "1";
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const R = 80;
const f = (n: number) => n.toFixed(1);

const pt = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r];
};
const wedge = (deg: number, half: number, r: number) => {
  const [x1, y1] = pt(deg - half, r);
  const [x2, y2] = pt(deg + half, r);
  return `M0,0 L${f(x1)},${f(y1)} A${r},${r} 0 0 1 ${f(x2)},${f(y2)} Z`;
};
const band = (deg: number, half: number, r0: number, r1: number) => {
  const [ax, ay] = pt(deg - half, r1), [bx, by] = pt(deg + half, r1);
  const [cx, cy] = pt(deg + half, r0), [dx, dy] = pt(deg - half, r0);
  return `M${f(ax)},${f(ay)} A${r1},${r1} 0 0 1 ${f(bx)},${f(by)} L${f(cx)},${f(cy)} A${r0},${r0} 0 0 0 ${f(dx)},${f(dy)} Z`;
};

const SOUND = "#a855f7";
const HB = "#38bdf8";
const RCWL = "#f472b6";
const colorFor = (cm: number | null) =>
  cm === null ? "var(--muted-foreground)" : cm < NEAR_CM ? "var(--destructive)" : cm < MID_CM ? "#f59e0b" : "#10b981";

function readLaser(data: Telemetry, key: string) {
  const raw = num(data[key]);
  const valid = raw !== null && raw > 0 && raw < SENSOR_MAX_CM;
  return { raw, valid, cm: valid ? raw : null };
}

function sideText(deg: number) {
  if (deg < -60) return "izquierda";
  if (deg < -15) return "frente-izquierda";
  if (deg <= 15) return "frente";
  if (deg <= 60) return "frente-derecha";
  return "derecha";
}

export function RadarView({ data }: { data: Telemetry }) {
  const heard = on(data.soundDetected);
  const level = num(data.soundLevel) ?? 0;
  const soundDeg = Math.max(-90, Math.min(90, num(data.soundAngle) ?? 0));
  const micL = num(data.micLeft);
  const micR = num(data.micRight);
  const hb = on(data.hb100Motion);
  const rcwl = on(data.rcwlMotion);

  return (
    <div>
      <svg viewBox="-110 -110 220 220" className="mx-auto w-full max-w-[540px]" role="img" aria-label="Radar con láseres, sonido y presencia">
        <defs>
          <radialGradient id="radar-bg">
            <stop offset="0%" stopColor="#10b981" stopOpacity={0.08} />
            <stop offset="100%" stopColor="#10b981" stopOpacity={0.01} />
          </radialGradient>
        </defs>

        <circle r={R} fill="url(#radar-bg)" />
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <g key={k}>
            <circle r={R * k} fill="none" stroke="var(--border)" strokeWidth={0.4} />
            <text x={1.5} y={-R * k + 4} fontSize={3.5} fill="var(--muted-foreground)">{Math.round(SENSOR_MAX_CM * k)} cm</text>
          </g>
        ))}
        {[0, 45, 90, 135].map((d) => {
          const [x, y] = pt(d, R);
          return <line key={d} x1={-x} y1={-y} x2={x} y2={y} stroke="var(--border)" strokeWidth={0.3} />;
        })}
        {[["Frente", 0], ["Der.", 90], ["Atrás", 180], ["Izq.", -90]].map(([t, d]) => {
          const [x, y] = pt(d as number, R + 7);
          return <text key={t} x={x} y={y + 1.5} fontSize={4} textAnchor="middle" fill="var(--muted-foreground)">{t}</text>;
        })}

        {hb && (
          <circle r={12} fill="none" stroke={HB} strokeWidth={1.2}>
            <animate attributeName="r" values="12;70" dur="1.4s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.9;0" dur="1.4s" repeatCount="indefinite" />
          </circle>
        )}
        {rcwl && (
          <circle r={12} fill="none" stroke={RCWL} strokeWidth={1.2} strokeDasharray="3 2">
            <animate attributeName="r" values="12;55" dur="1.9s" begin="0.4s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.9;0" dur="1.9s" begin="0.4s" repeatCount="indefinite" />
          </circle>
        )}

        {heard && (() => {
          const [lx, ly] = pt(soundDeg, R);
          const op = 0.35 + 0.65 * clamp01(level / 100);
          return (
            <g>
              <path d={band(soundDeg, 14, R + 1, R + 12)} fill={SOUND} opacity={op}>
                <animate attributeName="opacity" values={`${op};${op * 0.4};${op}`} dur="0.8s" repeatCount="indefinite" />
              </path>
              <line x1={0} y1={0} x2={f(lx)} y2={f(ly)} stroke={SOUND} strokeWidth={0.8} strokeDasharray="1.5 2" />
            </g>
          );
        })()}

        {LASERS.map((s) => {
          const { valid, cm } = readLaser(data, s.key);
          const d = valid ? (cm! / SENSOR_MAX_CM) * R : R;
          const c = colorFor(cm);
          const [ex, ey] = pt(s.deg, d);
          const [ax, ay] = pt(s.deg - 12, d), [bx, by] = pt(s.deg + 12, d);
          return (
            <g key={s.key}>
              <path d={wedge(s.deg, 12, d)} fill={c} opacity={valid ? 0.22 : 0.06} />
              <line x1={0} y1={0} x2={f(ex)} y2={f(ey)} stroke={c} strokeWidth={0.6} strokeDasharray={valid ? undefined : "2 2"} />
              {valid && (
                <>
                  <path d={`M${f(ax)},${f(ay)} A${d},${d} 0 0 1 ${f(bx)},${f(by)}`} fill="none" stroke={c} strokeWidth={1.6} strokeLinecap="round" />
                  <text x={ex + (s.deg === 0 ? 0 : s.deg > 0 ? -2 : 2)} y={ey + (s.deg === 0 ? 7 : -3)} fontSize={4.5} fontWeight={600} fill={c}
                    textAnchor={s.deg === 0 ? "middle" : s.deg > 0 ? "end" : "start"}>
                    {Math.round(cm!)}
                  </text>
                </>
              )}
            </g>
          );
        })}

        <rect x={-6} y={-8} width={12} height={16} rx={2.5} fill="var(--card)" stroke="var(--primary)" strokeWidth={1} />
        <polygon points="0,-6 3,-1 -3,-1" fill="var(--primary)" />
        {([[-1, micL], [1, micR]] as const).map(([side, lvl]) => (
          <circle key={side} cx={side * 8.5} cy={1} r={2.2}
            fill={SOUND} fillOpacity={lvl === null ? 0.15 : 0.2 + 0.8 * clamp01(lvl / 100)}
            stroke={SOUND} strokeWidth={0.5} />
        ))}
      </svg>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {LASERS.map((s) => {
          const { raw, valid, cm } = readLaser(data, s.key);
          return (
            <div key={s.key} className="rounded-lg border p-2 text-center">
              <p className="text-xs text-muted-foreground">Láser {s.label.toLowerCase()}</p>
              <p className="text-lg font-semibold tabular-nums" style={{ color: colorFor(cm) }}>
                {raw === null ? "—" : valid ? `${Math.round(raw)} cm` : "fuera de rango"}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border p-3">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="flex items-center gap-1.5 font-medium"><Ear className="size-4" style={{ color: SOUND }} /> Sonido</span>
            <span className={cn("text-xs", heard ? "font-medium" : "text-muted-foreground")} style={heard ? { color: SOUND } : undefined}>
              {heard ? `${sideText(soundDeg)} · ${Math.round(soundDeg)}°` : "en silencio"}
            </span>
          </div>
          <MicBar label="Izq." value={micL} />
          <MicBar label="Der." value={micR} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Presence label="HB100" sub="radar doppler" active={hb} color={HB} icon={<Radar className="size-4" />} />
          <Presence label="RCWL-0516" sub="microondas" active={rcwl} color={RCWL} icon={<Waves className="size-4" />} />
        </div>
      </div>
    </div>
  );
}

function MicBar({ label, value }: { label: string; value: number | null }) {
  const pct = value === null ? 0 : clamp01(value / 100) * 100;
  return (
    <div className="flex items-center gap-2 py-0.5 text-xs">
      <Mic className="size-3 text-muted-foreground" />
      <span className="w-7 text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full transition-[width] duration-150" style={{ width: `${pct}%`, background: SOUND }} />
      </div>
      <span className="w-6 text-right tabular-nums">{value === null ? "—" : Math.round(value)}</span>
    </div>
  );
}

function Presence({ label, sub, active, color, icon }: { label: string; sub: string; active: boolean; color: string; icon: React.ReactNode }) {
  return (
    <div className="flex flex-col justify-center rounded-lg border p-3 transition-colors" style={active ? { borderColor: color, background: `${color}1a` } : undefined}>
      <span className="flex items-center gap-1.5 text-sm font-medium" style={{ color: active ? color : undefined }}>{icon} {label}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
      <span className="mt-1 text-sm font-semibold" style={{ color: active ? color : undefined }}>{active ? "Movimiento" : "En calma"}</span>
    </div>
  );
}

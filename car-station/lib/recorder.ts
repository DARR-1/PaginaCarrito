import { COLUMNS, DB_FILE, fecha, openDb } from "@/lib/db";

type Data = Record<string, unknown>;
type Cell = string | number | null;

const WS = process.env.ROBOT_WS ?? process.env.NEXT_PUBLIC_ROBOT_WS ?? "ws://192.168.4.1/ws";
const SENSOR_MAX_CM = 200;
const NEAR_CM = 20;
const FLUSH_MS = 1000;
const SKIP_EXTRA = new Set(["event", "result_detected", "result_confidence", "result_source", "result_time"]);

const shared = globalThis as { guardar?: () => void };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const on = (v: unknown) => v === 1 || v === true || v === "1";
const cell = (v: unknown): Cell =>
  typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" ? v : null;
const laserCm = (v: unknown) => {
  const n = num(v);
  return n !== null && n > 0 && n < SENSOR_MAX_CM ? n : null;
};
const side = (deg: number | null) =>
  deg === null ? null : deg < -60 ? "izquierda" : deg < -15 ? "frente-izquierda" : deg <= 15 ? "frente" : deg <= 60 ? "frente-derecha" : "derecha";

type Track = {
  tipo: string;
  sensor: string;
  active: (d: Data) => boolean;
  value: (d: Data) => number | null;
  keepMin?: boolean;
  angle?: (d: Data) => number | null;
};

const TRACKS: Track[] = [
  { tipo: "presencia", sensor: "HB100", active: (d) => on(d.hb100Motion), value: (d) => num(d.hb100) },
  { tipo: "presencia", sensor: "RCWL-0516", active: (d) => on(d.rcwlMotion), value: () => null },
  { tipo: "sonido", sensor: "microfonos", active: (d) => on(d.soundDetected), value: (d) => num(d.soundLevel), angle: (d) => num(d.soundAngle) },
  ...([["distFront", "laser_frente"], ["distLeft", "laser_izq"], ["distRight", "laser_der"]] as const).map(([key, sensor]): Track => ({
    tipo: "obstaculo",
    sensor,
    active: (d) => (laserCm(d[key]) ?? Infinity) < NEAR_CM,
    value: (d) => laserCm(d[key]),
    keepMin: true,
  })),
];

type Open = { id: number | bigint; start: number; best: number | null; angle: number | null };

function start() {
  var lastData = "";

  const db = openDb();
  const keys = Object.keys(COLUMNS) as (keyof typeof COLUMNS)[];
  const insertLectura = db.prepare(
    `INSERT INTO lecturas (ts, fecha, ${keys.map((k) => COLUMNS[k]).join(", ")}, extra) VALUES (?, ?, ${keys.map(() => "?").join(", ")}, ?)`
  );
  const insertDet = db.prepare(
    "INSERT INTO detecciones (tipo, sensor, inicio_ts, inicio, fin_ts, fin, duracion_ms, valor, angulo, detalle) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  const closeDet = db.prepare("UPDATE detecciones SET fin_ts = ?, fin = ?, duracion_ms = ?, valor = ?, angulo = ?, detalle = ? WHERE id = ?");

  let latest: Data = {};
  let buffer: Cell[][] = [];
  let lastState: string | null = null;
  let lastResult: string | null = null;
  const open = new Map<Track, Open>();

  const instant = (ts: number, tipo: string, sensor: string | null, valor: number | null, detalle: string | null) =>
    insertDet.run(tipo, sensor, ts, fecha(ts), ts, fecha(ts), 0, valor, null, detalle);

  const flush = () => {
    if (!buffer.length) return;
    const rows = buffer;
    buffer = [];
    db.exec("BEGIN");
    try {
      for (const r of rows) insertLectura.run(...r);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      console.error("[registro] no se pudieron guardar lecturas:", err);
    }
  };

  const closeTrack = (t: Track, o: Open, ts: number) => {
    closeDet.run(ts, fecha(ts), ts - o.start, o.best, o.angle, t.angle ? side(o.angle) : null, o.id);
    open.delete(t);
  };

  const closeAll = (ts: number) => {
    for (const [t, o] of open) closeTrack(t, o, ts);
  };

  const detect = (d: Data, ts: number) => {
    for (const t of TRACKS) {
      const o = open.get(t);
      if (t.active(d)) {
        const v = t.value(d);
        const a = t.angle ? t.angle(d) : null;
        if (!o) {
          const { lastInsertRowid } = insertDet.run(t.tipo, t.sensor, ts, fecha(ts), null, null, null, v, a, t.angle ? side(a) : null);
          open.set(t, { id: lastInsertRowid, start: ts, best: v, angle: a });
        } else if (v !== null && (o.best === null || (t.keepMin ? v < o.best : v > o.best))) {
          o.best = v;
          o.angle = a;
        }
      } else if (o) {
        closeTrack(t, o, ts);
      }
    }

    const state = typeof d.state === "string" ? d.state : null;
    if (state && state !== lastState) {
      instant(ts, "estado", null, null, lastState ? `${lastState} -> ${state}` : state);
      lastState = state;
    }

    if (d.result_time === undefined) {
      lastResult ??= "";
    } else {
      const key = `${d.result_time}|${d.result_detected}|${d.result_confidence}`;
      if (key !== lastResult) {
        const isOld = lastResult === null;
        lastResult = key;
        if (!isOld) {
          const found = on(d.result_detected);
          instant(ts, "medicion", typeof d.result_source === "string" ? d.result_source : null, num(d.result_confidence),
            found ? "posible señal de vida" : "sin señales");
        }
      }
    }
  };  

  const onMessage = (text: string) => {
    lastData = text;
  };

  const saveLastData = () => {
    let msg: Data;
    try {
      msg = JSON.parse(lastData);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    const ts = Date.now();
    const { event, ...rest } = msg;
    if (typeof event === "string" && event) instant(ts, "aviso", null, null, event);

    latest = { ...latest, ...rest };
    const extra = Object.fromEntries(Object.entries(latest).filter(([k]) => !(k in COLUMNS) && !SKIP_EXTRA.has(k)));
    buffer.push([ts, fecha(ts), ...keys.map((k) => cell(latest[k])), Object.keys(extra).length ? JSON.stringify(extra) : null]);
    detect(latest, ts);
  }

 shared.guardar = saveLastData;

  let socket: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let online = false;

  const connect = () => {
    socket = new WebSocket(WS);
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      online = true;
      latest = {};
      instant(Date.now(), "conexion", null, null, "conectado");
      console.log(`[registro] guardando datos de ${WS} en ${DB_FILE}`);
    };
    socket.onmessage = (e) =>
      onMessage(typeof e.data === "string" ? e.data : Buffer.from(new Uint8Array(e.data as ArrayBuffer)).toString("utf8"));
    socket.onclose = () => {
      if (online) {
        const ts = Date.now();
        flush();
        closeAll(ts);
        instant(ts, "conexion", null, null, "desconectado");
        console.log("[registro] robot desconectado, reintentando…");
      }
      online = false;
      retry = setTimeout(connect, 2000);
    };
    socket.onerror = () => socket?.close();
  };

  const timer = setInterval(flush, FLUSH_MS);
  connect();

  process.once("exit", () => {
    clearInterval(timer);
    clearTimeout(retry);
    flush();
    closeAll(Date.now());
    db.close();
  });
}

export function startRecorder() {
  const g = globalThis as { __robotRecorder?: boolean };
  if (g.__robotRecorder || process.env.ROBOT_RECORD === "0") return;
  g.__robotRecorder = true;
  try {
    start();
  } catch (err) {
    console.error("[registro] no se pudo iniciar la base de datos:", err);
  }
}

export function saveLastData() {
  shared.guardar?.();
}

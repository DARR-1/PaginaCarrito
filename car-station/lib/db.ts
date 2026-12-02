import { mkdirSync } from "node:fs";
import path from "node:path";

type Param = string | number | bigint | null;
type Statement = {
  run: (...params: Param[]) => { lastInsertRowid: number | bigint };
  get: (...params: Param[]) => Record<string, unknown> | undefined;
  all: (...params: Param[]) => Record<string, unknown>[];
};
export type Database = { exec: (sql: string) => void; prepare: (sql: string) => Statement; close: () => void };
type SqliteModule = { DatabaseSync: new (file: string) => Database };

const { DatabaseSync } = (process as unknown as { getBuiltinModule: (id: string) => SqliteModule }).getBuiltinModule("node:sqlite");

export const DB_FILE = process.env.ROBOT_DB ?? path.join(process.cwd(), "data", "robot.db");

export const COLUMNS = {
  state: "estado",
  battery: "bateria",
  rssi: "rssi",
  distFront: "dist_frente",
  distLeft: "dist_izq",
  distRight: "dist_der",
  hb100: "hb100",
  hb100Motion: "hb100_mov",
  rcwlMotion: "rcwl_mov",
  micLeft: "mic_izq",
  micRight: "mic_der",
  soundDetected: "sonido",
  soundAngle: "sonido_angulo",
  soundLevel: "sonido_nivel",
  motorL: "motor_izq",
  motorR: "motor_der",
} as const;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS lecturas (
  id            INTEGER PRIMARY KEY,
  ts            INTEGER NOT NULL,
  fecha         TEXT    NOT NULL,
  estado        TEXT,
  bateria       REAL,
  rssi          REAL,
  dist_frente   REAL,
  dist_izq      REAL,
  dist_der      REAL,
  hb100         REAL,
  hb100_mov     INTEGER,
  rcwl_mov      INTEGER,
  mic_izq       REAL,
  mic_der       REAL,
  sonido        INTEGER,
  sonido_angulo REAL,
  sonido_nivel  REAL,
  motor_izq     REAL,
  motor_der     REAL,
  extra         TEXT
);
CREATE INDEX IF NOT EXISTS lecturas_ts ON lecturas (ts);

CREATE TABLE IF NOT EXISTS detecciones (
  id          INTEGER PRIMARY KEY,
  tipo        TEXT    NOT NULL,
  sensor      TEXT,
  inicio_ts   INTEGER NOT NULL,
  inicio      TEXT    NOT NULL,
  fin_ts      INTEGER,
  fin         TEXT,
  duracion_ms INTEGER,
  valor       REAL,
  angulo      REAL,
  detalle     TEXT
);
CREATE INDEX IF NOT EXISTS detecciones_inicio ON detecciones (inicio_ts);
CREATE INDEX IF NOT EXISTS detecciones_tipo ON detecciones (tipo, inicio_ts);
`;

export function openDb() {
  mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const db = new DatabaseSync(DB_FILE);
  db.exec(SCHEMA);
  return db;
}

export function getDb() {
  const g = globalThis as { __robotDbRead?: Database };
  g.__robotDbRead ??= openDb();
  return g.__robotDbRead;
}

export function fecha(ts: number) {
  const d = new Date(ts);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

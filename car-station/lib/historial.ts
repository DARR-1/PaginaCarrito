import { getDb } from "@/lib/db";

const SENSOR_MAX_CM = 200;
const MAX_POINTS = 400;
const MAX_CSV_ROWS = 200_000;

export type Rango = { desde: number; hasta: number };

export type Conteo = { tipo: string; sensor: string | null; n: number; duracion_ms: number | null };
export type Punto = {
  t: number;
  dist_frente: number | null;
  dist_izq: number | null;
  dist_der: number | null;
  mic_izq: number | null;
  mic_der: number | null;
  sonido_nivel: number | null;
  hb100: number | null;
  hb100_mov: number | null;
  rcwl_mov: number | null;
  bateria: number | null;
};
export type Resumen = {
  conteos: Conteo[];
  lecturas: number;
  primera: number | null;
  ultima: number | null;
  serie: Punto[];
  bucket_ms: number;
};
export type Deteccion = {
  id: number;
  tipo: string;
  sensor: string | null;
  inicio_ts: number;
  inicio: string;
  fin_ts: number | null;
  fin: string | null;
  duracion_ms: number | null;
  valor: number | null;
  angulo: number | null;
  detalle: string | null;
};
export type Lectura = {
  id: number;
  ts: number;
  fecha: string;
  estado: string | null;
  bateria: number | null;
  rssi: number | null;
  dist_frente: number | null;
  dist_izq: number | null;
  dist_der: number | null;
  hb100: number | null;
  hb100_mov: number | null;
  rcwl_mov: number | null;
  mic_izq: number | null;
  mic_der: number | null;
  sonido: number | null;
  sonido_angulo: number | null;
  sonido_nivel: number | null;
  motor_izq: number | null;
  motor_der: number | null;
  extra: string | null;
};
export type Pagina<T> = { total: number; rows: T[] };

const laserAvg = (col: string) => `AVG(CASE WHEN ${col} > 0 AND ${col} < ${SENSOR_MAX_CM} THEN ${col} END)`;

export function resumen({ desde, hasta }: Rango): Resumen {
  const db = getDb();
  const conteos = db
    .prepare(
      `SELECT tipo, sensor, COUNT(*) AS n, SUM(duracion_ms) AS duracion_ms
       FROM detecciones WHERE inicio_ts BETWEEN ? AND ?
       GROUP BY tipo, sensor ORDER BY tipo, sensor`
    )
    .all(desde, hasta) as Conteo[];
  const info = db
    .prepare("SELECT COUNT(*) AS n, MIN(ts) AS primera, MAX(ts) AS ultima FROM lecturas WHERE ts BETWEEN ? AND ?")
    .get(desde, hasta) as { n: number; primera: number | null; ultima: number | null };

  const from = info.primera ?? desde;
  const to = info.ultima ?? hasta;
  const bucket = Math.max(1000, Math.ceil((to - from) / MAX_POINTS));
  const serie = info.n
    ? (db
        .prepare(
          `SELECT CAST(ts / ${bucket} AS INTEGER) * ${bucket} AS t,
             ${laserAvg("dist_frente")} AS dist_frente,
             ${laserAvg("dist_izq")} AS dist_izq,
             ${laserAvg("dist_der")} AS dist_der,
             AVG(mic_izq) AS mic_izq,
             AVG(mic_der) AS mic_der,
             MAX(sonido_nivel) AS sonido_nivel,
             MAX(hb100) AS hb100,
             MAX(hb100_mov) AS hb100_mov,
             MAX(rcwl_mov) AS rcwl_mov,
             AVG(bateria) AS bateria
           FROM lecturas WHERE ts BETWEEN ? AND ?
           GROUP BY t ORDER BY t`
        )
        .all(desde, hasta) as Punto[])
    : [];

  return { conteos, lecturas: info.n, primera: info.primera, ultima: info.ultima, serie, bucket_ms: bucket };
}

function detWhere(r: Rango, tipo: string | null, sensor: string | null) {
  const where = ["inicio_ts BETWEEN ? AND ?"];
  const params: (string | number)[] = [r.desde, r.hasta];
  if (tipo) { where.push("tipo = ?"); params.push(tipo); }
  if (sensor) { where.push("sensor = ?"); params.push(sensor); }
  return { sql: where.join(" AND "), params };
}

export function detecciones(r: Rango, tipo: string | null, sensor: string | null, offset: number, limit: number): Pagina<Deteccion> {
  const db = getDb();
  const w = detWhere(r, tipo, sensor);
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM detecciones WHERE ${w.sql}`).get(...w.params) as { total: number };
  const rows = db
    .prepare(`SELECT * FROM detecciones WHERE ${w.sql} ORDER BY inicio_ts DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...w.params, limit, offset) as Deteccion[];
  return { total, rows };
}

export function lecturas(r: Rango, offset: number, limit: number): Pagina<Lectura> {
  const db = getDb();
  const { total } = db.prepare("SELECT COUNT(*) AS total FROM lecturas WHERE ts BETWEEN ? AND ?").get(r.desde, r.hasta) as { total: number };
  const rows = db
    .prepare("SELECT * FROM lecturas WHERE ts BETWEEN ? AND ? ORDER BY ts DESC LIMIT ? OFFSET ?")
    .all(r.desde, r.hasta, limit, offset) as Lectura[];
  return { total, rows };
}

export function csvDetecciones(r: Rango, tipo: string | null, sensor: string | null) {
  const w = detWhere(r, tipo, sensor);
  const rows = getDb()
    .prepare(`SELECT * FROM detecciones WHERE ${w.sql} ORDER BY inicio_ts LIMIT ${MAX_CSV_ROWS}`)
    .all(...w.params);
  return toCsv(rows);
}

export function csvLecturas(r: Rango) {
  const rows = getDb()
    .prepare(`SELECT * FROM lecturas WHERE ts BETWEEN ? AND ? ORDER BY ts LIMIT ${MAX_CSV_ROWS}`)
    .all(r.desde, r.hasta);
  return toCsv(rows);
}

function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
}

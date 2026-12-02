import type { NextRequest } from "next/server";
import { csvDetecciones, csvLecturas, detecciones, lecturas, resumen, type Rango } from "@/lib/historial";
import {saveLastData} from "@/lib/recorder";

const int = (v: string | null, def: number, min: number, max: number) => {
  const n = Number(v);
  return v !== null && v !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : def;
};

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const now = Date.now();
  const rango: Rango = {
    desde: int(q.get("desde"), now - 24 * 3600_000, 0, Number.MAX_SAFE_INTEGER),
    hasta: int(q.get("hasta"), now, 0, Number.MAX_SAFE_INTEGER),
  };
  const tipo = q.get("tipo") || null;
  const sensor = q.get("sensor") || null;
  const offset = int(q.get("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
  const limit = int(q.get("limit"), 100, 1, 1000);
  const vista = q.get("vista") ?? "resumen";
  const csv = q.get("formato") === "csv";

  try {
    if (csv && (vista === "detecciones" || vista === "lecturas")) {
      const body = vista === "detecciones" ? csvDetecciones(rango, tipo, sensor) : csvLecturas(rango);
      return new Response(body, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${vista}-${new Date(rango.desde).toISOString().slice(0, 10)}.csv"`,
        },
      });
    }
    if (vista === "detecciones") return Response.json(detecciones(rango, tipo, sensor, offset, limit));
    if (vista === "lecturas") return Response.json(lecturas(rango, offset, limit));
    if (vista === "resumen") return Response.json(resumen(rango));
    return Response.json({ error: `Vista desconocida: ${vista}` }, { status: 400 });
  } catch (err) {
    console.error("[historial]", err);
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export async function POST() {
  saveLastData();
  return Response.json({ ok: true });
}
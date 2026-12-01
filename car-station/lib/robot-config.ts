import { Battery, Mic, Radar, Ruler, Wifi, type LucideIcon } from "lucide-react";

/*
La página espera recibir un JSON por WebSockets (un frame de texto por mensaje, ~10 por segundo).
No hace falta mandar todos los campos cada vez: la página junta cada mensaje con los valores anteriores.

  {
    "state": "MANEJO",        string   Estado actual de la máquina de estados:
                                       "MANEJO" | "BLOQUEO" | "LECTURA" | "PROCESAMIENTO" | "INTERPRETACION" | "ENVIO" | "ERROR"
                                       Hay que adaptarlos a los reales
    "battery": 87.5,          number   Batería restante en % (0 a 100, puede tener decimales)
    "rssi": -60,              number   Señal Wi-Fi en dBm (entero negativo, más cerca de 0 = mejor)

    "distFront": 120,         number   Distancia del láser frontal en cm (entero)
    "distLeft": 80,           number   Distancia del láser de la izquierda en cm (entero)
    "distRight": 8190,        number   Distancia del láser de la derecha en cm (entero)
                                       0 o un valor de 200 o más (como el 8190 del VL53L0X) = fuera de rango

    "hb100": 30,              number   Lectura cruda del HB100 (solo se usa para la gráfica)
    "hb100Motion": 0,         0 | 1    Si el HB100 detecta movimiento (también acepta true / false)
    "rcwlMotion": 1,          0 | 1    Si el RCWL-0516 detecta movimiento (también acepta true / false)

    "micLeft": 62,            number   Nivel del micrófono izquierdo (0 a 100)
    "micRight": 18,           number   Nivel del micrófono derecho (0 a 100)
    "soundDetected": 1,       0 | 1    Si la STM32 decidió que hubo un sonido
    "soundAngle": -55,        number   De dónde viene el sonido, en grados (entero de -90 a 90):
                                       -90 = izquierda, 0 = frente, 90 = derecha
    "soundLevel": 70,         number   Qué tan fuerte fue el sonido (0 a 100)

    "result_detected": true,  boolean  Resultado de la última medición: si se detectó una señal de vida
    "result_confidence": 85,  number   Confianza del resultado en % (0 a 100)
    "result_source": "HB100", string   Qué sensores dieron el resultado
    "result_time": "14:03:22",string   Hora en que terminó la medición

    "event": "Sonido detectado"  string  Opcional. Aviso puntual: se manda una sola vez y aparece en "Avisos"
  }

Cualquier otro campo no registrado en la tabla de arriba (por ejemplo "motorL", "uptime") se muestra en Telemetría, en "Otros datos".

La página envía estos JSON al robot:
  {"cmd":"move","x":0.5,"y":1}   x, y: number de -1 a 1. y > 0 = adelante, x > 0 = girar a la derecha.
                                 Se repite cada 200 ms mientras se maneja; si pasan ~500 ms sin "move", el robot debe parar.
  {"cmd":"stop"}                 Parar los motores
  {"cmd":"measure"}              Empezar una medición (solo si está en "MANEJO")
  {"cmd":"interrupt"}            Cancelar la medición en curso y volver a "MANEJO"
*/

export const WS_URL = process.env.NEXT_PUBLIC_ROBOT_WS ?? "ws://192.168.4.1/ws";

export const SENSOR_MAX_CM = 200;
export const NEAR_CM = 20;
export const MID_CM = 50;

export const LASERS = [
  { key: "distLeft", deg: -90, label: "Izquierda" },
  { key: "distFront", deg: 0, label: "Frente" },
  { key: "distRight", deg: 90, label: "Derecha" },
] as const;

export const METRICS: {
  key: string; label: string; unit: string; icon: LucideIcon; color: string; progress?: boolean;
}[] = [
  { key: "battery", label: "Batería", unit: "%", icon: Battery, color: "var(--chart-1)", progress: true },
  { key: "rssi", label: "Señal Wi-Fi", unit: "dBm", icon: Wifi, color: "var(--chart-2)" },
  { key: "distFront", label: "Láser frontal", unit: "cm", icon: Ruler, color: "var(--chart-3)" },
  { key: "distLeft", label: "Láser izquierdo", unit: "cm", icon: Ruler, color: "var(--chart-4)" },
  { key: "distRight", label: "Láser derecho", unit: "cm", icon: Ruler, color: "var(--chart-5)" },
  { key: "hb100", label: "Radar HB100", unit: "mV", icon: Radar, color: "var(--chart-1)" },
  { key: "micLeft", label: "Micrófono izquierdo", unit: "", icon: Mic, color: "var(--chart-2)" },
  { key: "micRight", label: "Micrófono derecho", unit: "", icon: Mic, color: "var(--chart-3)" },
];

export const moveMsg = (x: number, y: number) => ({ cmd: "move", x, y });
export const stopMsg = () => ({ cmd: "stop" });
export const measureMsg = () => ({ cmd: "measure" });
export const interruptMsg = () => ({ cmd: "interrupt" });

export const STATES: Record<string, string> = {
  MANEJO: "Manejo libre",
  BLOQUEO: "Bloqueando motores",
  LECTURA: "Leyendo sensores",
  PROCESAMIENTO: "Procesando",
  INTERPRETACION: "Interpretando",
  ENVIO: "Enviando resultado",
  ERROR: "Error",
};

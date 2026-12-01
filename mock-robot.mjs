import { WebSocketServer } from "ws";
import readline from "node:readline";

const PORT = 8080;
const TICK_MS = 100;
const FAILSAFE_MS = 500;
const AMBIENT_EVENTS = true;
const SENSOR_MAX_CM = 200;
const OUT_OF_RANGE = 8190;

const wss = new WebSocketServer({ port: PORT, host: "0.0.0.0" });
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = (v) => Math.round(v * 10) / 10;
const deg2rad = (d) => (d * Math.PI) / 180;

const robot = {
  state: "MANEJO", battery: 100, lowBatWarned: false,
  front: 120, speed: 0, turn: 0, rssi: -55, t0: Date.now(),
  cmd: { x: 0, y: 0 }, lastCmdAt: 0, timers: [], result: {},
  victim: null,
  sound: { until: 0, angle: 0, level: 0 },
  hbUntil: 0, rcwlUntil: 0,
  outUntil: 0,
  wall: { side: null, until: 0 },
  micL: 5, micR: 5,
};
const events = [];
const emit = (text) => { events.push(text); console.log("⚑", text); };

const makeSound = (angle = rand(-90, 90), ms = 3000) => {
  robot.sound = { until: Date.now() + ms, angle: clamp(angle, -90, 90), level: rand(45, 85) };
  emit(`Sonido detectado (${Math.round(angle)}°)`);
};
const makeMotion = (which = "ambos", ms = 3000) => {
  const until = Date.now() + ms;
  if (which !== "rcwl") robot.hbUntil = until;
  if (which !== "hb") robot.rcwlUntil = until;
  emit(which === "ambos" ? "Movimiento detectado" : `Movimiento detectado (${which === "hb" ? "HB100" : "RCWL-0516"})`);
};

const STEPS = [["BLOQUEO", 0], ["LECTURA", 500], ["PROCESAMIENTO", 3500], ["INTERPRETACION", 5000], ["ENVIO", 6000]];
const clearTimers = () => { robot.timers.forEach(clearTimeout); robot.timers = []; };
const later = (ms, fn) => robot.timers.push(setTimeout(fn, ms));
const idle = () => { robot.state = "MANEJO"; robot.victim = null; };

function startMeasurement() {
  if (robot.state !== "MANEJO") return;
  robot.cmd = { x: 0, y: 0 };
  robot.victim = Math.random() < 0.6 ? { angle: rand(-80, 80) } : null;
  const willTimeout = Math.random() < 0.1;
  emit("Medición iniciada");
  for (const [name, at] of STEPS) {
    later(at, () => {
      if (willTimeout && name === "PROCESAMIENTO") return fail("TimeOut: el sensor no respondió");
      robot.state = name;
      if (name === "ENVIO") finish();
    });
  }
  later(6500, idle);
}

function finish() {
  const detected = !!robot.victim;
  robot.result = {
    result_detected: detected,
    result_confidence: Math.round(detected ? rand(70, 95) : rand(5, 30)),
    result_source: detected ? "HB100 + RCWL + micrófonos" : "ninguno",
    result_time: new Date().toLocaleTimeString("es-MX"),
  };
  emit(detected ? "Posible señal de vida detectada" : "Medición terminada: sin señales");
}

function fail(msg) {
  clearTimers();
  robot.state = "ERROR";
  robot.victim = null;
  emit(msg);
  later(1500, idle);
}

function interrupt() {
  if (robot.state === "MANEJO") return;
  clearTimers();
  idle();
  emit("Medición interrumpida por el usuario");
}

let lastBlockedMsg = 0;
function handle(msg) {
  switch (msg.cmd) {
    case "move":
      if (robot.state !== "MANEJO") {
        if ((msg.x || msg.y) && Date.now() - lastBlockedMsg > 2000) { lastBlockedMsg = Date.now(); emit("Movimiento bloqueado durante la medición"); }
        return;
      }
      robot.cmd = { x: clamp(+msg.x || 0, -1, 1), y: clamp(+msg.y || 0, -1, 1) };
      robot.lastCmdAt = Date.now();
      break;
    case "stop": robot.cmd = { x: 0, y: 0 }; break;
    case "measure": startMeasurement(); break;
    case "interrupt": interrupt(); break;
    default: console.log("comando desconocido:", msg);
  }
}

function micLevels(soundOn, angle, level) {
  const s = Math.sin(deg2rad(angle));
  const noise = () => rand(2, 8);
  const L = soundOn ? level * (0.55 - 0.45 * s) + noise() : noise();
  const R = soundOn ? level * (0.55 + 0.45 * s) + noise() : noise();
  robot.micL += (L - robot.micL) * 0.5;
  robot.micR += (R - robot.micR) * 0.5;
  return [clamp(robot.micL, 0, 100), clamp(robot.micR, 0, 100)];
}

const laser = (cm) => (cm >= SENSOR_MAX_CM ? OUT_OF_RANGE : Math.round(cm));

function tick() {
  const now = Date.now();
  const dt = TICK_MS / 1000;
  const t = (now - robot.t0) / 1000;

  if (FAILSAFE_MS && (robot.cmd.x || robot.cmd.y) && now - robot.lastCmdAt > FAILSAFE_MS) {
    robot.cmd = { x: 0, y: 0 };
    emit("Failsafe: sin comandos, motores detenidos");
  }
  if (robot.cmd.y > 0 && robot.front < 12) { robot.cmd.y = 0; emit("Obstáculo muy cerca: frenando"); }

  if (AMBIENT_EVENTS && robot.state === "MANEJO" && Math.random() < 0.01) {
    const r = Math.random();
    r < 0.5 ? makeSound() : makeMotion(r < 0.7 ? "ambos" : r < 0.85 ? "hb" : "rcwl");
  }
  if (Math.random() < 0.003) robot.outUntil = now + 3000;

  const { x, y } = robot.cmd;
  robot.speed += (y * 0.5 - robot.speed) * 0.3;
  robot.turn += x * dt * 2;
  const frontTarget = 130 + 50 * Math.sin(t / 11 + robot.turn);
  robot.front = clamp(robot.front - robot.speed * 100 * dt + (frontTarget - robot.front) * 0.005 + rand(-0.6, 0.6), 3, 230);
  const out = now < robot.outUntil;
  const wall = now < robot.wall.until ? robot.wall.side : null;
  let left = 90 + 70 * Math.sin(t / 7 + robot.turn) + rand(-2, 2);
  let right = 110 + 70 * Math.sin(t / 9 + 1 - robot.turn) + rand(-2, 2);
  if (wall === "izq") left = 12 + rand(-1, 1);
  if (wall === "der") right = 12 + rand(-1, 1);
  if (out) { left = 250; right = 250; }

  robot.battery = robot.battery <= 0 ? 100 : robot.battery - 0.02;
  if (robot.battery > 20) robot.lowBatWarned = false;
  if (robot.battery <= 20 && !robot.lowBatWarned) { robot.lowBatWarned = true; emit("Batería baja"); }
  robot.rssi = clamp(robot.rssi + rand(-2, 2), -85, -40);

  const victim = robot.state === "LECTURA" ? robot.victim : null;
  const soundOn = !!victim || now < robot.sound.until;
  const soundAngle = clamp(victim ? victim.angle + rand(-4, 4) : robot.sound.angle + rand(-3, 3), -90, 90);
  const soundLevel = soundOn ? clamp(victim ? rand(40, 70) : robot.sound.level + rand(-5, 5), 0, 100) : rand(2, 8);
  const [micLeft, micRight] = micLevels(soundOn, soundAngle, soundLevel);
  const hbMotion = !!victim || now < robot.hbUntil;
  const rcwlMotion = !!victim || now < robot.rcwlUntil;

  const payload = {
    state: robot.state,
    battery: r1(robot.battery),
    rssi: Math.round(robot.rssi),
    distFront: laser(robot.front),
    distLeft: laser(clamp(left, 5, 250)),
    distRight: laser(clamp(right, 5, 250)),
    motorL: Math.round(clamp(y + x, -1, 1) * 100),
    motorR: Math.round(clamp(y - x, -1, 1) * 100),
    hb100: Math.round(hbMotion ? rand(150, 500) : rand(15, 35)),
    hb100Motion: hbMotion ? 1 : 0,
    rcwlMotion: rcwlMotion ? 1 : 0,
    micLeft: Math.round(micLeft),
    micRight: Math.round(micRight),
    soundDetected: soundOn ? 1 : 0,
    soundAngle: Math.round(soundOn ? soundAngle : 0),
    soundLevel: Math.round(soundLevel),
    uptime: Math.round(t),
    ...robot.result,
  };
  if (events.length) payload.event = events.shift();

  const text = JSON.stringify(payload);
  for (const c of wss.clients) if (c.readyState === 1) c.send(text);
}

wss.on("connection", (ws) => {
  console.log("Panel conectado");
  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.cmd !== "move") console.log("←", msg);
      handle(msg);
    } catch { console.log("Mensaje no válido:", raw.toString()); }
  });
  ws.on("close", () => { console.log("Panel desconectado"); robot.cmd = { x: 0, y: 0 }; });
});

const HELP = "Comandos: sonido [grados] | izq | der | frente | presencia | hb | rcwl | obstaculo | pared izq|der | fuera | medir | bateria | error";
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const [c, a] = line.trim().toLowerCase().split(/\s+/);
  if (c === "sonido") makeSound(a !== undefined ? +a : rand(-90, 90), 4000);
  else if (c === "izq") makeSound(-80, 4000);
  else if (c === "der") makeSound(80, 4000);
  else if (c === "frente") makeSound(0, 4000);
  else if (c === "presencia") makeMotion("ambos", 4000);
  else if (c === "hb") makeMotion("hb", 4000);
  else if (c === "rcwl") makeMotion("rcwl", 4000);
  else if (c === "obstaculo") robot.front = 15;
  else if (c === "pared") robot.wall = { side: a === "der" ? "der" : "izq", until: Date.now() + 4000 };
  else if (c === "fuera") robot.outUntil = Date.now() + 4000;
  else if (c === "medir") startMeasurement();
  else if (c === "bateria") robot.battery = 19;
  else if (c === "error") fail("TimeOut: el sensor no respondió");
  else if (c) console.log(HELP);
});

setInterval(tick, TICK_MS);
console.log(`Robot simulado en ws://localhost:${PORT}`);
console.log(HELP);

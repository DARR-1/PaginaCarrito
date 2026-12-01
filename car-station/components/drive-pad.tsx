"use client";
import { useEffect, useRef, useState } from "react";

export function DrivePad({ onChange, size = 220 }: { onChange: (x: number, y: number) => void; size?: number }) {
  const base = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const value = useRef<[number, number]>([0, 0]);
  const cb = useRef(onChange);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const r = size / 2;
  const knob = size * 0.36;
  const max = r - knob / 2;

  useEffect(() => { cb.current = onChange; }, [onChange]);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => cb.current(...value.current), 200);
    return () => clearInterval(id);
  }, [active]);

  const update = (e: React.PointerEvent) => {
    const rect = base.current!.getBoundingClientRect();
    let dx = e.clientX - (rect.left + r);
    let dy = e.clientY - (rect.top + r);
    const d = Math.hypot(dx, dy);
    if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max; }
    setPos({ x: dx, y: dy });
    value.current = [+(dx / max).toFixed(2), +(-dy / max).toFixed(2)];
    const now = performance.now();
    if (now - last.current > 50) {
      last.current = now;
      onChange(...value.current);
    }
  };
  const release = () => { setActive(false); setPos({ x: 0, y: 0 }); value.current = [0, 0]; onChange(0, 0); };

  return (
    <div
      ref={base}
      role="application"
      aria-label="Joystick de movimiento"
      className="relative touch-none select-none rounded-full border bg-muted/40"
      style={{ width: size, height: size }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setActive(true); update(e); }}
      onPointerMove={(e) => active && update(e)}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span className="absolute left-1/2 top-0 h-full w-px bg-border" />
      <span className="absolute left-0 top-1/2 h-px w-full bg-border" />
      <div
        className={`absolute rounded-full bg-primary shadow-lg ${active ? "" : "transition-transform duration-150"}`}
        style={{ width: knob, height: knob, left: r - knob / 2, top: r - knob / 2, transform: `translate(${pos.x}px, ${pos.y}px)` }}
      />
    </div>
  );
}

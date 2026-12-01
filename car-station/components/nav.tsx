"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useRobot } from "./robot-provider";

const LINKS = [
  { href: "/", label: "Control" },
  { href: "/telemetria", label: "Telemetría" },
  { href: "/historial", label: "Historial" },
];
const STATUS = {
  online: { text: "Conectado", dot: "bg-emerald-500" },
  connecting: { text: "Conectando…", dot: "bg-amber-500" },
  offline: { text: "Sin conexión", dot: "bg-red-500" },
};

export function Nav() {
  const path = usePathname();
  const { status } = useRobot();
  const s = STATUS[status];
  return (
    <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <div className="flex items-center gap-2 font-semibold">
          <Bot className="size-5 text-primary" /> Samalapipa
        </div>
        <nav className="flex gap-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm transition-colors",
                path === l.href ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <Badge variant="outline" className="ml-auto gap-2">
          <span className={cn("size-2 rounded-full", s.dot)} />
          {s.text}
        </Badge>
      </div>
    </header>
  );
}

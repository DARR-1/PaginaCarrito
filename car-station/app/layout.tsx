import type { Metadata } from "next";
import "./globals.css";
import { RobotProvider } from "@/components/robot-provider";
import { Nav } from "@/components/nav";
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = { title: "Panel del robot" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={cn("dark", "font-sans", geist.variable)}>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <RobotProvider>
          <Nav />
          <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
        </RobotProvider>
      </body>
    </html>
  );
}

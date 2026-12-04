import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "pleep·peep — от наблюдений к идеям",
  description: "Рабочее пространство для анализа контента и создания новых идей с личным профилем и синхронизацией Supabase.",
  icons: { icon: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/pleep.svg` },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="antialiased" data-scroll-behavior="smooth">
      <body><AppShell>{children}</AppShell></body>
    </html>
  );
}

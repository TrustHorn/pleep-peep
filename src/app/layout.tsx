import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "pleep·peep — от наблюдений к идеям",
  description: "Рабочее пространство для анализа контента и создания новых идей с личным профилем и синхронизацией Supabase.",
  icons: { icon: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/pleep.svg` },
};

// Выполняется до гидрации: применяет сохранённую тему, чтобы страница не мигала светлой.
const themeScript = `(function(){try{var t=localStorage.getItem("pleep-peep:theme-hint")||"dark";if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";var r=document.documentElement;r.setAttribute("data-theme",t);if(t==="dark")r.classList.add("dark");}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="antialiased" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }}/></head>
      <body><AppShell>{children}</AppShell></body>
    </html>
  );
}

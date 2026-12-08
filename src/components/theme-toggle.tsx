"use client";

import { useEffect } from "react";
import { Icon } from "./ui";
import { useUserState } from "./auth-context";
import { useBrowserReady } from "@/lib/browser-storage";

export type Theme = "light" | "dark" | "system";

export const THEME_HINT_KEY = "pleep-peep:theme-hint";

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  // Подсказка для inline-скрипта в layout: тема ставится до первой отрисовки, без мигания.
  try { localStorage.setItem(THEME_HINT_KEY, theme); } catch { /* хранилище недоступно — тема всё равно применится */ }
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
    root.setAttribute("data-theme", "dark");
  } else if (theme === "light") {
    root.classList.remove("dark");
    root.setAttribute("data-theme", "light");
  } else {
    const isDark = typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (isDark) {
      root.classList.add("dark");
      root.setAttribute("data-theme", "dark");
    } else {
      root.classList.remove("dark");
      root.setAttribute("data-theme", "light");
    }
  }
}

export function ThemeToggle() {
  const ready = useBrowserReady();
  const [theme, setTheme] = useUserState<Theme>("theme", "dark");

  useEffect(() => {
    if (ready) {
      applyTheme(theme);
    }
  }, [ready, theme]);

  function toggle() {
    const next: Theme = theme === "light" ? "dark" : theme === "dark" ? "system" : "light";
    setTheme(next);
    applyTheme(next);
  }

  if (!ready) {
    return (
      <button className="rounded-lg p-2 text-muted hover:bg-soft" aria-label="Сменить тему">
        <Icon name="sun" size={18} />
      </button>
    );
  }

  return (
    <button
      onClick={toggle}
      className="rounded-lg p-2 text-muted hover:bg-soft hover:text-ink transition-colors"
      aria-label={`Тема оформления: ${theme === "dark" ? "Тёмная" : theme === "light" ? "Светлая" : "Системная"}`}
      title={`Тема: ${theme === "dark" ? "Тёмная" : theme === "light" ? "Светлая" : "Системная"} (клик для переключения)`}
    >
      {theme === "dark" ? (
        <Icon name="moon" size={18} className="text-accent" />
      ) : theme === "system" ? (
        <Icon name="monitor" size={18} className="text-[#849a75]" />
      ) : (
        <Icon name="sun" size={18} />
      )}
    </button>
  );
}

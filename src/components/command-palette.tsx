"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon, Modal } from "./ui";
import { useCompetitorAccounts } from "./competitor-context";
import { useAuth } from "./auth-context";

type CommandItem = {
  id: string;
  label: string;
  category: "Разделы" | "Действия" | "Конкуренты";
  icon: string;
  href?: string;
  action?: () => void;
  badge?: string;
};

export function CommandPalette({
  open,
  onClose,
  onOpenMusic,
  onOpenActivity,
}: {
  open: boolean;
  onClose: () => void;
  onOpenMusic?: () => void;
  onOpenActivity?: () => void;
}) {
  const [accounts] = useCompetitorAccounts();
  const { user } = useAuth();
  const [query, setQuery] = useState("");

  const staticItems: CommandItem[] = [
    { id: "dash", label: "Обзор проекта (Дашборд)", category: "Разделы", icon: "grid", href: "/dashboard" },
    { id: "cal", label: "Календарь контента и согласование", category: "Разделы", icon: "calendar", href: "/calendar", badge: "New" },
    { id: "comp", label: "Сравнение двух аккаунтов", category: "Разделы", icon: "columns", href: "/compare", badge: "New" },
    { id: "insp", label: "Доска вдохновения и референсы", category: "Разделы", icon: "lightbulb", href: "/inspiration", badge: "New" },
    { id: "competitors", label: "Аккаунты и конкуренты", category: "Разделы", icon: "users", href: "/competitors" },
    { id: "posts", label: "Публикации и загрузка CSV", category: "Разделы", icon: "list", href: "/posts" },
    { id: "projects", label: "Проекты", category: "Разделы", icon: "folder", href: "/projects" },
    { id: "chat", label: "Созвоны и чат команды", category: "Разделы", icon: "message", href: "/chat" },
    { id: "analytics", label: "Аналитика публикаций", category: "Разделы", icon: "chart", href: "/analytics" },
    { id: "comments", label: "Анализ комментариев", category: "Разделы", icon: "message", href: "/comments" },
    { id: "hashtags", label: "Хештеги", category: "Разделы", icon: "hash", href: "/hashtags" },
    { id: "ai", label: "AI-студия сценариев", category: "Разделы", icon: "sparkles", href: "/ai-studio" },
    { id: "video", label: "Видеостудия и раскадровки", category: "Разделы", icon: "video", href: "/video-studio" },
    { id: "reports", label: "AI Summary отчёты", category: "Разделы", icon: "file", href: "/reports" },
    { id: "team", label: "Команда и права", category: "Разделы", icon: "user", href: "/team" },
    { id: "support", label: "Поддержка", category: "Разделы", icon: "help", href: "/support" },
    { id: "settings", label: "Настройки проекта", category: "Разделы", icon: "settings", href: "/settings" },
    { id: "admin", label: "Администрирование", category: "Разделы", icon: "shield", href: "/admin" },

    // Быстрые действия
    {
      id: "act-ai",
      label: "Создать новый сценарий в AI-студии",
      category: "Действия",
      icon: "sparkles",
      href: "/ai-studio",
      badge: "AI",
    },
    {
      id: "act-cal",
      label: "Запланировать ролик в календарь",
      category: "Действия",
      icon: "plus",
      href: "/calendar",
    },
    {
      id: "act-log",
      label: "Открыть журнал действий команды",
      category: "Действия",
      icon: "clock",
      action: () => {
        onClose();
        onOpenActivity?.();
      },
    },
    {
      id: "act-music",
      label: "Открыть музыкальный плеер YouTube",
      category: "Действия",
      icon: "music",
      action: () => {
        onClose();
        onOpenMusic?.();
      },
    },
  ];

  const competitorItems: CommandItem[] = accounts.map((acc) => ({
    id: `acc-${acc.id}`,
    label: `${acc.name} (@${acc.handle}) — ${acc.platform}`,
    category: "Конкуренты",
    icon: acc.platform === "TikTok" ? "tiktok" : "instagram",
    href: "/competitors",
  }));

  const allItems = [...staticItems.filter((item) => item.id !== "admin" || user?.role === "admin"), ...competitorItems];
  const filtered = query.trim()
    ? allItems.filter((i) => i.label.toLowerCase().includes(query.toLowerCase()))
    : allItems;

  const categories: ("Действия" | "Разделы" | "Конкуренты")[] = ["Действия", "Разделы", "Конкуренты"];

  const handleClose = () => {
    setQuery("");
    onClose();
  };

  return (
    <Modal open={open} onClose={handleClose} title="Командная строка и поиск">
      <div className="space-y-4">
        <div className="relative">
          <Icon name="search" size={18} className="absolute left-3.5 top-3.5 text-muted" />
          <input
            id="command-palette-input"
            autoFocus
            className="input pl-10 pr-12 text-sm"
            placeholder="Куда перейти или что сделать? (например, календарь, сравнить, музыка)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="absolute right-3.5 top-3 rounded border border-border bg-soft px-1.5 py-0.5 text-xs font-semibold text-muted">
            Esc
          </kbd>
        </div>

        <div className="max-h-[420px] space-y-4 overflow-y-auto pr-1 scrollbar-soft">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted">
              Ничего не найдено по запросу «{query}». Попробуйте «календарь», «сравнение» или «AI».
            </div>
          ) : (
            categories.map((cat) => {
              const catItems = filtered.filter((i) => i.category === cat);
              if (catItems.length === 0) return null;
              return (
                <div key={cat} className="space-y-1.5">
                  <p className="px-2 text-xs font-bold uppercase tracking-wider text-muted">{cat}</p>
                  <div className="space-y-1">
                    {catItems.map((item) => {
                      if (item.action) {
                        return (
                          <button
                            key={item.id}
                            onClick={item.action}
                            className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-xs text-ink transition-colors hover:bg-soft"
                          >
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-soft text-accent">
                              <Icon name={item.icon} size={15} />
                            </span>
                            <span className="flex-1 font-medium">{item.label}</span>
                            {item.badge && (
                              <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[11px] font-bold text-accent">
                                {item.badge}
                              </span>
                            )}
                            <Icon name="arrow-right" size={13} className="text-muted" />
                          </button>
                        );
                      }
                      return (
                        <Link
                          key={item.id}
                          href={item.href || "#"}
                          onClick={onClose}
                          className="flex items-center gap-3 rounded-xl p-2.5 text-xs text-ink transition-colors hover:bg-soft"
                        >
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-soft text-[#6b7762]">
                            <Icon name={item.icon} size={15} />
                          </span>
                          <span className="flex-1 font-medium">{item.label}</span>
                          {item.badge && (
                            <span className="rounded bg-[#e1e8d9] px-1.5 py-0.5 text-[11px] font-bold text-[#5c774a]">
                              {item.badge}
                            </span>
                          )}
                          <Icon name="arrow-right" size={13} className="text-muted" />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted">
          <span>Навигация и быстрый поиск</span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-border bg-soft px-1.5 py-0.5 text-xs">Ctrl</kbd>+
            <kbd className="rounded border border-border bg-soft px-1.5 py-0.5 text-xs">K</kbd> для вызова в любой момент
          </span>
        </div>
      </div>
    </Modal>
  );
}

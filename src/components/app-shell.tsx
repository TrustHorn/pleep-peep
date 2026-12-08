"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Brand, Icon, Modal } from "./ui";
import { CompetitorProvider } from "./competitor-context";
import { ProjectProvider } from "./project-context";
import { AuthProvider, StorageNotice, useAuth, useUserState } from "./auth-context";
import { DateRangePicker } from "./date-range-picker";
import { MusicPlayer } from "./music-player";
import { CommandPalette } from "./command-palette";
import { ThemeToggle } from "./theme-toggle";
import { ActivityLogModal } from "./activity-log-modal";
import { DEFAULT_DATE_RANGE, dateRangeDays, isValidDateRange, type DateRange } from "@/lib/date-range";

const WorkspaceContext = createContext<{ period: string; dateRange: DateRange; toast: (message: string) => void }>({ period: "30", dateRange: DEFAULT_DATE_RANGE, toast: () => {} });
export const useWorkspace = () => useContext(WorkspaceContext);
type NavItem = { href: string; label: string; icon: string; group: string; adminOnly?: boolean };
const navigationGroups = ["Обзор", "Контент", "Анализ", "Аккаунт"];
const navigation: NavItem[] = [
  { href: "/dashboard", label: "Обзор проекта", icon: "grid", group: "Обзор" },
  { href: "/projects", label: "Проекты", icon: "folder", group: "Обзор" },
  { href: "/calendar", label: "Календарь", icon: "calendar", group: "Контент" },
  { href: "/inspiration", label: "Вдохновение", icon: "lightbulb", group: "Контент" },
  { href: "/ai-studio", label: "AI-студия", icon: "sparkles", group: "Контент" },
  { href: "/video-studio", label: "Видеостудия", icon: "video", group: "Контент" },
  { href: "/reports", label: "AI Summary", icon: "file", group: "Контент" },
  { href: "/competitors", label: "Конкуренты", icon: "users", group: "Анализ" },
  { href: "/compare", label: "Сравнение", icon: "columns", group: "Анализ" },
  { href: "/analytics", label: "Аналитика", icon: "chart", group: "Анализ" },
  { href: "/comments", label: "Комментарии", icon: "message", group: "Анализ" },
  { href: "/hashtags", label: "Хештеги", icon: "hash", group: "Анализ" },
  { href: "/team", label: "Команда", icon: "user", group: "Аккаунт" },
  { href: "/support", label: "Поддержка", icon: "help", group: "Аккаунт" },
  { href: "/settings", label: "Настройки", icon: "settings", group: "Аккаунт" },
  { href: "/admin", label: "Администрирование", icon: "shield", group: "Аккаунт", adminOnly: true },
  { href: "/profile", label: "Мой профиль", icon: "user", group: "Аккаунт" },
];
const authRoutes = ["/login", "/register"];

export function AppShell({ children }: { children: ReactNode }) {
  return <AuthProvider><CompetitorProvider><ProjectProvider><WorkspaceShell>{children}</WorkspaceShell><StorageNotice/></ProjectProvider></CompetitorProvider></AuthProvider>;
}

function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, ready, logout } = useAuth();
  const current = navigation.find((item) => pathname.startsWith(item.href)) ?? navigation[0];
  const isAuth = authRoutes.some((route) => pathname.startsWith(route));
  const [storedDateRange, setDateRange] = useUserState<DateRange>("date-range", DEFAULT_DATE_RANGE);
  const [workspace] = useUserState("workspace-settings", { name: "SLOW Coffee", niche: "Кофейня · Алматы", base: "views", period: "30" });
  const dateRange = isValidDateRange(storedDateRange) ? storedDateRange : DEFAULT_DATE_RANGE;
  const period = String(dateRangeDays(dateRange));
  const [mobileMenu, setMobileMenu] = useState(false);
  const [about, setAbout] = useState(false);
  const [commandPalette, setCommandPalette] = useState(false);
  const [activityLog, setActivityLog] = useState(false);
  const [music, setMusic] = useState(false);
  const [notification, setNotification] = useState<{ text: string; id: number } | null>(null);
  const toast = useCallback((text: string) => setNotification({ text, id: Date.now() }), []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPalette((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => setNotification(null), 4200);
    return () => clearTimeout(timer);
  }, [notification]);

  if (!ready) return <p role="status" className="p-8 text-sm text-muted">Загружаем ваше пространство…</p>;
  if (isAuth) return <>{children}</>;
  const initials = user ? user.name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() : "SC";
  async function signOut() {
    try { await logout(); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Не удалось выйти из аккаунта."); }
  }

  const visibleNavigation = navigation.filter((item) => !item.adminOnly || user?.role === "admin");
  const navLinks = (close?: () => void) => <nav aria-label="Главная навигация" className="space-y-5">{navigationGroups.map((group) => {
    const items = visibleNavigation.filter((item) => item.group === group);
    if (!items.length) return null;
    return <div key={group}><p className="mb-1.5 px-3.5 text-xs font-semibold tracking-wide text-muted/70 uppercase">{group}</p><div className="space-y-0.5">{items.map((item) =>
      <Link key={item.href} href={item.href} onClick={close} aria-current={current.href === item.href ? "page" : undefined} className="sidebar-link flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-muted hover:bg-soft hover:text-ink">
        <Icon name={item.icon} size={18}/><span className="flex-1">{item.label}</span>
        {item.icon === "sparkles" && <span className="rounded bg-[#e1e8d9] px-1.5 py-0.5 text-xs font-bold tracking-wider text-[#658053]">AI</span>}
      </Link>)}</div></div>;
  })}</nav>;

  return <WorkspaceContext.Provider value={{ period, dateRange, toast }}>
    <a href="#main-content" className="fixed -top-20 left-4 z-100 rounded-xl bg-ink px-4 py-3 text-white focus:top-4">К содержимому</a>
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[230px] flex-col border-r border-border bg-surface lg:flex">
      <Link href="/" className="px-6 pt-8 pb-8" aria-label="pleep-peep — обзор"><Brand/></Link>
      <div className="mx-5 mb-8 flex items-center gap-2.5 rounded-xl border border-border bg-canvas p-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#ece6d7] text-[#73654d]"><Icon name="coffee" size={20}/></span>
        <div><p className="text-xs font-semibold">{workspace.name}</p><p className="mt-1 text-xs text-muted">{workspace.niche}</p></div><span className="ml-auto h-1.5 w-1.5 rounded-full bg-positive"/>
      </div>
      <div className="scrollbar-soft min-h-0 overflow-y-auto px-4">{navLinks()}</div>
      <div className="flex-1"/>
      <div className="mx-5 mb-5 overflow-hidden rounded-2xl bg-sand p-4">
        <div className="mb-3 flex items-center gap-1 text-accent"><Icon name="sparkles" size={20}/><span className="h-px flex-1 bg-[#ddd5c5]"/></div>
        <p className="text-[15px] leading-[1.45] font-semibold tracking-tight">Чуть больше данных.<br/>Гораздо больше идей.</p>
        <Link href="/ai-studio" className="mt-4 flex items-center justify-between text-xs font-semibold text-[#8a704e]">Вдохновиться<Icon name="arrow-up-right" size={15}/></Link>
      </div>
      <button onClick={() => setAbout(true)} className="mx-5 mb-4 flex items-center gap-2.5 rounded-xl p-2 text-left text-xs text-muted hover:bg-soft"><Icon name="info" size={17}/>О демо-пространстве</button>
      <Link href="/profile" className="mx-5 flex items-center gap-2.5 border-t border-border py-5"><span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-ink text-xs font-semibold text-white">{user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover"/> : initials}</span><div className="min-w-0"><p className="truncate text-xs font-semibold">{user?.name ?? "Команда SLOW"}</p><p className="mt-1 truncate text-xs text-muted">{user?.email ?? "Демо-пространство"}</p></div></Link>
    </aside>
    <div className="min-h-screen lg:ml-[230px]">
      <header className="flex h-[78px] items-center justify-between gap-3 border-b border-border bg-surface/90 px-5 sm:px-8 xl:px-10">
        <div className="flex items-center gap-3"><button onClick={() => setMobileMenu(true)} aria-label="Открыть меню" className="rounded-lg p-2 hover:bg-soft lg:hidden"><Icon name="menu"/></button><span className="hidden text-xs text-muted sm:inline">Моё пространство</span><Icon name="chevron-right" size={13} className="hidden text-[#b2b8ac] sm:block"/><span className="text-xs font-medium">{current.label}</span></div>
        <div className="flex items-center gap-2 sm:gap-3">
          <button onClick={() => setAbout(true)} className="hidden items-center gap-1.5 text-xs text-muted md:flex"><span className="h-1.5 w-1.5 rounded-full bg-accent"/>Демо-данные</button>
          <button
            onClick={() => setCommandPalette(true)}
            className="flex items-center gap-2 rounded-xl border border-border bg-canvas/80 px-2.5 py-1.5 text-xs text-muted hover:border-[#b9c1b4] hover:text-ink transition-colors"
            aria-label="Командная строка и поиск (Ctrl+K)"
          >
            <Icon name="search" size={15}/>
            <span className="hidden xl:inline text-xs">Поиск по сайту…</span>
            <kbd className="hidden sm:inline-block rounded border border-border bg-soft px-1 text-[11px] font-semibold text-muted">Ctrl K</kbd>
          </button>
          <button
            onClick={() => setActivityLog(true)}
            className="rounded-lg p-2 text-muted hover:bg-soft hover:text-ink transition-colors"
            aria-label="Журнал действий команды"
            title="Журнал действий команды"
          >
            <Icon name="clock" size={18}/>
          </button>
          <ThemeToggle/>
          <button onClick={() => setMusic((open) => !open)} aria-pressed={music} aria-label={music ? "Закрыть музыку" : "Открыть музыку"} className={`rounded-lg p-2 hover:bg-soft ${music ? "text-accent" : "text-muted"}`} title="Музыкальный плеер"><Icon name="music" size={18}/></button>
          <DateRangePicker value={dateRange} onChange={setDateRange}/>
          <span className="hidden h-7 w-px bg-border sm:block"/><Link href="/profile" className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-soft text-xs font-semibold text-ink" aria-label={user?.name ?? "Демо-пространство"}>{user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover"/> : initials}</Link>{user ? <button className="text-xs text-muted hover:text-accent" onClick={signOut}>Выйти</button> : <Link href="/login" className="text-xs font-semibold text-accent">Войти</Link>}
        </div>
      </header>
      <main id="main-content" className="page-enter mx-auto max-w-[1510px] px-5 pt-8 pb-8 sm:px-8 xl:px-10">
        <div key={user?.id ?? "demo"}>{children}</div>
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5 text-xs text-muted"><span>pleep·peep <span className="mx-1.5">/</span> от наблюдений к идеям</span><span>Учебное пространство · демонстрационная выборка</span></footer>
      </main>
    </div>
    {music && <MusicPlayer key={user?.id ?? "demo"} onClose={() => setMusic(false)} toast={toast}/>}
    <CommandPalette
      open={commandPalette}
      onClose={() => setCommandPalette(false)}
      onOpenMusic={() => setMusic(true)}
      onOpenActivity={() => setActivityLog(true)}
    />
    <ActivityLogModal open={activityLog} onClose={() => setActivityLog(false)}/>
    <Modal open={mobileMenu} onClose={() => setMobileMenu(false)} title="Ваше пространство"><div className="mb-6"><Brand/></div>{navLinks(() => setMobileMenu(false))}{user ? <button onClick={() => { signOut(); setMobileMenu(false); }} className="btn btn-secondary mt-5 w-full">Выйти</button> : <Link href="/login" onClick={() => setMobileMenu(false)} className="btn btn-secondary mt-5 w-full">Войти</Link>}</Modal>
    <Modal open={about} onClose={() => setAbout(false)} title="Место для хороших идей" description="Локальный прототип pleep-peep по техническому заданию проекта.">
      <div className="space-y-4 text-[13px] leading-7 text-muted"><p>Исследуйте демонстрационную выборку, сравнивайте аккаунты и собирайте сценарии для своего контента.</p><div className="rounded-xl bg-canvas p-4"><p className="font-semibold text-ink">Всё под рукой</p><p>Все разделы, учебные показатели и шаблоны сценариев. Аккаунты социальных сетей не подключаются. Черновики и настройки синхронизируются через Supabase.</p></div><p>Период учебной выборки: август — октябрь 2026. Новые аккаунты добавляются без метрик, пока нет исходных данных.</p></div>
      <button onClick={() => setAbout(false)} className="btn btn-primary mt-6 w-full">Понятно, начнём<Icon name="arrow-right" size={16}/></button>
    </Modal>
    {notification && <div role="status" className="fixed right-4 bottom-5 left-4 z-50 flex items-center gap-3 rounded-2xl bg-ink px-5 py-4 text-xs text-white shadow-xl sm:left-auto sm:max-w-md"><span className="text-[#afc799]"><Icon name="check" size={18}/></span><span className="flex-1">{notification.text}</span><button onClick={() => setNotification(null)} aria-label="Закрыть уведомление" className="ml-3 rounded p-1 text-white/60 hover:text-white"><Icon name="close" size={15}/></button></div>}
  </WorkspaceContext.Provider>;
}

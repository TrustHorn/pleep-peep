"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
import { WorkspaceProvider, useWorkspaceAccess, useWorkspaceState } from "./workspace-context";
import { WorkspaceSwitcher } from "./workspace-switcher";
import { CallProvider } from "./call-context";
import { SpotifyProvider, useSpotify } from "./spotify-player";
import { DEFAULT_SETTINGS } from "@/lib/workspace-settings";
import { dateRangeDays, isValidDateRange, presetDateRange, type DateRange } from "@/lib/analytics";

const DEFAULT_DATE_RANGE = presetDateRange(30);

const WorkspaceContext = createContext<{ period: string; dateRange: DateRange; toast: (message: string) => void }>({ period: "30", dateRange: DEFAULT_DATE_RANGE, toast: () => {} });
export const useWorkspace = () => useContext(WorkspaceContext);
type NavItem = { href: string; label: string; icon: string; group: string; adminOnly?: boolean; badge?: string };
const navigationGroups = ["Работа", "Анализ", "Создание", "Команда"];
const navigation: NavItem[] = [
  { href: "/dashboard", label: "Обзор проекта", icon: "grid", group: "Работа" },
  { href: "/projects", label: "Проекты", icon: "folder", group: "Работа" },
  { href: "/calendar", label: "Календарь", icon: "calendar", group: "Работа" },
  { href: "/chat", label: "Созвоны и чат", icon: "message", group: "Работа" },
  { href: "/competitors", label: "Аккаунты", icon: "instagram", group: "Анализ" },
  { href: "/posts", label: "Публикации", icon: "list", group: "Анализ" },
  { href: "/analytics", label: "Аналитика", icon: "chart", group: "Анализ" },
  { href: "/compare", label: "Сравнение", icon: "columns", group: "Анализ" },
  { href: "/comments", label: "Комментарии", icon: "message", group: "Анализ" },
  { href: "/hashtags", label: "Хештеги", icon: "hash", group: "Анализ" },
  { href: "/inspiration", label: "Вдохновение", icon: "lightbulb", group: "Создание" },
  { href: "/ai-studio", label: "AI-студия", icon: "sparkles", group: "Создание", badge: "AI" },
  { href: "/video-studio", label: "Видеостудия", icon: "video", group: "Создание" },
  { href: "/reports", label: "AI Summary", icon: "file", group: "Создание", badge: "AI" },
  { href: "/people", label: "Коллеги", icon: "users", group: "Команда" },
  { href: "/team", label: "Участники и роли", icon: "user", group: "Команда" },
  { href: "/settings", label: "Настройки", icon: "settings", group: "Команда" },
  { href: "/support", label: "Поддержка", icon: "help", group: "Команда" },
  { href: "/admin", label: "Администрирование", icon: "shield", group: "Команда", adminOnly: true },
];
/** Страницы, которые считают показатели за период: только на них в шапке выбор дат. */
const periodPages = ["/dashboard", "/analytics", "/comments", "/compare", "/competitors", "/hashtags", "/posts", "/reports", "/projects/view"];
type SidebarPrefs = { collapsed: boolean; closedGroups: string[] };
const DEFAULT_SIDEBAR: SidebarPrefs = { collapsed: false, closedGroups: [] };
const authRoutes = ["/login", "/register"];

function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => { router.replace(to); }, [router, to]);
  return <p role="status" className="p-8 text-sm text-muted">Перенаправляем…</p>;
}

export function AppShell({ children }: { children: ReactNode }) {
  return <AuthProvider><WorkspaceProvider><CompetitorProvider><ProjectProvider><CallProvider><SpotifyProvider><WorkspaceShell>{children}</WorkspaceShell></SpotifyProvider></CallProvider><StorageNotice/></ProjectProvider></CompetitorProvider></WorkspaceProvider></AuthProvider>;
}

function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, ready, logout } = useAuth();
  const extraPages: { href: string; label: string; activeHref: string }[] = [{ href: "/profile", label: "Мой профиль", activeHref: "" }, { href: "/u", label: "Профиль коллеги", activeHref: "/people" }];
  const navMatch = navigation.find((item) => pathname.startsWith(item.href));
  const extraMatch = extraPages.find((page) => pathname === page.href || pathname.startsWith(`${page.href}/`));
  const current = navMatch ? { label: navMatch.label, activeHref: navMatch.href } : extraMatch ? { label: extraMatch.label, activeHref: extraMatch.activeHref } : { label: navigation[0].label, activeHref: navigation[0].href };
  const showPeriod = periodPages.some((page) => pathname.startsWith(page));
  const isAuth = authRoutes.some((route) => pathname.startsWith(route));
  const [storedDateRange, setDateRange] = useUserState<DateRange>("date-range", DEFAULT_DATE_RANGE);
  const [workspace] = useWorkspaceState("workspace-settings", DEFAULT_SETTINGS);
  const access = useWorkspaceAccess();
  const dateRange = isValidDateRange(storedDateRange) ? storedDateRange : DEFAULT_DATE_RANGE;
  const period = String(dateRangeDays(dateRange));
  const [mobileMenu, setMobileMenu] = useState(false);
  const [about, setAbout] = useState(false);
  const [commandPalette, setCommandPalette] = useState(false);
  const [activityLog, setActivityLog] = useState(false);
  const [music, setMusic] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const spotify = useSpotify();
  const [storedSidebar, setSidebar] = useUserState<SidebarPrefs>("sidebar", DEFAULT_SIDEBAR);
  const sidebar: SidebarPrefs = { ...DEFAULT_SIDEBAR, ...(storedSidebar && typeof storedSidebar === "object" ? storedSidebar : {}) };
  const collapsed = sidebar.collapsed === true;
  const toggleSidebar = useCallback(() => setSidebar((value) => ({ ...DEFAULT_SIDEBAR, ...value, collapsed: !value?.collapsed })), [setSidebar]);
  const [notification, setNotification] = useState<{ text: string; id: number } | null>(null);
  const toast = useCallback((text: string) => setNotification({ text, id: Date.now() }), [setNotification]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPalette((prev) => !prev);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && !(e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable=true]"))) {
        e.preventDefault();
        toggleSidebar();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => setNotification(null), 4200);
    return () => clearTimeout(timer);
  }, [notification]);

  if (!ready) return <p role="status" className="p-8 text-sm text-muted">Загружаем ваше пространство…</p>;
  // Гости видят только ознакомительную страницу, вход и регистрацию.
  if (!user && pathname === "/") return <>{children}</>;
  if (pathname.startsWith("/reset-password") || pathname.startsWith("/terms")) return <>{children}</>;
  if (isAuth) return user ? <Redirect to="/dashboard/"/> : <>{children}</>;
  if (!user) return <Redirect to={`/login/?next=${encodeURIComponent(pathname)}`}/>;
  const initials = user ? user.name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() : "";
  async function signOut() {
    try { await logout(); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Не удалось выйти из аккаунта."); }
  }

  const visibleNavigation = navigation.filter((item) => !item.adminOnly || user?.role === "admin");
  const toggleGroup = (group: string) => setSidebar((value) => {
    const closed = new Set(value?.closedGroups ?? []);
    if (closed.has(group)) closed.delete(group); else closed.add(group);
    return { ...DEFAULT_SIDEBAR, ...value, closedGroups: [...closed] };
  });
  const navLinks = (options: { close?: () => void; compact?: boolean } = {}) => <nav aria-label="Главная навигация" className={options.compact ? "space-y-3" : "space-y-4"}>{navigationGroups.map((group) => {
    const items = visibleNavigation.filter((item) => item.group === group);
    if (!items.length) return null;
    const hasActive = items.some((item) => item.href === current.activeHref);
    const open = options.compact || hasActive || !sidebar.closedGroups.includes(group);
    return <div key={group}>
      {options.compact ? <span className="mx-auto mb-2 block h-px w-6 bg-border" aria-hidden="true"/> :
        <button type="button" onClick={() => toggleGroup(group)} aria-expanded={open} disabled={hasActive} className="group mb-1 flex w-full items-center gap-1.5 rounded-lg px-3.5 py-1 text-[11px] font-semibold tracking-[.08em] text-muted/75 uppercase hover:text-ink disabled:cursor-default disabled:hover:text-muted/75">
          <span className="flex-1 text-left">{group}</span>{!hasActive && <Icon name="chevron-down" size={13} className={`transition-transform ${open ? "" : "-rotate-90"}`}/>}
        </button>}
      {open && <div className="space-y-0.5">{items.map((item) => {
        const active = current.activeHref === item.href;
        return <Link key={item.href} href={item.href} onClick={options.close} aria-current={active ? "page" : undefined} title={options.compact ? item.label : undefined} aria-label={options.compact ? item.label : undefined}
          className={`sidebar-link flex items-center rounded-xl text-sm font-medium text-muted hover:bg-soft hover:text-ink ${options.compact ? "mx-auto h-11 w-11 justify-center" : "gap-3 px-3.5 py-2.5"}`}>
          <Icon name={item.icon} size={18}/>
          {!options.compact && <span className="flex-1 truncate">{item.label}</span>}
          {!options.compact && item.badge && <span className="rounded-md bg-accent/12 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-accent">{item.badge}</span>}
        </Link>;
      })}</div>}
    </div>;
  })}</nav>;
  const avatar = (size: string) => <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-ink text-xs font-semibold text-white ${size}`}>{user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover"/> : initials}</span>;

  return <WorkspaceContext.Provider value={{ period, dateRange, toast }}>
    <a href="#main-content" className="fixed -top-20 left-4 z-100 rounded-xl bg-ink px-4 py-3 text-white focus:top-4">К содержимому</a>
    <aside data-collapsed={collapsed} className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-surface transition-[width] duration-200 lg:flex ${collapsed ? "w-[76px]" : "w-[248px]"}`}>
      <div className={`flex items-center pt-6 pb-5 ${collapsed ? "flex-col gap-3 px-2" : "justify-between px-5"}`}>
        <Link href="/dashboard/" aria-label="pleep-peep — обзор"><Brand small={collapsed}/></Link>
        <button onClick={toggleSidebar} className="rounded-lg p-2 text-muted hover:bg-soft hover:text-ink" aria-label={collapsed ? "Развернуть меню" : "Свернуть меню"} title={`${collapsed ? "Развернуть" : "Свернуть"} меню (Ctrl+B)`} aria-expanded={!collapsed}><Icon name={collapsed ? "panel-left-open" : "panel-left-close"} size={19}/></button>
      </div>
      {collapsed ? <Link href="/team/" title={access.current.name} aria-label={`Пространство: ${access.current.name}`} className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-canvas text-[#73654d]"><Icon name={access.mode === "shared" ? "users" : "coffee"} size={19}/></Link>
        : <WorkspaceSwitcher niche={workspace.niche ?? ""} className="mx-4 mb-5"/>}
      <div className={`scrollbar-soft min-h-0 flex-1 overflow-y-auto pb-4 ${collapsed ? "px-2" : "px-3"}`}>{navLinks({ compact: collapsed })}</div>
      <div className={`border-t border-border py-3 ${collapsed ? "px-2" : "px-3"}`}>
        <button onClick={() => setAbout(true)} title={collapsed ? "Как начать работу" : undefined} aria-label={collapsed ? "Как начать работу" : undefined} className={`flex items-center rounded-xl text-xs text-muted hover:bg-soft hover:text-ink ${collapsed ? "mx-auto h-11 w-11 justify-center" : "w-full gap-2.5 px-3.5 py-2.5"}`}><Icon name="info" size={17}/>{!collapsed && "Как начать работу"}</button>
        <Link href="/profile/" title={collapsed ? user?.name : undefined} aria-label={collapsed ? "Мой профиль" : undefined} aria-current={current.label === "Мой профиль" ? "page" : undefined} className={`mt-1 flex items-center rounded-xl hover:bg-soft ${collapsed ? "mx-auto h-11 w-11 justify-center" : "gap-2.5 px-2.5 py-2"}`}>{avatar("h-9 w-9")}{!collapsed && <span className="min-w-0"><span className="block truncate text-xs font-semibold">{user?.name}</span><span className="mt-0.5 block truncate text-[11px] text-muted">Мой профиль</span></span>}</Link>
      </div>
    </aside>
    <div className={`min-h-screen transition-[margin] duration-200 ${collapsed ? "lg:ml-[76px]" : "lg:ml-[248px]"}`}>
      <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between gap-3 border-b border-border bg-surface/85 px-5 backdrop-blur sm:px-8 xl:px-10">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3"><button onClick={() => setMobileMenu(true)} aria-label="Открыть меню" className="rounded-lg p-2 hover:bg-soft lg:hidden"><Icon name="menu"/></button><span className="hidden max-w-[220px] truncate text-xs text-muted sm:inline">{access.current.name}</span><Icon name="chevron-right" size={13} className="hidden text-[#b2b8ac] sm:block"/><span className="truncate text-sm font-semibold">{current.label}</span></div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {showPeriod && <DateRangePicker value={dateRange} onChange={setDateRange}/>}
          <button onClick={() => setCommandPalette(true)} className="flex items-center gap-2 rounded-xl border border-border bg-canvas/80 px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-[#b9c1b4] hover:text-ink" aria-label="Поиск по сайту и команды (Ctrl+K)">
            <Icon name="search" size={15}/><span className="hidden text-xs 2xl:inline">Поиск…</span><kbd className="hidden rounded border border-border bg-soft px-1 text-[11px] font-semibold text-muted sm:inline-block">Ctrl K</kbd>
          </button>
          <button onClick={() => setActivityLog(true)} className="rounded-lg p-2 text-muted transition-colors hover:bg-soft hover:text-ink" aria-label="Журнал действий команды" title="Журнал действий команды"><Icon name="clock" size={18}/></button>
          <ThemeToggle/>
          <div className="relative">
            <button onClick={() => setUserMenu((open) => !open)} aria-haspopup="menu" aria-expanded={userMenu} aria-label="Меню аккаунта" className="ml-1 flex items-center gap-1.5 rounded-full p-0.5 hover:ring-2 hover:ring-border">{avatar("h-8 w-8")}<Icon name="chevron-down" size={13} className="hidden text-muted sm:block"/></button>
            {userMenu && <>
              <button aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setUserMenu(false)}/>
              <div role="menu" className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-border bg-surface p-2 shadow-xl" onKeyDown={(event) => { if (event.key === "Escape") setUserMenu(false); }}>
                <div className="flex items-center gap-3 px-3 py-2.5">{avatar("h-10 w-10")}<span className="min-w-0"><span className="block truncate text-sm font-semibold">{user?.name}</span><span className="block truncate text-xs text-muted">{user?.email}</span></span></div>
                <div className="my-1 h-px bg-border"/>
                {([["/profile/", "user", "Мой профиль"], ["/people/", "users", "Коллеги"], ["/profile/?tab=account", "lock", "Аккаунт и безопасность"]] as const).map(([href, icon, label]) => <Link key={href} role="menuitem" href={href} onClick={() => setUserMenu(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] hover:bg-soft"><Icon name={icon} size={16} className="text-muted"/>{label}</Link>)}
                <button role="menuitem" onClick={() => { spotify.setOpen(true); setUserMenu(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] hover:bg-soft"><span className="flex h-4 w-4 items-center justify-center rounded-full text-black" style={{ background: "#1ed760" }}><Icon name="music" size={10}/></span>Spotify{spotify.connected && <span className="ml-auto text-[11px] text-positive">подключён</span>}</button>
                <button role="menuitem" onClick={() => { setMusic(true); setUserMenu(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] hover:bg-soft"><Icon name="music" size={16} className="text-muted"/>Музыка с YouTube</button>
                <button role="menuitem" onClick={() => { setAbout(true); setUserMenu(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] hover:bg-soft"><Icon name="info" size={16} className="text-muted"/>Как начать работу</button>
                <div className="my-1 h-px bg-border"/>
                <button role="menuitem" onClick={() => { setUserMenu(false); void signOut(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] text-danger hover:bg-soft"><Icon name="logout" size={16}/>Выйти</button>
              </div>
            </>}
          </div>
        </div>
      </header>
      {pathname.startsWith("/chat") ? <main id="main-content">{access.setupError && <div role="alert" className="m-5 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-xs leading-6 text-warning">{access.setupError}</div>}<div key={user?.id ?? "demo"}>{children}</div></main> :
      <main id="main-content" className="page-enter mx-auto max-w-[1510px] px-5 pt-8 pb-8 sm:px-8 xl:px-10">
        {access.setupError && <div role="alert" className="mb-6 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-xs leading-6 text-warning">{access.setupError}</div>}
        <div key={user?.id ?? "demo"}>{children}</div>
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5 text-xs text-muted"><span>pleep·peep <span className="mx-1.5">/</span> от наблюдений к идеям</span><span><Link href="/support/" className="hover:text-accent">Поддержка</Link></span></footer>
      </main>}
    </div>
    {music && <MusicPlayer key={user?.id ?? "demo"} onClose={() => setMusic(false)} toast={toast}/>}
    <CommandPalette
      open={commandPalette}
      onClose={() => setCommandPalette(false)}
      onOpenMusic={() => setMusic(true)}
      onOpenActivity={() => setActivityLog(true)}
    />
    <ActivityLogModal open={activityLog} onClose={() => setActivityLog(false)}/>
    <Modal open={mobileMenu} onClose={() => setMobileMenu(false)} title="Ваше пространство"><div className="mb-6"><Brand/></div><WorkspaceSwitcher niche={workspace.niche ?? ""} className="mb-6"/>{navLinks({ close: () => setMobileMenu(false) })}{user ? <button onClick={() => { signOut(); setMobileMenu(false); }} className="btn btn-secondary mt-5 w-full">Выйти</button> : <Link href="/login" onClick={() => setMobileMenu(false)} className="btn btn-secondary mt-5 w-full">Войти</Link>}</Modal>
    <Modal open={about} onClose={() => setAbout(false)} title="Как начать работу" description="Пять шагов от пустого пространства до первого отчёта.">
      <ol className="space-y-3 text-[13px] leading-6 text-muted">{[
        ["Создайте проект", "Цель исследования и платформы.", "/projects/"],
        ["Добавьте аккаунты", "Свой аккаунт и конкурентов, с числом подписчиков.", "/competitors/"],
        ["Внесите публикации", "Вручную или загрузите CSV из TikTok Studio / Meta Business Suite.", "/posts/"],
        ["Вставьте комментарии", "AI разберёт тональность, вопросы и темы.", "/comments/"],
        ["Получите выводы", "Аналитика, хештеги, AI Summary и идеи в AI-студии.", "/reports/"],
      ].map(([title, text, href], index) => <li key={title} className="flex gap-3 rounded-xl bg-canvas p-3.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-soft text-xs font-semibold text-ink">{index + 1}</span><span><Link href={href} onClick={() => setAbout(false)} className="font-semibold text-ink hover:text-accent">{title}</Link><br/>{text}</span></li>)}</ol>
      <p className="mt-4 text-xs leading-5 text-muted">Пригласить коллег можно на странице «Команда». Если что-то не получается — напишите в поддержку.</p>
      <button onClick={() => setAbout(false)} className="btn btn-primary mt-6 w-full">Понятно<Icon name="arrow-right" size={16}/></button>
    </Modal>
    {notification && <div role="status" className="fixed right-4 bottom-5 left-4 z-50 flex items-center gap-3 rounded-2xl bg-ink px-5 py-4 text-xs text-white shadow-xl sm:left-auto sm:max-w-md"><span className="text-[#afc799]"><Icon name="check" size={18}/></span><span className="flex-1">{notification.text}</span><button onClick={() => setNotification(null)} aria-label="Закрыть уведомление" className="ml-3 rounded p-1 text-white/60 hover:text-white"><Icon name="close" size={15}/></button></div>}
  </WorkspaceContext.Provider>;
}

"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth, useSyncedState, type SyncTarget } from "./auth-context";
import { readBrowserValue, useBrowserState } from "@/lib/browser-storage";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { can as roleCan, canWriteKey, isWorkspaceRole, roleLabels, type Action, type SharedKey, type WorkspaceRole } from "@/lib/permissions";
import { applyTransition, emptyReviewState, isReviewStatus, type ReviewEvent, type ReviewItem, type ReviewState, type ReviewStatus } from "@/lib/approval";
import { initialActivities, type ActivityAction, type ActivityEntry } from "@/lib/activity-log";

export type WorkspaceSummary = { id: string; name: string; role: WorkspaceRole; ownerId: string | null };

/**
 * shared — пространство в Supabase, данные общие для команды, права проверяет база.
 * local — без входа или без Supabase: всё хранится в этом браузере, пользователь считается владельцем.
 * pending — данные пространства ещё загружаются.
 */
type Mode = "shared" | "local" | "pending";

type WorkspaceState = {
  mode: Mode;
  workspaces: WorkspaceSummary[];
  current: WorkspaceSummary;
  role: WorkspaceRole;
  roleLabel: string;
  can: (action: Action) => boolean;
  canWrite: (key: string) => boolean;
  switchWorkspace: (id: string) => void;
  createWorkspace: (name: string) => Promise<void>;
  renameWorkspace: (name: string) => Promise<void>;
  deleteWorkspace: () => Promise<void>;
  leaveWorkspace: () => Promise<void>;
  refresh: () => void;
  /** Сообщение, если база не готова (например, миграция не применена). */
  setupError: string;
};

const LOCAL_WORKSPACE: WorkspaceSummary = { id: "local", name: "Личное пространство", role: "owner", ownerId: null };
const WorkspaceContext = createContext<WorkspaceState | null>(null);

function errorText(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (error.code === "PGRST202" || error.code === "42883" || /function .* does not exist|Could not find the function/i.test(error.message)) {
    return "В базе нет таблиц рабочих пространств. Примените миграцию supabase/migrations/202612100001_workspaces_and_approvals.sql — пока данные хранятся лично у вас.";
  }
  return error.message || fallback;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const online = Boolean(user && supabaseConfigured);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [setupError, setSetupError] = useState("");
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useBrowserState<string>(`workspace-current:${user?.id ?? "demo"}`, "");
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!ready || !online || !userId) return;
    let active = true;
    supabase.rpc("workspace_bootstrap").then(({ data, error }) => {
      if (!active) return;
      if (error) { setWorkspaces([]); setSetupError(errorText(error, "Не удалось загрузить рабочие пространства.")); }
      else {
        const rows = (data ?? []) as { workspace_id: string; name: string; role: string; owner_id: string }[];
        setWorkspaces(rows.filter((row) => isWorkspaceRole(row.role)).map((row) => ({ id: row.workspace_id, name: row.name, role: row.role as WorkspaceRole, ownerId: row.owner_id })));
        setSetupError("");
      }
      setLoadedFor(userId);
    });
    return () => { active = false; };
  }, [ready, online, userId, revision]);

  const loaded = online && loadedFor === userId;
  const mode: Mode = !online ? "local" : !loaded ? "pending" : workspaces.length ? "shared" : "local";
  const current = mode === "shared" ? workspaces.find((item) => item.id === selectedId) ?? workspaces[0] : LOCAL_WORKSPACE;
  const role = current.role;
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  const requireShared = useCallback(() => {
    if (mode !== "shared") throw new Error("Войдите в аккаунт, чтобы работать с командными пространствами.");
  }, [mode]);

  const value: WorkspaceState = {
    mode,
    workspaces: mode === "shared" ? workspaces : [LOCAL_WORKSPACE],
    current,
    role,
    roleLabel: roleLabels[role],
    can: (action) => roleCan(role, action),
    canWrite: (key) => canWriteKey(role, key),
    switchWorkspace: (id) => setSelectedId(id),
    createWorkspace: async (name) => {
      requireShared();
      if (name.trim().length < 2) throw new Error("Название — не менее 2 символов.");
      const { data, error } = await supabase.rpc("workspace_create", { p_name: name.trim() });
      if (error) throw new Error(errorText(error, "Не удалось создать пространство."));
      setSelectedId(String(data));
      refresh();
    },
    renameWorkspace: async (name) => {
      requireShared();
      if (name.trim().length < 2) throw new Error("Название — не менее 2 символов.");
      const { error } = await supabase.rpc("workspace_rename", { p_workspace: current.id, p_name: name.trim() });
      if (error) throw new Error(errorText(error, "Не удалось переименовать пространство."));
      refresh();
    },
    deleteWorkspace: async () => {
      requireShared();
      const { error } = await supabase.rpc("workspace_delete", { p_workspace: current.id });
      if (error) throw new Error(errorText(error, "Не удалось удалить пространство."));
      setSelectedId("");
      refresh();
    },
    leaveWorkspace: async () => {
      requireShared();
      if (!userId) return;
      const { error } = await supabase.rpc("workspace_remove_member", { p_workspace: current.id, p_user: userId });
      if (error) throw new Error(errorText(error, "Не удалось выйти из пространства."));
      setSelectedId("");
      refresh();
    },
    refresh,
    setupError: online ? setupError : "",
  };

  if (mode === "pending") return <p role="status" className="p-8 text-sm text-muted">Загружаем рабочее пространство…</p>;
  // key: при смене пространства все разделы перечитывают данные с нуля.
  return <WorkspaceContext.Provider value={value}><div key={`${userId ?? "demo"}:${current.id}`} className="contents">{children}</div></WorkspaceContext.Provider>;
}

export function useWorkspaceAccess() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspaceAccess must be used inside WorkspaceProvider");
  return value;
}

/**
 * Общие данные команды. В командном пространстве они лежат в workspace_data и видны всем
 * участникам; менять их может только роль, которой это разрешено (проверяет база).
 * Без входа данные хранятся в браузере, как раньше.
 */
export function useWorkspaceState<T>(key: SharedKey, initial: T) {
  const { user } = useAuth();
  const { mode, current, canWrite } = useWorkspaceAccess();
  const shared = mode === "shared";
  const target: SyncTarget | null = useMemo(() => shared ? { table: "workspace_data", column: "workspace_id", id: current.id } : null, [shared, current.id]);
  const personalKey = `user:${user?.id ?? "demo"}:${key}`;
  const personal = usePersonalState<T>(key, initial, !shared);
  const sharedState = useSyncedState<T>(target, `ws:${current.id}:${key}`, key, initial, {
    canWrite: canWrite(key),
    // Первое открытие нового пространства владельцем: переносим его прежние личные данные.
    seed: () => current.role === "owner" && current.ownerId === user?.id ? readBrowserValue<T | null>(personalKey, null) : null,
  });
  return shared ? sharedState : personal;
}

/** Личное значение; sync=false — только браузер (раздел сейчас живёт в базе пространства). */
function usePersonalState<T>(key: string, initial: T, sync: boolean) {
  const { user } = useAuth();
  const target: SyncTarget | null = useMemo(() => sync && user ? { table: "user_data", column: "user_id", id: user.id } : null, [sync, user]);
  return useSyncedState<T>(target, `user:${user?.id ?? "demo"}:${key}`, key, initial);
}

/* ---------- Журнал действий ---------- */

type AuditRow = { id: string; actor_name: string; actor_role: string; action: string; title: string; details: string | null; target_link: string | null; created_at: string };
const roleLabelFromDb = (value: string) => isWorkspaceRole(value) ? roleLabels[value] : value;

function toEntry(row: AuditRow): ActivityEntry {
  const date = new Date(row.created_at);
  return {
    id: row.id,
    date: date.toLocaleDateString("sv-SE"),
    time: date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
    author: row.actor_name || "Участник",
    authorRole: roleLabelFromDb(row.actor_role),
    action: row.action as ActivityAction,
    title: row.title,
    details: row.details ?? undefined,
    targetLink: row.target_link ?? undefined,
  };
}

export type NewActivity = { action: ActivityAction; title: string; details?: string; targetLink?: string };

/** Журнал действий команды: в командном пространстве — таблица workspace_audit, иначе — браузер. */
export function useActivityLog(open = true) {
  const { user } = useAuth();
  const { mode, current, roleLabel, role } = useWorkspaceAccess();
  const shared = mode === "shared";
  const [local, setLocal] = usePersonalState<ActivityEntry[]>("activity-log", initialActivities, !shared);
  const [remote, setRemote] = useState<ActivityEntry[] | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!shared || !open) return;
    let active = true;
    supabase.from("workspace_audit").select("id, actor_name, actor_role, action, title, details, target_link, created_at")
      .eq("workspace_id", current.id).order("created_at", { ascending: false }).limit(150)
      .then(({ data, error }) => { if (active) setRemote(error ? [] : (data as AuditRow[]).map(toEntry)); });
    return () => { active = false; };
  }, [shared, open, current.id, revision]);

  const log = useCallback(async (entry: NewActivity) => {
    const title = entry.title.slice(0, 300);
    const details = entry.details?.slice(0, 1000);
    if (shared) {
      if (role === "viewer") return;
      const { error } = await supabase.from("workspace_audit").insert({ workspace_id: current.id, action: entry.action, title, details: details ?? null, target_link: entry.targetLink ?? null });
      if (!error) setRevision((value) => value + 1);
      return;
    }
    const now = new Date();
    setLocal((previous) => [{
      id: `act-${now.getTime()}`,
      date: now.toLocaleDateString("sv-SE"),
      time: now.toTimeString().slice(0, 5),
      author: user?.name ?? "Гость",
      authorRole: roleLabel,
      action: entry.action,
      title,
      details,
      targetLink: entry.targetLink,
    }, ...previous].slice(0, 200));
  }, [shared, role, current.id, setLocal, user?.name, roleLabel]);

  return { entries: shared ? remote ?? [] : local, loading: shared && remote === null, log };
}

/* ---------- Согласование контента ---------- */

type ReviewRow = { item_id: string; title: string; status: string; reason: string | null; updated_at: string };
type EventRow = { id: string; item_id: string; from_status: string; to_status: string; reason: string | null; actor_name: string; actor_role: string; created_at: string };

/** Статусы материалов и история согласования. Переходы в командном пространстве проверяет база. */
export function useContentReviews() {
  const { user } = useAuth();
  const { mode, current, role, roleLabel } = useWorkspaceAccess();
  const shared = mode === "shared";
  const [local, setLocal] = usePersonalState<ReviewState>("content-reviews", emptyReviewState, !shared);
  const [remote, setRemote] = useState<ReviewState | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!shared) return;
    let active = true;
    Promise.all([
      supabase.from("content_reviews").select("item_id, title, status, reason, updated_at").eq("workspace_id", current.id),
      supabase.from("content_review_events").select("id, item_id, from_status, to_status, reason, actor_name, actor_role, created_at").eq("workspace_id", current.id).order("created_at", { ascending: false }).limit(300),
    ]).then(([reviews, events]) => {
      if (!active) return;
      const items: Record<string, ReviewItem> = {};
      for (const row of (reviews.data ?? []) as ReviewRow[]) {
        if (isReviewStatus(row.status)) items[row.item_id] = { itemId: row.item_id, title: row.title, status: row.status, reason: row.reason, updatedAt: row.updated_at };
      }
      const history: ReviewEvent[] = ((events.data ?? []) as EventRow[])
        .filter((row) => isReviewStatus(row.from_status) && isReviewStatus(row.to_status))
        .map((row) => ({ id: row.id, itemId: row.item_id, from: row.from_status as ReviewStatus, to: row.to_status as ReviewStatus, reason: row.reason, actorName: row.actor_name, actorRole: roleLabelFromDb(row.actor_role), createdAt: row.created_at }));
      setRemote({ items, events: history });
    });
    return () => { active = false; };
  }, [shared, current.id, revision]);

  const state = shared ? remote ?? emptyReviewState : (local.items && Array.isArray(local.events) ? local : emptyReviewState);

  const transition = useCallback(async (itemId: string, title: string, to: ReviewStatus, reason?: string) => {
    if (shared) {
      const { error } = await supabase.rpc("content_review_transition", { p_workspace: current.id, p_item: itemId, p_title: title, p_to: to, p_reason: reason ?? null });
      if (error) throw new Error(error.message);
      setRevision((value) => value + 1);
      return;
    }
    const next = applyTransition(readBrowserValue(`user:${user?.id ?? "demo"}:content-reviews`, emptyReviewState), { itemId, title, to, reason, role, actorName: user?.name ?? "Гость", actorRole: roleLabel });
    setLocal(next);
  }, [shared, current.id, user?.id, user?.name, role, roleLabel, setLocal]);

  return { state, loading: shared && remote === null, transition, refresh: () => setRevision((value) => value + 1) };
}

/* ---------- Участники пространства (для выбора ответственного) ---------- */
export type MemberSummary = { userId: string; name: string; email: string; role: WorkspaceRole };

export function useWorkspaceMembers() {
  const { user } = useAuth();
  const { mode, current, role } = useWorkspaceAccess();
  const [members, setMembers] = useState<MemberSummary[] | null>(null);
  useEffect(() => {
    if (mode !== "shared") return;
    let active = true;
    supabase.rpc("workspace_member_list", { p_workspace: current.id }).then(({ data }) => {
      if (!active) return;
      const rows = (data ?? []) as { user_id: string; name: string; email: string; role: string }[];
      setMembers(rows.filter((row) => isWorkspaceRole(row.role)).map((row) => ({ userId: row.user_id, name: row.name, email: row.email, role: row.role as WorkspaceRole })));
    });
    return () => { active = false; };
  }, [mode, current.id]);
  const self: MemberSummary[] = user ? [{ userId: user.id, name: user.name, email: user.email, role }] : [];
  return mode === "shared" ? members ?? self : self;
}

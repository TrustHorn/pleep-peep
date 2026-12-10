"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { Session } from "@supabase/supabase-js";
import { readBrowserValue, setStorageError, useBrowserState, useStorageError, writeBrowserValue } from "@/lib/browser-storage";
import { authErrorMessage, supabase, supabaseConfigured } from "@/lib/supabase";

export type UserRole = "user" | "admin";
export type LocalUser = { id: string; name: string; email: string; language: string; avatarUrl: string | null; role: UserRole; createdAt: string };
type Profile = Pick<LocalUser, "name" | "email" | "language">;
type ProfileRow = { display_name: string; email: string; language: string; avatar_url?: string | null; role?: string | null };
type AuthState = {
  user: LocalUser | null;
  ready: boolean;
  /** needsConfirmation: Supabase требует подтвердить почту, сессии ещё нет. */
  register: (name: string, email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** emailPending: на новую почту отправлено письмо, пока действует старая. */
  updateProfile: (profile: Profile) => Promise<{ emailPending: boolean }>;
  updateAvatar: (file: File) => Promise<void>;
};
const AuthContext = createContext<AuthState | null>(null);
const normalizeEmail = (email: string) => email.trim().toLowerCase();
const hydratedKeys = new Set<string>();
const pendingValues = new Map<string, unknown>();

function validateProfile({ name, email }: Profile) {
  if (name.trim().length < 2) throw new Error("Имя — не менее 2 символов.");
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error("Введите корректный адрес почты.");
}

/** Адрес страницы сайта с учётом подпапки GitHub Pages — для ссылок в письмах. */
export function siteUrl(path: string) {
  return `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`;
}

function requireConfigured() {
  if (!supabaseConfigured) throw new Error("Supabase не настроен: задайте NEXT_PUBLIC_SUPABASE_URL и NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY в .env.local.");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => { if (active) { setSession(data.session); setReady(true); } })
      .catch(() => { if (active) setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) setProfile(null);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    // select("*"): колонка role появляется только после второй миграции, запрос не должен падать без неё.
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle()
      .then(({ data }) => { if (active && data) setProfile(data as ProfileRow); });
    return () => { active = false; };
  }, [userId]);

  // «Был(а) в сети»: отметка при входе и раз в минуту, пока вкладка открыта.
  useEffect(() => {
    if (!userId || !supabaseConfigured) return;
    const touch = () => { if (document.visibilityState === "visible") void supabase.rpc("profile_touch").then(() => undefined, () => undefined); };
    touch();
    const timer = setInterval(touch, 60_000);
    document.addEventListener("visibilitychange", touch);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", touch); };
  }, [userId]);

  const authUser = session?.user;
  const user: LocalUser | null = useMemo(() => {
    if (!authUser) return null;
    const meta = typeof authUser.user_metadata?.display_name === "string" ? authUser.user_metadata.display_name : "";
    const email = authUser.email ?? "";
    return {
      id: authUser.id,
      name: profile?.display_name || meta || email.split("@")[0] || "Пользователь",
      email,
      language: profile?.language ?? "ru",
      avatarUrl: profile?.avatar_url ?? null,
      role: profile?.role === "admin" ? "admin" : "user",
      createdAt: authUser.created_at,
    };
  }, [authUser, profile]);

  async function register(name: string, email: string, password: string) {
    requireConfigured();
    validateProfile({ name, email, language: "ru" });
    if (password.length < 8) throw new Error("Пароль должен содержать не менее 8 символов.");
    const { data, error } = await supabase.auth.signUp({
      email: normalizeEmail(email),
      password,
      options: { data: { display_name: name.trim() }, emailRedirectTo: siteUrl("/login/") },
    });
    if (error) throw new Error(authErrorMessage(error));
    // Для уже зарегистрированной почты Supabase не выдаёт ошибку, но возвращает пустой список identities.
    if (data.user && data.user.identities?.length === 0) throw new Error("Аккаунт с этой почтой уже существует. Войдите в него.");
    return { needsConfirmation: !data.session };
  }

  async function login(email: string, password: string) {
    requireConfigured();
    const { error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
    if (error) throw new Error(authErrorMessage(error));
  }

  async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(authErrorMessage(error));
  }

  async function updateProfile(next: Profile) {
    if (!user) throw new Error("Войдите, чтобы изменить профиль аккаунта.");
    validateProfile(next);
    const email = normalizeEmail(next.email);
    const { error } = await supabase.from("profiles").upsert({ id: user.id, display_name: next.name.trim(), email: user.email, language: next.language }, { onConflict: "id" });
    if (error) throw new Error(authErrorMessage(error));
    setProfile((previous) => ({ ...previous, display_name: next.name.trim(), language: next.language, email: previous?.email ?? user.email, avatar_url: previous?.avatar_url ?? user.avatarUrl }));
    let emailPending = false;
    if (email !== normalizeEmail(user.email)) {
      const { error: emailError } = await supabase.auth.updateUser({ email });
      if (emailError) throw new Error(authErrorMessage(emailError));
      emailPending = true;
    }
    return { emailPending };
  }

  async function updateAvatar(file: File) {
    if (!user) throw new Error("Войдите, чтобы изменить аватар.");
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) throw new Error("Поддерживаются изображения JPEG, PNG, WebP и GIF.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Размер изображения не должен превышать 5 МБ.");
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : file.type === "image/gif" ? "gif" : "jpg";
    // Один файл на пользователя: старые аватары не копятся в бакете. ?v= сбрасывает кэш браузера.
    const path = `${user.id}/avatar.${extension}`;
    const bucket = supabase.storage.from("profile-avatars");
    const { error: uploadError } = await bucket.upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
    if (uploadError) throw new Error(authErrorMessage(uploadError));
    const { data: existing } = await bucket.list(user.id);
    const stale = (existing ?? []).map((item) => `${user.id}/${item.name}`).filter((name) => name !== path);
    if (stale.length) await bucket.remove(stale);
    const { data } = bucket.getPublicUrl(path);
    const avatarUrl = `${data.publicUrl}?v=${Date.now()}`;
    const { error } = await supabase.from("profiles").upsert({ id: user.id, display_name: user.name, email: user.email, language: user.language, avatar_url: avatarUrl }, { onConflict: "id" });
    if (error) throw new Error(authErrorMessage(error));
    setProfile((previous) => ({ ...previous, display_name: previous?.display_name ?? user.name, email: previous?.email ?? user.email, language: previous?.language ?? user.language, avatar_url: avatarUrl }));
  }

  return <AuthContext.Provider value={{ user, ready: ready || !supabaseConfigured, register, login, logout, updateProfile, updateAvatar }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

/** Куда синхронизировать значение: личные данные (user_data) или общие данные пространства (workspace_data). */
export type SyncTarget = { table: "user_data"; column: "user_id"; id: string } | { table: "workspace_data"; column: "workspace_id"; id: string };

/**
 * Состояние, которое хранится в браузере и, если указана цель, синхронизируется с Supabase.
 * seed — значение, которое загружается в базу, если записи там ещё нет (null — не загружать).
 */
export function useSyncedState<T>(target: SyncTarget | null, localKey: string, key: string, initial: T, options: { canWrite?: boolean; seed?: () => T | null } = {}) {
  const [value, setValue] = useBrowserState<T>(localKey, initial);
  const canWrite = options.canWrite ?? true;
  const table = target?.table;
  const column = target?.column;
  const targetId = target?.id;
  const initialRef = useRef(initial);
  const seedRef = useRef(options.seed);
  useEffect(() => { initialRef.current = initial; seedRef.current = options.seed; });
  // Перечитываем данные, когда пользователь возвращается на вкладку: так правки
  // с другого устройства или от коллег не затираются устаревшей локальной копией.
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!targetId || !supabaseConfigured) return;
    const onVisible = () => { if (document.visibilityState === "visible") setRevision((current) => current + 1); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [targetId]);

  useEffect(() => {
    if (!table || !column || !targetId || !supabaseConfigured) return;
    let active = true;
    const syncKey = `${table}:${targetId}:${key}`;
    const row = (next: unknown) => ({ [column]: targetId, key, value: next, updated_at: new Date().toISOString() });
    supabase.from(table).select("value").eq(column, targetId).eq("key", key).maybeSingle()
      .then(async ({ data, error }) => {
        if (error) throw error;
        if (!active) return;
        if (pendingValues.has(syncKey) && canWrite) {
          const { error: saveError } = await supabase.from(table).upsert(row(pendingValues.get(syncKey)), { onConflict: `${column},key` });
          if (saveError) throw saveError;
        } else if (data) {
          writeBrowserValue(localKey, data.value as T);
        } else if (canWrite) {
          const seeded = seedRef.current?.() ?? null;
          const firstValue = seeded ?? readBrowserValue(localKey, initialRef.current);
          const { error: saveError } = await supabase.from(table).upsert(row(firstValue), { onConflict: `${column},key` });
          if (saveError) throw saveError;
          if (seeded !== null) writeBrowserValue(localKey, seeded);
        } else {
          writeBrowserValue(localKey, initialRef.current);
        }
        if (active) { pendingValues.delete(syncKey); hydratedKeys.add(syncKey); setStorageError(""); }
      })
      .then(undefined, () => {
        if (!active) return;
        setStorageError(table === "user_data"
          ? "Не удалось синхронизировать данные с Supabase. Проверьте подключение и примените миграцию supabase/migrations/202612040001_user_profiles_and_data.sql. Изменения пока сохранены локально."
          : "Не удалось синхронизировать данные команды. Проверьте подключение. Изменения пока сохранены только в этом браузере.");
      });
    return () => { active = false; };
  }, [table, column, targetId, key, localKey, revision, canWrite]);

  const setSyncedValue = useCallback<Dispatch<SetStateAction<T>>>((update) => {
    const current = readBrowserValue(localKey, initial);
    const next = typeof update === "function" ? (update as (value: T) => T)(current) : update;
    if (!canWrite) {
      setStorageError("Недостаточно прав, чтобы менять этот раздел. Изменение не сохранено.");
      return;
    }
    setValue(next);
    if (!table || !column || !targetId || !supabaseConfigured) return;
    const syncKey = `${table}:${targetId}:${key}`;
    pendingValues.set(syncKey, next);
    if (!hydratedKeys.has(syncKey)) return;
    void supabase.from(table).upsert({ [column]: targetId, key, value: next, updated_at: new Date().toISOString() }, { onConflict: `${column},key` })
      .then(({ error }) => {
        if (!error && pendingValues.get(syncKey) === next) pendingValues.delete(syncKey);
        if (error) {
          pendingValues.delete(syncKey);
          // Сервер отказал (например, роль понизили): возвращаем значение из базы.
          setRevision((revision) => revision + 1);
        }
        setStorageError(error ? (error.code === "42501" ? "Недостаточно прав для этого изменения. Показаны данные из базы." : "Не удалось сохранить данные в Supabase. Проверьте подключение и настройки доступа.") : "");
      });
  }, [initial, key, localKey, table, column, targetId, canWrite, setValue]);

  return [value, setSyncedValue] as [T, Dispatch<SetStateAction<T>>];
}

/** Личные данные пользователя: тема, музыка, черновики форм. */
export function useUserState<T>(key: string, initial: T) {
  const { user } = useAuth();
  const target: SyncTarget | null = useMemo(() => user ? { table: "user_data", column: "user_id", id: user.id } : null, [user]);
  return useSyncedState<T>(target, `user:${user?.id ?? "demo"}:${key}`, key, initial);
}

export function StorageNotice() {
  const error = useStorageError();
  return error ? <div role="alert" className="fixed right-4 bottom-24 left-4 z-50 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger lg:left-[250px]">{error}</div> : null;
}

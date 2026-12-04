"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { Session } from "@supabase/supabase-js";
import { clearBrowserPrefix, readBrowserValue, useBrowserState, useStorageError } from "@/lib/browser-storage";
import { flushCloudSaves, loadCloudData, queueCloudSave, resetCloudState, seedCloudKey, useCloudSyncError, useCloudSynced } from "@/lib/cloud-sync";
import { authErrorMessage, supabase, supabaseConfigured } from "@/lib/supabase";

export type LocalUser = { id: string; name: string; email: string; language: string; createdAt: string };
type Profile = Pick<LocalUser, "name" | "email" | "language">;
type ProfileRow = { display_name: string; email: string; language: string };
type AuthState = {
  user: LocalUser | null;
  ready: boolean;
  /** needsConfirmation: Supabase требует подтвердить почту, сессии ещё нет. */
  register: (name: string, email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** emailPending: на новую почту отправлено письмо, пока действует старая. */
  updateProfile: (profile: Profile) => Promise<{ emailPending: boolean }>;
};
const AuthContext = createContext<AuthState | null>(null);
const normalizeEmail = (email: string) => email.trim().toLowerCase();

function validateProfile({ name, email }: Profile) {
  if (name.trim().length < 2) throw new Error("Имя — не менее 2 символов.");
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error("Введите корректный адрес почты.");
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
    supabase.from("profiles").select("display_name, email, language").eq("id", userId).maybeSingle()
      .then(({ data }) => { if (active && data) setProfile(data as ProfileRow); });
    return () => { active = false; };
  }, [userId]);

  // Данные пользователя (проекты, конкуренты, календарь и т.д.) подтягиваются из Supabase при входе
  // и при возврате на вкладку, чтобы изменения с другого устройства появлялись без перезагрузки.
  const cloudSynced = useCloudSynced(userId);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void loadCloudData(userId);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flushCloudSaves(userId);
      else if (active) void loadCloudData(userId);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onVisibility);
    return () => { active = false; document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener("online", onVisibility); };
  }, [userId]);

  const authUser = session?.user;
  const user: LocalUser | null = useMemo(() => {
    if (!authUser) return null;
    const meta = typeof authUser.user_metadata?.display_name === "string" ? authUser.user_metadata.display_name : "";
    const email = authUser.email ?? "";
    return {
      id: authUser.id,
      name: profile?.display_name || meta || email.split("@")[0] || "Пользователь",
      email: profile?.email || email,
      language: profile?.language ?? "ru",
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
      options: { data: { display_name: name.trim() } },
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
    const id = userId;
    if (id) await flushCloudSaves(id); // не теряем последние изменения
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(authErrorMessage(error));
    if (id) { resetCloudState(id); clearBrowserPrefix(`user:${id}:`); } // на общем устройстве данные не остаются
  }

  async function updateProfile(next: Profile) {
    if (!user) throw new Error("Войдите, чтобы изменить профиль аккаунта.");
    validateProfile(next);
    const email = normalizeEmail(next.email);
    const { data: updated, error } = await supabase.from("profiles")
      .update({ display_name: next.name.trim(), language: next.language }).eq("id", user.id).select("id");
    if (error) throw new Error(authErrorMessage(error));
    if (!updated?.length) {
      // Строки профиля ещё нет (например, аккаунт создан до появления таблицы) — создаём.
      const { error: insertError } = await supabase.from("profiles")
        .insert({ id: user.id, display_name: next.name.trim(), email: user.email, language: next.language });
      if (insertError) throw new Error(authErrorMessage(insertError));
    }
    setProfile((previous) => ({ display_name: next.name.trim(), language: next.language, email: previous?.email ?? user.email }));
    let emailPending = false;
    if (email !== normalizeEmail(user.email)) {
      const { error: emailError } = await supabase.auth.updateUser({ email });
      if (emailError) throw new Error(authErrorMessage(emailError));
      emailPending = true;
    }
    return { emailPending };
  }

  return <AuthContext.Provider value={{ user, ready: (ready || !supabaseConfigured) && (!userId || cloudSynced), register, login, logout, updateProfile }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

/**
 * Состояние пользователя. Без входа (демо) живёт только в браузере; после входа каждое изменение
 * дополнительно сохраняется в Supabase (таблица user_data), а при первом входе в БД создаются стартовые данные.
 */
export function useUserState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const { user, ready } = useAuth();
  const userId = user?.id;
  const storageKey = `user:${userId ?? "demo"}:${key}`;
  const [value, setLocal] = useBrowserState<T>(storageKey, initial);
  const initialRef = useRef(initial);
  useEffect(() => { initialRef.current = initial; });

  useEffect(() => {
    if (userId && ready) seedCloudKey(userId, key, initialRef.current);
  }, [userId, ready, key]);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>((update) => {
    const current = readBrowserValue<T>(storageKey, initialRef.current);
    const next = typeof update === "function" ? (update as (value: T) => T)(current) : update;
    setLocal(next);
    if (userId) queueCloudSave(userId, key, next);
  }, [storageKey, userId, key, setLocal]);

  return [value, setValue];
}

export function StorageNotice() {
  const storageError = useStorageError();
  const syncError = useCloudSyncError();
  const error = storageError || syncError;
  return error ? <div role="alert" className="fixed right-4 bottom-24 left-4 z-50 rounded-xl border border-[#e0b59d] bg-[#fff0eb] p-4 text-sm text-[#853f2e] lg:left-[250px]">{error}</div> : null;
}

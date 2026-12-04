"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useBrowserState, useStorageError } from "@/lib/browser-storage";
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
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(authErrorMessage(error));
  }

  async function updateProfile(next: Profile) {
    if (!user) throw new Error("Войдите, чтобы изменить профиль аккаунта.");
    validateProfile(next);
    const email = normalizeEmail(next.email);
    const { error } = await supabase.from("profiles").update({ display_name: next.name.trim(), language: next.language }).eq("id", user.id);
    if (error) throw new Error(authErrorMessage(error));
    setProfile((previous) => ({ display_name: next.name.trim(), language: next.language, email: previous?.email ?? user.email }));
    let emailPending = false;
    if (email !== normalizeEmail(user.email)) {
      const { error: emailError } = await supabase.auth.updateUser({ email });
      if (emailError) throw new Error(authErrorMessage(emailError));
      emailPending = true;
    }
    return { emailPending };
  }

  return <AuthContext.Provider value={{ user, ready: ready || !supabaseConfigured, register, login, logout, updateProfile }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

export function useUserState<T>(key: string, initial: T) {
  const { user } = useAuth();
  return useBrowserState<T>(`user:${user?.id ?? "demo"}:${key}`, initial);
}

export function StorageNotice() {
  const error = useStorageError();
  return error ? <div role="alert" className="fixed right-4 bottom-24 left-4 z-50 rounded-xl border border-[#e0b59d] bg-[#fff0eb] p-4 text-sm text-[#853f2e] lg:left-[250px]">{error}</div> : null;
}

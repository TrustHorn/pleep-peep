"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useAuth, type UserRole } from "@/components/auth-context";
import { SupportInbox } from "@/components/support-inbox";
import { EmptyState, Icon, PageHeading, Panel } from "@/components/ui";
import { supabase, supabaseConfigured } from "@/lib/supabase";

type ProfileListItem = { id: string; display_name: string; email: string; role: UserRole; created_at?: string };

const services = [
  { name: "Веб-интерфейс", ok: true, note: "Статическая сборка на GitHub Pages" },
  { name: "Аккаунты и база данных", ok: supabaseConfigured, note: supabaseConfigured ? "Supabase: вход, профили, синхронизация" : "Supabase не настроен" },
  { name: "Обращения в поддержку", ok: supabaseConfigured, note: supabaseConfigured ? "Общая таблица в Supabase" : "Нужен Supabase" },
  { name: "AI-обработка", ok: supabaseConfigured, note: "Gemini через Edge Function «ai»; ключ в секретах Supabase" },
];

function useProfiles(enabled: boolean) {
  const [profiles, setProfiles] = useState<ProfileListItem[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!enabled) return;
    const { data, error: loadError } = await supabase.from("profiles").select("id, display_name, email, role, created_at").order("created_at", { ascending: true });
    if (loadError) { setError("Не удалось загрузить пользователей. Примените миграцию 202612080001_roles_and_support.sql."); return; }
    setProfiles((data ?? []).map((row) => ({ ...row, role: row.role === "admin" ? "admin" : "user" }) as ProfileListItem));
    setError("");
  }, [enabled]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  return { profiles, error, reload: load };
}

export default function AdminPage() {
  const { toast } = useWorkspace();
  const { user, ready } = useAuth();
  const isAdmin = user?.role === "admin";
  const { profiles, error, reload } = useProfiles(isAdmin);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function toggleRole(profile: ProfileListItem) {
    const role: UserRole = profile.role === "admin" ? "user" : "admin";
    setBusyId(profile.id);
    const { error: updateError } = await supabase.from("profiles").update({ role }).eq("id", profile.id);
    setBusyId(null);
    if (updateError) { toast("Не удалось изменить роль."); return; }
    toast(role === "admin" ? `${profile.display_name}: назначен администратором` : `${profile.display_name}: права администратора сняты`);
    await reload();
  }

  if (!ready) return <p role="status" className="text-sm text-muted">Проверяем доступ…</p>;
  if (!user || user.role !== "admin") return <>
    <PageHeading eyebrow="СЛУЖЕБНЫЙ РАЗДЕЛ" title="Администрирование" description="Раздел доступен только администраторам."/>
    <Panel className="p-6"><EmptyState title="Нет доступа" description={user ? "У вашего аккаунта нет роли администратора. Её может выдать другой администратор." : "Войдите в аккаунт администратора."}>
      {user ? <Link href="/support" className="btn btn-secondary mt-4">Написать в поддержку</Link> : <Link href="/login" className="btn btn-primary mt-4">Войти</Link>}
    </EmptyState></Panel>
  </>;

  return <>
    <PageHeading eyebrow="СЛУЖЕБНЫЙ РАЗДЕЛ" title="Администрирование" description="Обращения в поддержку, состояние сервиса и роли пользователей."/>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{services.map((service) => <Panel key={service.name} className="p-5"><div className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden className={`h-2 w-2 rounded-full ${service.ok ? "bg-positive" : "bg-[#c9cfc1]"}`}/>{service.name}</div><p className="mt-3 text-xs text-muted">{service.note}</p></Panel>)}</div>
    <SupportInbox/>
    <Panel className="mt-5 p-6">
      <div className="flex items-center justify-between gap-4"><h2 className="text-base font-semibold tracking-tight">Пользователи</h2><span className="text-xs text-muted">{profiles.length} всего</span></div>
      {error ? <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p> :
        <ul className="mt-4 divide-y divide-border">{profiles.map((profile) => <li key={profile.id} className="flex items-center justify-between gap-3 py-3.5 text-sm">
          <span className="min-w-0"><span className="block truncate font-semibold">{profile.display_name || "Без имени"}{profile.id === user.id ? " (вы)" : ""}</span><span className="block truncate text-xs text-muted">{profile.email} · {profile.role === "admin" ? "Администратор" : "Пользователь"}</span></span>
          {profile.id === user.id ? <span className="badge"><Icon name="shield" size={13}/>Администратор</span> :
            <button className="btn btn-secondary !min-h-8 !px-3 !py-1.5 !text-xs" disabled={busyId === profile.id} onClick={() => void toggleRole(profile)}>{profile.role === "admin" ? "Снять админа" : "Сделать админом"}</button>}
        </li>)}</ul>}
    </Panel>
  </>;
}

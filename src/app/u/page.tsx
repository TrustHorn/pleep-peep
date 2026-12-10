"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-context";
import { useCall } from "@/components/call-context";
import { ProfileBody, ProfileHeader } from "@/components/profile-view";
import { EmptyState, Icon } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { ONLINE_WINDOW_MS, type ProfileView } from "@/lib/profile";

export default function UserProfilePage() {
  return <Suspense fallback={<p role="status" className="py-20 text-center text-xs text-muted">Открываем профиль…</p>}><UserProfile/></Suspense>;
}

function UserProfile() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const { user } = useAuth();
  const { online } = useCall();
  const [state, setState] = useState<{ id: string; profile: ProfileView | null; error: string; at: number } | null>(null);

  useEffect(() => {
    if (user && id === user.id) { router.replace("/profile/"); return; }
    if (!id) return;
    let active = true;
    void supabase.rpc("profile_view", { p_user: id }).then(({ data, error }) => { if (active) setState({ id, profile: error ? null : data as ProfileView, error: error?.message ?? "", at: Date.now() }); });
    return () => { active = false; };
  }, [id, user, router]);

  if (!id) return <EmptyState title="Профиль не выбран" description="Откройте профиль из чата, со страницы «Коллеги» или «Команда»."><Link href="/people/" className="btn btn-primary">Коллеги</Link></EmptyState>;
  if (!state || state.id !== id) return <p role="status" className="py-20 text-center text-xs text-muted">Открываем профиль…</p>;
  if (!state.profile) return <EmptyState title="Профиль недоступен" description={state.error.includes("коллегам") ? "Профиль видят только коллеги — люди из общих рабочих пространств." : "Такого человека нет или ссылка устарела."}><Link href="/people/" className="btn btn-primary">К коллегам</Link></EmptyState>;
  const profile = state.profile;
  const isOnline = online.some((entry) => entry.userId === profile.id) || (!!profile.last_seen_at && state.at - new Date(profile.last_seen_at).getTime() < ONLINE_WINDOW_MS);
  return <>
    <button onClick={() => router.back()} className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink"><Icon name="arrow-left" size={15}/>Назад</button>
    <ProfileHeader profile={profile} online={isOnline}><Link href="/chat/" className="btn btn-primary"><Icon name="message" size={15}/>В чат команды</Link><Link href="/people/" className="btn btn-secondary">Все коллеги</Link></ProfileHeader>
    <ProfileBody profile={profile} online={isOnline} self={false}/>
  </>;
}

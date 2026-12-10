"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, roleName } from "./chat-parts";
import { Icon, Panel } from "./ui";
import { lastSeenLabel, localTime, socialLabels, socialUrl, type ProfileView, type Socials } from "@/lib/profile";

const actionIcon = (action: string) => action.startsWith("content") ? "video" : action.includes("comment") ? "message" : action.includes("post") || action.includes("competitor") ? "chart" : action.includes("ai") || action.includes("script") ? "sparkles" : action.includes("member") || action.includes("role") ? "users" : "clock";

/** Шапка профиля: баннер (картинка или цвет), аватар, имя, статус. */
export function ProfileHeader({ profile, online, children }: { profile: Pick<ProfileView, "id" | "name" | "avatar_url" | "banner_url" | "banner_color" | "accent_color" | "status_text">; online?: boolean; children?: React.ReactNode }) {
  const accent = profile.accent_color ?? "#ef7956";
  return <Panel className="overflow-hidden">
    <div className="relative h-40 sm:h-52" style={{ background: profile.banner_url ? undefined : `linear-gradient(135deg, ${profile.banner_color ?? "#2b3a2a"} 0%, color-mix(in srgb, ${profile.banner_color ?? "#2b3a2a"} 55%, ${accent}) 100%)` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {profile.banner_url && <img src={profile.banner_url} alt="" className="h-full w-full object-cover"/>}
    </div>
    <div className="flex flex-wrap items-end gap-4 px-5 pb-5 sm:px-7">
      <div className="-mt-12 rounded-full p-1.5" style={{ background: "var(--color-surface)" }}><Avatar profile={{ user_id: profile.id, name: profile.name, avatar_url: profile.avatar_url }} size={104} online={online}/></div>
      <div className="min-w-0 flex-1 pt-3"><h1 className="truncate text-2xl font-semibold tracking-tight">{profile.name}</h1>{profile.status_text && <p className="mt-1 truncate text-sm text-muted">{profile.status_text}</p>}</div>
      <div className="flex flex-wrap gap-2 pt-3">{children}</div>
    </div>
    <div className="h-1" style={{ background: accent }}/>
  </Panel>;
}

/** Профиль целиком: о себе, контакты, общие команды, активность. */
export function ProfileBody({ profile, online, self }: { profile: ProfileView; online: boolean; self: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(timer); }, []);
  const time = localTime(profile.timezone, now);
  const links = (Object.keys(socialLabels) as (keyof Socials)[]).map((key) => ({ key, url: socialUrl(key, profile.socials?.[key]), label: socialLabels[key], value: profile.socials?.[key] })).filter((item) => item.url);
  const accent = profile.accent_color ?? "var(--color-accent)";
  return <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
    <div className="space-y-5">
      <Panel className="p-6"><h2 className="text-sm font-semibold">О себе</h2><p className="mt-2 text-[13.5px] leading-7 whitespace-pre-line text-muted">{profile.bio || (self ? "Расскажите коллегам, чем вы занимаетесь в команде. Нажмите «Редактировать профиль»." : "Пока ничего не рассказал(а) о себе.")}</p>
        {links.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{links.map((item) => <a key={item.key} href={item.url!} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-canvas px-3 py-1.5 text-xs font-medium hover:border-[#b9c1b4]"><Icon name={item.key === "instagram" ? "instagram" : item.key === "tiktok" ? "tiktok" : item.key === "telegram" ? "send" : "arrow-up-right"} size={14} style={{ color: accent }}/>{item.label}</a>)}</div>}
      </Panel>
      <Panel className="p-6"><h2 className="text-sm font-semibold">Последние действия</h2><p className="mt-1 text-xs text-muted">{self ? "В ваших рабочих пространствах" : "В пространствах, где вы вместе"}</p>
        {profile.activity.length ? <ol className="mt-4 space-y-3">{profile.activity.map((item, index) => <li key={index} className="flex gap-3 text-xs"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-soft" style={{ color: accent }}><Icon name={actionIcon(item.action)} size={14}/></span><span className="min-w-0"><span className="block leading-5">{item.title}</span><span className="text-muted">{item.workspace} · {new Date(item.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></span></li>)}</ol> : <p className="mt-4 text-xs text-muted">Пока нет действий.</p>}
      </Panel>
    </div>
    <div className="space-y-5">
      <Panel className="p-6"><dl className="space-y-3 text-xs">
        <div className="flex justify-between gap-3"><dt className="text-muted">Статус</dt><dd className={online ? "font-semibold text-positive" : ""}>{lastSeenLabel(profile.last_seen_at, { online, hidden: profile.last_seen_hidden, now })}</dd></div>
        {time && <div className="flex justify-between gap-3"><dt className="text-muted">Местное время</dt><dd>{time}</dd></div>}
        {profile.city && <div className="flex justify-between gap-3"><dt className="text-muted">Город</dt><dd>{profile.city}</dd></div>}
        <div className="flex justify-between gap-3"><dt className="text-muted">Почта</dt><dd className="truncate">{profile.email}</dd></div>
        {profile.created_at && <div className="flex justify-between gap-3"><dt className="text-muted">В pleep·peep с</dt><dd>{new Date(profile.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}</dd></div>}
      </dl>
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-center"><div><p className="text-xl font-semibold">{profile.stats.messages}</p><p className="text-[11px] text-muted">сообщений в чате</p></div><div><p className="text-xl font-semibold">{profile.stats.actions}</p><p className="text-[11px] text-muted">действий в журнале</p></div></div>
      </Panel>
      <Panel className="p-6"><h2 className="text-sm font-semibold">{self ? "Мои команды" : "Общие команды"}</h2>
        <ul className="mt-3 space-y-2">{profile.workspaces.map((workspace) => <li key={workspace.id} className="flex items-center justify-between gap-3 rounded-xl bg-canvas px-3 py-2.5 text-xs"><span className="flex min-w-0 items-center gap-2"><Icon name="users" size={14} className="shrink-0 text-muted"/><span className="truncate font-medium">{workspace.name}</span></span><span className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: "color-mix(in srgb, " + (profile.accent_color ?? "#ef7956") + " 16%, transparent)", color: profile.accent_color ?? "var(--color-accent)" }}>{roleName(workspace.role)}</span></li>)}</ul>
        {!self && <Link href="/chat/" className="btn btn-secondary mt-4 w-full text-xs"><Icon name="message" size={15}/>Написать в чат команды</Link>}
      </Panel>
    </div>
  </div>;
}

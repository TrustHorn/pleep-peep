"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCall } from "@/components/call-context";
import { Avatar } from "@/components/chat-parts";
import { EmptyState, Icon, PageHeading, Panel } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { lastSeenLabel, ONLINE_WINDOW_MS, type Colleague } from "@/lib/profile";

type Filter = "all" | "online";

export default function PeoplePage() {
  const { online } = useCall();
  const [people, setPeople] = useState<Colleague[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const load = () => supabase.rpc("profile_colleagues").then(({ data, error: loadError }) => { if (loadError) setError(loadError.message); else { setPeople((data ?? []) as Colleague[]); setError(""); } setNow(Date.now()); });
    void load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, []);

  const onlineIds = useMemo(() => new Set(online.map((entry) => entry.userId)), [online]);
  const isOnline = (person: Colleague) => onlineIds.has(person.user_id) || (!!person.last_seen_at && now - new Date(person.last_seen_at).getTime() < ONLINE_WINDOW_MS);
  const visible = (people ?? [])
    .filter((person) => filter === "all" || isOnline(person))
    .filter((person) => !query.trim() || `${person.name} ${person.city ?? ""} ${person.workspaces.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(isOnline(b)) - Number(isOnline(a)) || (b.last_seen_at ?? "").localeCompare(a.last_seen_at ?? ""));
  const onlineCount = (people ?? []).filter(isOnline).length;

  return <>
    <PageHeading eyebrow="ЛЮДИ" title="Коллеги" description="Все, с кем у вас есть общее рабочее пространство: кто сейчас в сети и когда заходили остальные."><Link href="/team/" className="btn btn-secondary"><Icon name="plus" size={16}/>Пригласить в команду</Link></PageHeading>
    {error && <p role="alert" className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-xs text-warning">Не удалось загрузить коллег: {error}</p>}
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <div className="relative min-w-[220px] flex-1 sm:max-w-sm"><Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"/><input className="input pl-9" placeholder="Имя, город или команда" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Поиск коллег"/></div>
      <div className="flex gap-1 rounded-xl bg-surface p-1 ring-1 ring-border">{([["all", `Все · ${people?.length ?? 0}`], ["online", `В сети · ${onlineCount}`]] as const).map(([id, label]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === id ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{label}</button>)}</div>
    </div>
    {people === null && !error ? <p role="status" className="py-16 text-center text-xs text-muted">Загружаем коллег…</p>
      : people && people.length === 0 ? <EmptyState title="Пока вы работаете один" description="Пригласите коллег по почте на странице «Команда» — после регистрации они появятся здесь."><Link href="/team/" className="btn btn-primary">Пригласить</Link></EmptyState>
      : visible.length === 0 ? <p className="py-16 text-center text-xs text-muted">Никого не нашли.</p>
      : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map((person) => {
        const live = isOnline(person);
        return <Link key={person.user_id} href={`/u/?id=${person.user_id}`} className="group block"><Panel className="h-full overflow-hidden transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
          <div className="h-2" style={{ background: person.accent_color ?? "#ef7956" }}/>
          <div className="flex gap-3 p-4"><Avatar profile={{ user_id: person.user_id, name: person.name, avatar_url: person.avatar_url }} size={52} online={live}/>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{person.name}</p><p className={`text-xs ${live ? "font-semibold text-positive" : "text-muted"}`}>{lastSeenLabel(person.last_seen_at, { online: live, hidden: !person.last_seen_at, now: new Date(now) })}</p>{person.status_text && <p className="mt-1 truncate text-xs text-muted">{person.status_text}</p>}</div>
          </div>
          <div className="flex flex-wrap gap-1.5 border-t border-border px-4 py-3">{person.city && <span className="rounded-md bg-canvas px-2 py-0.5 text-[11px] text-muted">{person.city}</span>}{person.workspaces.map((name) => <span key={name} className="rounded-md bg-soft px-2 py-0.5 text-[11px] font-medium">{name}</span>)}</div>
        </Panel></Link>;
      })}</div>}
  </>;
}

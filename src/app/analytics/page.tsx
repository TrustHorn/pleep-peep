"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useCompetitorAccounts, usePosts } from "@/components/competitor-context";
import { useWorkspaceAccess } from "@/components/workspace-context";
import { EmptyState, Icon, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { compactNumber, downloadText, percent, platforms, type Platform } from "@/lib/data";
import { accountStats, durationBuckets, engagementRate, formatDate, formatDateRange, inRange, topicStats, type ErBase } from "@/lib/analytics";
import { deniedReason } from "@/lib/permissions";

type SortKey = "views" | "er" | "duration" | "date";

export default function AnalyticsPage() {
  const { toast, dateRange } = useWorkspace();
  const access = useWorkspaceAccess();
  const [accounts] = useCompetitorAccounts();
  const [posts] = usePosts();
  const [platform, setPlatform] = useState<Platform | "all">("all");
  const [base, setBase] = useState<ErBase>("views");
  const [sort, setSort] = useState<SortKey>("views");
  const accountOf = (id: string) => accounts.find((account) => account.id === id);
  const er = (post: (typeof posts)[number]) => engagementRate(post, base, accountOf(post.accountId)?.followers ?? null);

  const rows = useMemo(() => inRange(posts, dateRange).filter((post) => platform === "all" || accountOf(post.accountId)?.platform === platform).sort((a, b) => {
    if (sort === "date") return b.date.localeCompare(a.date);
    const value = (post: typeof a) => sort === "er" ? er(post) : sort === "duration" ? post.duration : post.views;
    return (value(b) ?? -1) - (value(a) ?? -1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [posts, dateRange, platform, sort, base, accounts]);
  const withDuration = rows.filter((post) => post.duration !== null);
  const avgDuration = withDuration.length ? Math.round(withDuration.reduce((sum, post) => sum + (post.duration ?? 0), 0) / withDuration.length) : null;
  const best = [...rows].filter((post) => er(post) !== null).sort((a, b) => (er(b) ?? 0) - (er(a) ?? 0))[0];
  const topics = topicStats(rows);
  const durations = durationBuckets(rows).filter((bucket) => bucket.posts);
  const baseLabel = base === "views" ? "по просмотрам" : "по подписчикам";
  const missingFollowers = base === "followers" && rows.some((post) => !accountOf(post.accountId)?.followers);

  function exportCsv() {
    const header = "Название;Аккаунт;Платформа;Дата;Просмотры;Лайки;Комментарии;Репосты;Сохранения;Длительность, с;ER " + baseLabel + ", %";
    const lines = rows.map((post) => { const account = accountOf(post.accountId); return [post.title.replace(/;/g, ","), `@${account?.handle ?? ""}`, account?.platform ?? "", post.date, post.views ?? "н/д", post.likes, post.comments, post.shares, post.saves ?? "н/д", post.duration ?? "н/д", er(post)?.toFixed(2) ?? "н/д"].join(";"); });
    downloadText("pleep-peep-analytics.csv", [header, ...lines].join("\n"), "text/csv");
    toast("Таблица выгружена в CSV");
  }

  if (!posts.length) return <>
    <PageHeading eyebrow="МЕТРИКИ И СРАВНЕНИЯ" title="Аналитика" description="Сравнение публикаций и аккаунтов по внесённым данным."/>
    <Panel><EmptyState title="Пока нечего анализировать" description="Добавьте публикации вручную или загрузите CSV — здесь появятся сравнения по ER, темам и длительности."><Link href="/posts/" className="btn btn-primary">К публикациям<Icon name="arrow-right" size={16}/></Link></EmptyState></Panel>
  </>;

  return <>
    <PageHeading eyebrow="МЕТРИКИ И СРАВНЕНИЯ" title="Аналитика" description="Недоступные метрики остаются пустыми — мы их не придумываем.">
      <button className="btn btn-secondary" onClick={exportCsv} disabled={!rows.length || !access.can("exportReports")} title={deniedReason(access.role, "exportReports")}><Icon name="download" size={16}/>Выгрузить CSV</button>
    </PageHeading>
    <p className="mb-4 text-xs text-muted">Период: {formatDateRange(dateRange)} · публикаций в выборке: {rows.length}</p>
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <div className="flex gap-1 rounded-xl bg-surface p-1 ring-1 ring-border" role="group" aria-label="Платформа">{(["all", ...platforms] as const).map((item) => <button key={item} aria-pressed={platform === item} onClick={() => setPlatform(item)} className={`rounded-lg px-3 py-2 text-xs font-medium ${platform === item ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{item === "all" ? "Все платформы" : item}</button>)}</div>
      <div className="flex items-center gap-2 text-xs"><span className="text-muted">База ER:</span><div className="flex gap-1 rounded-xl bg-surface p-1 ring-1 ring-border" role="group" aria-label="База расчёта ER">{([["views", "Просмотры"], ["followers", "Подписчики"]] as const).map(([key, label]) => <button key={key} aria-pressed={base === key} onClick={() => setBase(key)} className={`rounded-lg px-3 py-2 text-xs font-medium ${base === key ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{label}</button>)}</div></div>
      <label className="ml-auto flex items-center gap-2 text-xs"><span className="text-muted">Сортировка</span><select className="input !w-auto !py-2 !text-xs" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}><option value="views">Просмотры</option><option value="er">ER</option><option value="duration">Длительность</option><option value="date">Дата</option></select></label>
    </div>
    {missingFollowers && <p role="note" className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-xs text-warning">У некоторых аккаунтов не указано число подписчиков — для их публикаций ER по подписчикам не считается. Укажите подписчиков на странице «Аккаунты».</p>}
    <div className="mb-5 grid gap-4 sm:grid-cols-3">
      <Panel className="p-5"><p className="text-xs text-muted">Публикаций в выборке</p><p className="mt-3 text-3xl font-semibold tracking-tight">{rows.length}</p></Panel>
      <Panel className="p-5"><p className="text-xs text-muted">Средняя длительность</p><p className="mt-3 text-3xl font-semibold tracking-tight">{avgDuration === null ? "—" : `${avgDuration} с`}</p><p className="mt-1 text-xs text-muted">по {withDuration.length} публикациям с известной длительностью</p></Panel>
      <Panel className="p-5"><p className="text-xs text-muted">Лучший ER {baseLabel}</p><p className="mt-3 text-3xl font-semibold tracking-tight">{best ? percent(er(best)) : "—"}</p>{best && <p className="mt-1 truncate text-xs text-muted">{best.title}</p>}</Panel>
    </div>
    <Panel className="overflow-hidden">
      <div className="border-b border-border px-5 py-4 sm:px-6"><h2 className="text-base font-semibold tracking-tight">Публикации</h2><p className="mt-1 text-xs text-muted">ER = (лайки + комментарии + репосты + сохранения) / {base === "views" ? "просмотры" : "подписчики аккаунта"} × 100%. Недоступные сохранения не учитываются.</p></div>
      {rows.length ? <div className="relative overflow-x-auto"><table className="w-full min-w-[860px] text-left text-xs"><thead className="bg-canvas/60 text-xs text-muted"><tr>{["Публикация", "Платформа", "Просмотры", "Лайки", "Комм.", "Репосты", "Сохр.", "Длит.", "ER"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-medium first:px-6">{heading}</th>)}</tr></thead>
        <tbody>{rows.map((post) => { const account = accountOf(post.accountId); return <tr key={post.id} className="border-t border-border/80 hover:bg-canvas/70"><th scope="row" className="max-w-[300px] px-6 py-4 font-normal"><span className="block truncate font-semibold">{post.title}</span><span className="mt-0.5 block text-xs text-muted">@{account?.handle ?? "?"} · {formatDate(post.date)}</span></th><td className="px-4">{account && <PlatformBadge platform={account.platform}/>}</td><td className="px-4 tabular-nums">{compactNumber(post.views)}</td><td className="px-4 tabular-nums">{compactNumber(post.likes)}</td><td className="px-4 tabular-nums">{compactNumber(post.comments)}</td><td className="px-4 tabular-nums">{compactNumber(post.shares)}</td><td className="px-4 tabular-nums">{compactNumber(post.saves)}</td><td className="px-4 tabular-nums">{post.duration === null ? "—" : `${post.duration} с`}</td><td className="px-4 font-semibold tabular-nums">{percent(er(post))}</td></tr>; })}</tbody></table></div>
        : <EmptyState title="За период публикаций нет" description="Выберите другой период или платформу."/>}
    </Panel>
    <div className="mt-5 grid gap-5 lg:grid-cols-3">
      <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Темы</h2><p className="mt-1 mb-5 text-xs text-muted">ER по просмотрам · публикаций</p>
        {topics.length ? <div className="space-y-4">{topics.slice(0, 6).map((item) => <div key={item.topic}><div className="mb-1.5 flex justify-between gap-2 text-xs"><span className="truncate">{item.topic} <span className="text-muted">· {item.posts}</span></span><span className="font-medium">{percent(item.er)}</span></div><div className="h-1.5 rounded-full bg-canvas"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (item.er ?? 0) / (topics[0].er || 1) * 100)}%` }}/></div></div>)}</div> : <p className="text-xs leading-6 text-muted">Укажите тему у публикаций, чтобы сравнить их.</p>}
      </Panel>
      <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Длительность</h2><p className="mt-1 mb-5 text-xs text-muted">ER по просмотрам · публикаций</p>
        {durations.length ? <ul className="space-y-3 text-xs">{durations.map((bucket) => <li key={bucket.label} className="flex justify-between"><span>{bucket.label} <span className="text-muted">· {bucket.posts}</span></span><b>{percent(bucket.er)}</b></li>)}</ul> : <p className="text-xs leading-6 text-muted">Укажите длительность у публикаций.</p>}
      </Panel>
      <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Аккаунты</h2><p className="mt-1 mb-4 text-xs text-muted">ER по просмотрам за период</p>
        <ul className="divide-y divide-border text-xs">{accounts.map((account) => { const stats = accountStats(account, posts, dateRange); return <li key={account.id} className="flex items-center justify-between gap-3 py-3"><span className="min-w-0"><span className="block truncate font-medium">{account.name}{account.own && <span className="ml-1 text-accent">· мой</span>}</span><span className="text-xs text-muted">@{account.handle} · {stats.posts} публ.</span></span><span className="shrink-0 text-right tabular-nums"><span className="block font-medium">{percent(stats.er)}</span><span className="text-xs text-muted">{stats.postsWithViews ? compactNumber(stats.views) : "—"} просм.</span></span></li>; })}</ul>
        <Link href="/compare/" className="mt-3 inline-block text-xs font-semibold text-accent">Сравнить два аккаунта</Link>
      </Panel>
    </div>
    <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-muted"><Icon name="info" size={13} className="mt-0.5 shrink-0"/>Выводы носят вероятностный характер: алгоритмы платформ закрыты, а выборка ограничена внесёнными публикациями.</p>
  </>;
}

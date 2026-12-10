"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { useWorkspace } from "./app-shell";
import { useComments, useCompetitorAccounts, usePosts } from "./competitor-context";
import { useProjects } from "./project-context";
import { EmptyState, Icon, PageHeading, Panel, PlatformBadge } from "./ui";
import { TeamNotesModal } from "./team-notes-modal";
import { useWorkspaceAccess } from "./workspace-context";
import { compactNumber, downloadText, percent, type Post } from "@/lib/data";
import { commentSummary, dateRangeDays, durationBuckets, engagementRate, formatDate, formatDateRange, growth, inRange, previousDateRange, shiftDate, summarize, tagStats, topicStats, type DateRange } from "@/lib/analytics";
import { deniedReason } from "@/lib/permissions";

const compact = (value: number) => new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 2 }).format(value);

function TrendChart({ metric, dateRange, posts }: { metric: "views" | "er"; dateRange: DateRange; posts: Post[] }) {
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const days = dateRangeDays(dateRange);
  const bucketCount = Math.min(15, days);
  const buckets = Array.from({ length: bucketCount }, (_, index) => ({ from: shiftDate(dateRange.from, Math.floor(index * days / bucketCount)), to: shiftDate(dateRange.from, Math.floor((index + 1) * days / bucketCount) - 1) }));
  const valuesFor = (offset: number) => buckets.map((bucket) => {
    const stats = summarize(inRange(posts, { from: shiftDate(bucket.from, offset), to: shiftDate(bucket.to, offset) }));
    return metric === "views" ? stats.views : stats.er ?? 0;
  });
  const values = valuesFor(0);
  const previousValues = valuesFor(-days);
  const domain = Math.max(metric === "views" ? 1 : 10, ...values, ...previousValues) * 1.1;
  const coordinates = (data: number[]) => data.map((value, index) => ({ x: data.length === 1 ? 400 : index * 800 / (data.length - 1), y: 195 - value / domain * 180 }));
  const points = coordinates(values);
  const pathFor = (data: typeof points) => data.reduce((path, point, index) => {
    if (!index) return `M ${point.x} ${point.y}`;
    return `${path} L ${point.x} ${point.y}`;
  }, "");
  const curve = pathFor(points);
  const previousCurve = pathFor(coordinates(previousValues));
  const valueLabel = (value: number) => metric === "views" ? compact(value) : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`;
  const current = hover === null ? null : points[hover];
  return <div className="mt-6">
    <div className="flex gap-3"><div className="flex h-[192px] w-9 shrink-0 flex-col justify-between pb-1 text-[11px] text-muted">{[1, .75, .5, .25, 0].map((fraction) => <span key={fraction}>{valueLabel(domain * fraction)}</span>)}</div>
      <div className="relative min-w-0 flex-1" onMouseLeave={() => setHover(null)}>
        <svg viewBox="0 0 800 210" preserveAspectRatio="none" className="h-[195px] w-full overflow-visible" role="img" aria-label={`${metric === "views" ? "Просмотры" : "Вовлечённость"}: ${formatDateRange(dateRange)}`} onMouseMove={(event) => { const bounds = event.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(bucketCount - 1, Math.round((event.clientX - bounds.left) / bounds.width * (bucketCount - 1))))); }}>
          <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ef7956" stopOpacity=".17"/><stop offset="100%" stopColor="#ef7956" stopOpacity="0"/></linearGradient></defs>
          {[12, 57, 102, 147, 192].map((y) => <line key={y} x1="0" x2="800" y1={y} y2={y} stroke="#e9ece5" strokeDasharray="3 5"/>)}
          <path d={`${curve} L 800 205 L 0 205 Z`} fill={`url(#${gradientId})`}/>
          <path d={previousCurve} fill="none" stroke="#c9cfc1" strokeWidth="2" strokeDasharray="5 6"/>
          <path className="chart-line" d={curve} fill="none" stroke="#eb805d" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
          {points.length === 1 && <circle cx={points[0].x} cy={points[0].y} r="4" fill="#eb805d"/>}
          {current && <><line x1={current.x} x2={current.x} y1="0" y2="205" stroke="#d7b9a4" strokeDasharray="3 4"/><circle cx={current.x} cy={current.y} r="5" fill="#ef7956" stroke="white" strokeWidth="3"/></>}
        </svg>
        {current && hover !== null && <div className="pointer-events-none absolute -top-1 rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-md" style={{ left: `${Math.min(81, Math.max(1, current.x / 8 - 5))}%` }}>{formatDate(buckets[hover].from, true)}{buckets[hover].from !== buckets[hover].to ? ` — ${formatDate(buckets[hover].to, true)}` : ""}: {valueLabel(values[hover])}</div>}
        <div className="mt-3 flex justify-between text-[11px] text-muted">{Array.from({ length: Math.min(5, days) }, (_, index) => <span key={index}>{formatDate(shiftDate(dateRange.from, Math.round(index * (days - 1) / Math.max(1, Math.min(5, days) - 1))), true)}</span>)}</div>
      </div>
    </div>
    <div className="mt-5 flex flex-wrap items-center justify-center gap-5 border-t border-border/70 pt-4 text-[11px] text-muted"><span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-accent"/>Текущий период</span><span className="inline-flex items-center gap-2"><span className="w-4 border-t border-dashed border-[#b9c0ae]"/>Предыдущий период</span></div>
  </div>;
}


const change = (value: number | null) => value === null ? "нет данных для сравнения" : `${value >= 0 ? "+" : ""}${value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}% к прошлому периоду`;

/** Подсказка «pleep заметил»: самый заметный сигнал в данных периода, без выдумок. */
function insightFor(posts: Post[]) {
  if (posts.length < 3) return null;
  const topics = topicStats(posts).filter((item) => item.posts >= 2 && item.er !== null);
  const buckets = durationBuckets(posts).filter((item) => item.posts >= 2 && item.er !== null);
  const overall = summarize(posts).er;
  const bestTopic = topics[0];
  const bestDuration = [...buckets].sort((a, b) => (b.er ?? 0) - (a.er ?? 0))[0];
  if (bestTopic && overall && bestTopic.er! > overall * 1.15) return { title: `Тема «${bestTopic.topic}» вовлекает лучше`, text: `ER ${percent(bestTopic.er)} против ${percent(overall)} в среднем по ${posts.length} публикациям. Выборка по теме: ${bestTopic.posts}.`, prompt: bestTopic.topic };
  if (bestDuration && overall && bestDuration.er! > overall * 1.15) return { title: `Ролики ${bestDuration.label} работают лучше`, text: `ER ${percent(bestDuration.er)} против ${percent(overall)} в среднем. Публикаций этой длины: ${bestDuration.posts}.`, prompt: `короткий ролик ${bestDuration.label}` };
  const leader = [...posts].filter((post) => post.views !== null).sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];
  return leader ? { title: "Разберите лидера периода", text: `«${leader.title}» — ${compactNumber(leader.views)} просмотров. Посмотрите, чем он отличается: первые секунды, длительность, тема.`, prompt: leader.topic || leader.title } : null;
}

export default function Dashboard() {
  const { dateRange, toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const [accounts] = useCompetitorAccounts();
  const [posts] = usePosts();
  const [comments] = useComments();
  const [projects] = useProjects();
  const [metric, setMetric] = useState<"views" | "er">("views");
  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);
  const current = useMemo(() => inRange(posts, dateRange), [posts, dateRange]);
  const totals = summarize(current);
  const previous = summarize(inRange(posts, previousDateRange(dateRange)));
  const periodLabel = formatDateRange(dateRange);
  const accountOf = (id: string) => accounts.find((account) => account.id === id);
  const top = [...current].sort((a, b) => (b.views ?? -1) - (a.views ?? -1)).slice(0, 3);
  const tags = tagStats(current).slice(0, 5);
  const periodComments = comments.filter((comment) => current.some((post) => post.id === comment.postId));
  const audience = commentSummary(periodComments);
  const insight = insightFor(current);
  const steps = [
    { done: projects.length > 0, title: "Создайте проект", href: "/projects/" },
    { done: accounts.length > 0, title: "Добавьте свой аккаунт и конкурентов", href: "/competitors/" },
    { done: posts.length > 0, title: "Внесите публикации или загрузите CSV", href: "/posts/" },
    { done: comments.length > 0, title: "Вставьте комментарии аудитории", href: "/posts/" },
    { done: comments.some((comment) => comment.analysis), title: "Разберите комментарии с AI", href: "/comments/" },
  ];
  const stats = [
    { label: "Просмотры", value: totals.postsWithViews ? compact(totals.views) : "—", change: change(growth(totals.views, previous.views)), icon: "eye" },
    { label: "Вовлечённость · ER", value: percent(totals.er), change: totals.er !== null && previous.er !== null ? `${totals.er >= previous.er ? "+" : ""}${(totals.er - previous.er).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} п.п. к прошлому периоду` : "нет данных для сравнения", icon: "heart" },
    { label: "Публикаций за период", value: String(totals.posts), change: change(growth(totals.posts, previous.posts)), icon: "video" },
    { label: "Комментариев (по статистике)", value: compact(totals.comments), change: change(growth(totals.comments, previous.comments)), icon: "message" },
  ];

  function downloadOverview() {
    const lines = [`PLEEP·PEEP — обзор за ${periodLabel}`, "", ...stats.map((stat) => `${stat.label}: ${stat.value} (${stat.change})`), "", `Аккаунтов: ${accounts.length}. Публикаций за период: ${current.length}.`, "Лучшие публикации:", ...top.map((post, index) => `${index + 1}. ${post.title} — @${accountOf(post.accountId)?.handle ?? "?"}, просмотры ${compactNumber(post.views)}, ER ${percent(engagementRate(post, "views"))}`), "", "ER = (лайки + комментарии + репосты + сохранения) / просмотры × 100%. Источник: публикации, внесённые командой."];
    downloadText("pleep-peep-overview.txt", lines.join("\n"));
    toast("Обзор скачан");
  }

  if (!posts.length) return <>
    <PageHeading eyebrow="ДОБРО ПОЖАЛОВАТЬ" title="Начнём с данных" description="Аналитика появится, как только в пространстве будут публикации. Пять шагов — и у вас первый отчёт."/>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)]">
      <Panel className="p-6"><ol className="space-y-3">{steps.map((step, index) => <li key={step.title}><Link href={step.href} className="flex items-center gap-3 rounded-xl border border-border bg-canvas p-4 text-sm hover:border-[#b9c1b4]"><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${step.done ? "bg-success-soft text-positive" : "bg-soft text-ink"}`}>{step.done ? <Icon name="check" size={14}/> : index + 1}</span><span className={step.done ? "text-muted line-through" : "font-medium"}>{step.title}</span><Icon name="arrow-right" size={15} className="ml-auto text-muted"/></Link></li>)}</ol></Panel>
      <section className="rounded-[22px] bg-sand p-6 text-xs leading-6 text-muted"><h2 className="text-base font-semibold text-ink">Откуда брать данные</h2><p className="mt-3"><b className="text-ink">TikTok:</b> TikTok Studio → Аналитика → Контент → экспорт, или скопируйте цифры из статистики ролика.</p><p className="mt-2"><b className="text-ink">Instagram:</b> Meta Business Suite → Статистика → Контент → Экспорт данных.</p><p className="mt-2"><b className="text-ink">Конкуренты:</b> просмотры, лайки и комментарии видны под публикацией — внесите их вручную.</p><Link href="/posts/" className="btn btn-primary mt-5">К публикациям<Icon name="arrow-right" size={15}/></Link></section>
    </div>
  </>;

  return <>
    <PageHeading eyebrow="СОБИРАЕМ СИГНАЛЫ. НАХОДИМ СМЫСЛЫ." title="Обзор" description={`Аккаунтов: ${accounts.length} · публикаций за период: ${current.length} из ${posts.length}.`}>
      <button onClick={downloadOverview} className="btn btn-secondary" disabled={!access.can("exportReports")} title={deniedReason(access.role, "exportReports")}><Icon name="download" size={16}/>Скачать обзор</button>
    </PageHeading>
    {steps.some((step) => !step.done) && <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-xs"><span className="text-muted">Осталось:</span>{steps.filter((step) => !step.done).map((step) => <Link key={step.title} href={step.href} className="badge hover:text-ink">{step.title}</Link>)}</div>}
    <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">{stats.map((stat) => <Panel key={stat.label} className="p-4 sm:p-5"><div className="mb-5 flex items-center justify-between gap-2"><span className="text-xs text-muted">{stat.label}</span><Icon name={stat.icon} size={17} className="text-[#b2b9a9]"/></div><p className="text-[27px] leading-none font-semibold tracking-tight">{stat.value}</p><p className="mt-3 text-[11px] text-muted">{stat.change}</p></Panel>)}</div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(270px,1fr)]">
      <Panel className="min-w-0 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-[16px] font-semibold tracking-tight">Как меняется внимание</h2><p className="mt-1.5 text-xs text-muted">{periodLabel} · сравнение с предыдущим периодом</p></div><div className="flex gap-1 rounded-xl bg-canvas p-1" role="group" aria-label="Показатель">{(["views", "er"] as const).map((item) => <button key={item} aria-pressed={metric === item} onClick={() => setMetric(item)} className={`rounded-lg px-3 py-1.5 text-xs font-medium ${metric === item ? "bg-ink text-white" : "text-muted"}`}>{item === "views" ? "Просмотры" : "ER"}</button>)}</div></div>
        {current.length ? <TrendChart key={`${dateRange.from}-${dateRange.to}-${metric}`} metric={metric} dateRange={dateRange} posts={posts}/> : <EmptyState title="За период публикаций нет" description="Выберите другой период в календаре вверху или добавьте публикации."/>}
      </Panel>
      <section className="relative flex flex-col overflow-hidden rounded-[22px] bg-[#fae6d9] p-6">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#e9bd9f] px-2.5 py-1 text-[11px] font-semibold tracking-wider text-[#a46644]"><Icon name="sparkles" size={12}/>PLEEP ЗАМЕТИЛ</span>
        {insight ? <><h2 className="mt-5 text-[22px] leading-[1.25] font-semibold tracking-tight">{insight.title}</h2><p className="mt-3 text-xs leading-[1.9] text-[#96795f]">{insight.text}</p><Link href={`/ai-studio/?topic=${encodeURIComponent(insight.prompt)}`} className="mt-auto flex items-center justify-between border-t border-[#ebcbb5] pt-4 text-xs font-semibold text-[#8b5033]">Превратить в сценарий<Icon name="arrow-up-right" size={17}/></Link></>
          : <><h2 className="mt-5 text-[22px] leading-[1.25] font-semibold tracking-tight">Нужно больше публикаций</h2><p className="mt-3 text-xs leading-[1.9] text-[#96795f]">Чтобы заметить закономерность, нужно хотя бы 3 публикации за период. Сейчас: {current.length}.</p></>}
        <p className="mt-4 text-[11px] text-[#a88a70]">Правило: тема или длительность с ER выше среднего на 15% при выборке от 2 публикаций.</p>
      </section>
    </div>
    <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(270px,1fr)]">
      <Panel className="min-w-0 p-5 sm:p-6"><div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-[16px] font-semibold tracking-tight">Контент, который заметили</h2><p className="mt-1.5 text-xs text-muted">Публикации периода с наибольшим числом просмотров</p></div><Link href="/analytics/" className="text-xs font-semibold text-accent">Вся аналитика</Link></div>
        {top.length ? <div className="grid gap-4 sm:grid-cols-3">{top.map((post, index) => { const account = accountOf(post.accountId); return <div key={post.id} className="flex min-w-0 flex-col rounded-2xl border border-border bg-canvas p-4"><div className="flex items-center justify-between"><span className="text-[28px] font-semibold text-[#c9cfc1]">0{index + 1}</span>{account && <PlatformBadge platform={account.platform}/>}</div><p className="mt-3 line-clamp-2 text-sm font-semibold leading-snug">{post.url ? <a href={post.url} target="_blank" rel="noreferrer noopener" className="hover:text-accent">{post.title}</a> : post.title}</p><p className="mt-1 text-xs text-muted">@{account?.handle ?? "?"} · {formatDate(post.date, true)}</p><div className="mt-auto flex justify-between pt-4 text-xs"><span><b>{compactNumber(post.views)}</b> <span className="text-muted">просм.</span></span><span><b>{percent(engagementRate(post, "views"))}</b> <span className="text-muted">ER</span></span></div><button className="mt-3 text-left text-xs text-muted hover:text-accent" onClick={() => setNotesTarget({ id: post.id, title: post.title })}><Icon name="message" size={12} className="mr-1 inline"/>Заметки команды</button></div>; })}</div> : <p className="text-xs text-muted">Нет публикаций за период.</p>}
      </Panel>
      <Panel className="p-6"><h2 className="text-[16px] font-semibold tracking-tight">Аудитория и хештеги</h2>
        {audience.analyzed ? <div className="mt-4 text-xs"><p className="text-muted">Разобрано комментариев: {audience.analyzed}{!audience.reliable && " — выборка небольшая, выводы предварительные"}</p><div className="mt-3 flex h-2 overflow-hidden rounded-full bg-soft"><span className="bg-positive" style={{ width: `${audience.positive / audience.analyzed * 100}%` }}/><span className="bg-[#c9cfc1]" style={{ width: `${audience.neutral / audience.analyzed * 100}%` }}/><span className="bg-danger" style={{ width: `${audience.negative / audience.analyzed * 100}%` }}/></div><ul className="mt-4 space-y-2">{audience.categories.slice(0, 3).map(([name, count]) => <li key={name} className="flex justify-between"><span>{name}</span><b>{count}</b></li>)}</ul></div> : <p className="mt-4 text-xs leading-6 text-muted">Комментарии ещё не разобраны. <Link href="/comments/" className="font-semibold text-accent">Разобрать с AI</Link></p>}
        <div className="mt-6 border-t border-border pt-4"><p className="text-xs text-muted">Частые хештеги периода</p><div className="mt-3 flex flex-wrap gap-2">{tags.length ? tags.map((tag) => <Link key={tag.tag} href="/hashtags/" className="badge hover:text-ink">{tag.tag} · {tag.posts}</Link>) : <span className="text-xs text-muted">Хештеги не указаны</span>}</div></div>
      </Panel>
    </div>
    <p className="mt-5 flex items-start gap-2 text-[11px] leading-5 text-muted"><Icon name="info" size={13} className="mt-0.5 shrink-0"/><span>Источник: публикации, внесённые командой. ER = (лайки + комментарии + репосты + сохранения) / просмотры × 100%, считается только по публикациям с известными просмотрами ({totals.postsWithViews} из {totals.posts}).</span></p>
    {notesTarget && <TeamNotesModal open onClose={() => setNotesTarget(null)} targetId={notesTarget.id} targetTitle={notesTarget.title} toast={toast}/>}
  </>;
}

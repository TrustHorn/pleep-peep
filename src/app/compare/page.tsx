"use client";

import Link from "next/link";
import { useState } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useCompetitorAccounts, usePosts } from "@/components/competitor-context";
import { useWorkspaceAccess } from "@/components/workspace-context";
import { EmptyState, Icon, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { compactNumber, downloadText, percent, type Account } from "@/lib/data";
import { accountPosts, accountStats, durationBuckets, formatDateRange, inRange, tagStats, topicStats } from "@/lib/analytics";
import { deniedReason } from "@/lib/permissions";

type Metric = { label: string; a: number | null; b: number | null; format: (value: number | null) => string; higherIsBetter?: boolean };

export default function ComparePage() {
  const [accounts] = useCompetitorAccounts();
  const [idA, setIdA] = useState("");
  const [idB, setIdB] = useState("");
  const a = accounts.find((item) => item.id === idA) ?? accounts.find((item) => item.own) ?? accounts[0];
  const b = accounts.find((item) => item.id === idB) ?? accounts.find((item) => item.id !== a?.id);

  if (!a || !b || a.id === b.id) return <>
    <PageHeading eyebrow="ЛИЦОМ К ЛИЦУ" title="Сравнение аккаунтов" description="Два аккаунта бок о бок по публикациям за период."/>
    <Panel><EmptyState title="Нужно хотя бы два аккаунта" description="Добавьте свой аккаунт и конкурента, внесите их публикации — и сравните."><Link href="/competitors/" className="btn btn-primary">К аккаунтам<Icon name="arrow-right" size={16}/></Link></EmptyState></Panel>
  </>;

  return <Comparison a={a} b={b} setIdA={setIdA} setIdB={setIdB}/>;
}

function Comparison({ a, b, setIdA, setIdB }: { a: Account; b: Account; setIdA: (id: string) => void; setIdB: (id: string) => void }) {
  const { toast, dateRange } = useWorkspace();
  const access = useWorkspaceAccess();
  const [accounts] = useCompetitorAccounts();
  const [posts] = usePosts();
  const statsA = accountStats(a, posts, dateRange);
  const statsB = accountStats(b, posts, dateRange);
  const postsA = inRange(accountPosts(a, posts), dateRange);
  const postsB = inRange(accountPosts(b, posts), dateRange);
  const avg = (stats: typeof statsA) => stats.postsWithViews ? Math.round(stats.views / stats.postsWithViews) : null;
  const days = Math.max(1, Math.round((Date.parse(dateRange.to) - Date.parse(dateRange.from)) / 86_400_000) + 1);
  const metrics: Metric[] = [
    { label: "Подписчики", a: a.followers, b: b.followers, format: compactNumber },
    { label: "Публикаций за период", a: statsA.posts, b: statsB.posts, format: (value) => value === null ? "—" : String(value) },
    { label: "Публикаций в неделю", a: statsA.posts / days * 7, b: statsB.posts / days * 7, format: (value) => value === null ? "—" : value.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) },
    { label: "Просмотры", a: statsA.postsWithViews ? statsA.views : null, b: statsB.postsWithViews ? statsB.views : null, format: compactNumber },
    { label: "Средние просмотры на публикацию", a: avg(statsA), b: avg(statsB), format: compactNumber },
    { label: "ER по просмотрам", a: statsA.er, b: statsB.er, format: percent },
    { label: "Изменение просмотров к прошлому периоду", a: statsA.growth, b: statsB.growth, format: (value) => value === null ? "—" : `${value >= 0 ? "+" : ""}${value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%` },
  ];
  const leader = (metric: Metric) => metric.a === null || metric.b === null || metric.a === metric.b ? null : (metric.a > metric.b) === (metric.higherIsBetter ?? true) ? "a" : "b";
  const conclusions = [
    statsA.er !== null && statsB.er !== null ? `По вовлечённости (ER по просмотрам) впереди ${statsA.er > statsB.er ? a.name : b.name}: ${percent(Math.max(statsA.er, statsB.er))} против ${percent(Math.min(statsA.er, statsB.er))}.` : "ER нельзя сравнить: у одного из аккаунтов нет публикаций с просмотрами за период.",
    statsA.posts !== statsB.posts ? `${statsA.posts > statsB.posts ? a.name : b.name} публикует чаще (${Math.max(statsA.posts, statsB.posts)} против ${Math.min(statsA.posts, statsB.posts)} за период).` : "Аккаунты публикуют одинаково часто.",
    ...[[a, postsA], [b, postsB]].map(([account, list]) => { const topic = topicStats(list as typeof postsA).find((item) => item.posts >= 2); return topic ? `У ${(account as Account).name} лучшая тема — «${topic.topic}» (ER ${percent(topic.er)}, публикаций: ${topic.posts}).` : null; }).filter((item): item is string => item !== null),
  ];
  const small = statsA.posts < 5 || statsB.posts < 5;

  function exportTxt() {
    const lines = [`СРАВНЕНИЕ: ${a.name} (@${a.handle}, ${a.platform}) и ${b.name} (@${b.handle}, ${b.platform})`, `Период: ${formatDateRange(dateRange)}`, "", ...metrics.map((metric) => `${metric.label}: ${metric.format(metric.a)} | ${metric.format(metric.b)}`), "", "Выводы:", ...conclusions.map((item) => `— ${item}`), small ? "\nВыборка меньше 5 публикаций у одного из аккаунтов — выводы предварительные." : ""];
    downloadText(`pleep-peep-compare-${a.handle}-${b.handle}.txt`, lines.join("\n"));
    toast("Сравнение скачано");
  }

  const picker = (value: string, onChange: (id: string) => void, exclude: string, label: string) => <label className="block"><span className="field-label">{label}</span><select className="input" value={value} onChange={(event) => onChange(event.target.value)}>{accounts.filter((item) => item.id !== exclude).map((item) => <option key={item.id} value={item.id}>{item.name} · @{item.handle} · {item.platform}{item.own ? " (мой)" : ""}</option>)}</select></label>;
  const side = (account: Account, list: typeof postsA) => <Panel className="p-6"><div className="flex items-center gap-2"><PlatformBadge platform={account.platform}/><span className="text-xs text-muted">@{account.handle}</span></div><h2 className="mt-3 text-lg font-semibold">{account.name}{account.own && <span className="ml-2 text-xs text-accent">мой</span>}</h2>
    <p className="mt-4 text-xs text-muted">Форматы по длительности</p><ul className="mt-2 space-y-1.5 text-xs">{durationBuckets(list).filter((item) => item.posts).map((item) => <li key={item.label} className="flex justify-between"><span>{item.label} · {item.posts}</span><b>{percent(item.er)}</b></li>)}{!list.some((post) => post.duration !== null) && <li className="text-muted">Длительность не указана</li>}</ul>
    <p className="mt-4 text-xs text-muted">Частые хештеги</p><p className="mt-1.5 text-xs">{tagStats(list).slice(0, 5).map((item) => item.tag).join(" ") || "—"}</p>
    <p className="mt-4 text-xs text-muted">Лучшая публикация</p><p className="mt-1.5 text-xs font-medium">{[...list].sort((x, y) => (y.views ?? -1) - (x.views ?? -1))[0]?.title ?? "—"}</p></Panel>;

  return <>
    <PageHeading eyebrow="ЛИЦОМ К ЛИЦУ" title="Сравнение аккаунтов" description={`Публикации за ${formatDateRange(dateRange)}.`}>
      <button onClick={exportTxt} className="btn btn-secondary text-xs" disabled={!access.can("exportReports")} title={deniedReason(access.role, "exportReports")}><Icon name="download" size={15}/>Скачать</button>
    </PageHeading>
    <div className="mb-5 grid gap-4 sm:grid-cols-2">{picker(a.id, setIdA, b.id, "Первый аккаунт")}{picker(b.id, setIdB, a.id, "Второй аккаунт")}</div>
    {small && <p role="note" className="mb-5 rounded-xl bg-warning-soft px-4 py-3 text-xs text-warning">У одного из аккаунтов меньше 5 публикаций за период — выводы предварительные.</p>}
    <Panel className="overflow-hidden"><div className="relative overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead className="bg-canvas/60 text-muted"><tr><th scope="col" className="px-5 py-3.5 font-medium">Показатель</th><th scope="col" className="px-5 py-3.5 font-medium">{a.name}</th><th scope="col" className="px-5 py-3.5 font-medium">{b.name}</th></tr></thead>
      <tbody>{metrics.map((metric) => { const win = leader(metric); return <tr key={metric.label} className="border-t border-border/80"><th scope="row" className="px-5 py-3.5 font-normal">{metric.label}</th><td className={`px-5 tabular-nums ${win === "a" ? "font-semibold text-positive" : ""}`}>{metric.format(metric.a)}</td><td className={`px-5 tabular-nums ${win === "b" ? "font-semibold text-positive" : ""}`}>{metric.format(metric.b)}</td></tr>; })}</tbody></table></div></Panel>
    <div className="mt-5 grid gap-5 lg:grid-cols-3">{side(a, postsA)}{side(b, postsB)}
      <section className="rounded-[22px] bg-[#fae6d9] p-6"><p className="section-kicker !text-[#a46644]">Выводы</p><ul className="mt-3 space-y-3 text-xs leading-6 text-[#7d5a40]">{conclusions.map((item) => <li key={item}>{item}</li>)}</ul></section>
    </div>
  </>;
}

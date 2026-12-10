"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useUserState } from "@/components/auth-context";
import { usePosts } from "@/components/competitor-context";
import { useWorkspaceAccess, useWorkspaceState } from "@/components/workspace-context";
import { EmptyState, Icon, PageHeading, Panel } from "@/components/ui";
import { compactNumber, normalizeTags, percent } from "@/lib/data";
import { formatDateRange, inRange, summarize, tagStats, type TagStat } from "@/lib/analytics";
import { deniedReason } from "@/lib/permissions";

type SortKey = "posts" | "avgViews" | "er";
const sortLabels: Record<SortKey, string> = { posts: "Публикации", avgViews: "Средние просмотры", er: "ER" };
type TagSet = { name: string; tags: string[] };
const EMPTY_SETS: TagSet[] = [];

export default function HashtagsPage() {
  const { toast, dateRange } = useWorkspace();
  const access = useWorkspaceAccess();
  const [posts] = usePosts();
  const [sort, setSort] = useState<SortKey>("posts");
  const [picked, setPicked] = useUserState<string[]>("hashtags-picked", []);
  const [sets, setSets] = useWorkspaceState<TagSet[]>("hashtags-sets", EMPTY_SETS);
  const [setName, setSetName] = useState("");
  const [lookup, setLookup] = useState("");
  const [checked, setChecked] = useState<{ tag: string; stat: TagStat | null } | null>(null);
  const periodPosts = useMemo(() => inRange(posts, dateRange), [posts, dateRange]);
  const stats = useMemo(() => tagStats(periodPosts), [periodPosts]);
  const overall = summarize(periodPosts).er;
  const rows = [...stats].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
  const toggle = (tag: string) => setPicked((previous) => previous.includes(tag) ? previous.filter((item) => item !== tag) : [...previous, tag]);
  const canSave = access.can("analyzeHashtags");

  async function copy(name: string, tags: string[]) {
    try { await navigator.clipboard.writeText(tags.join(" ")); toast(`«${name}» скопирован`); }
    catch { toast("Копирование недоступно в этом браузере"); }
  }

  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [tag] = normalizeTags(lookup);
    if (!tag) { setChecked(null); return; }
    setChecked({ tag, stat: stats.find((item) => item.tag === tag) ?? null });
  }

  function saveSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) { toast(deniedReason(access.role, "analyzeHashtags")); return; }
    if (!picked.length) { toast("Отметьте хотя бы один хештег"); return; }
    const name = setName.trim() || `Набор ${sets.length + 1}`;
    setSets((previous) => [{ name: name.slice(0, 60), tags: picked }, ...previous.filter((item) => item.name !== name)].slice(0, 30));
    toast(`Набор «${name}» сохранён для команды`);
    setSetName(""); setPicked([]);
  }

  return <>
    <PageHeading eyebrow="МЕТКИ И ТЕМЫ" title="Анализ хештегов" description="Какие хештеги встречаются у публикаций за период и как эти публикации вовлекают."/>
    {!stats.length ? <Panel><EmptyState title={posts.length ? "У публикаций периода нет хештегов" : "Публикаций пока нет"} description={posts.length ? "Укажите хештеги у публикаций (или загрузите их в колонке hashtags CSV-файла) либо выберите другой период." : "Добавьте публикации с хештегами — здесь появится их сравнение."}><Link href="/posts/" className="btn btn-primary">К публикациям<Icon name="arrow-right" size={16}/></Link></EmptyState></Panel> : <>
      <p className="mb-4 text-xs text-muted">{formatDateRange(dateRange)} · публикаций: {periodPosts.length} · средний ER по просмотрам: {percent(overall)}</p>
      <form onSubmit={check} className="mb-5 flex max-w-xl gap-2"><label className="relative flex-1"><span className="sr-only">Хештег для проверки</span><Icon name="hash" size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"/><input className="input !pl-9" placeholder="Проверить хештег, например кофе" value={lookup} onChange={(event) => setLookup(event.target.value)}/></label><button className="btn btn-secondary">Проверить</button></form>
      {checked && <p role="status" className="mb-5 rounded-xl bg-canvas px-4 py-3 text-xs leading-6">{checked.stat ? <>Хештег <b>{checked.tag}</b> — у {checked.stat.posts} публикаций периода, ER {percent(checked.stat.er)} ({checked.stat.er !== null && overall !== null ? (checked.stat.er >= overall ? "выше" : "ниже") + " среднего" : "сравнение недоступно"}). Часто вместе с: {checked.stat.related.join(" ") || "—"}.</> : <>Хештег <b>{checked.tag}</b> не встречается у публикаций за период. Это не значит, что он плох, — просто в ваших данных его нет.</>}</p>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,1fr)]">
        <Panel className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4"><h2 className="text-base font-semibold tracking-tight">Хештеги периода</h2><label className="flex items-center gap-2 text-xs"><span className="text-muted">Сортировка</span><select className="input !w-auto !py-2 !text-xs" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>{(Object.keys(sortLabels) as SortKey[]).map((key) => <option key={key} value={key}>{sortLabels[key]}</option>)}</select></label></div>
          <div className="relative overflow-x-auto"><table className="w-full min-w-[620px] text-left text-xs"><thead className="bg-canvas/60 text-muted"><tr>{["", "Хештег", "Публикаций", "Средние просмотры", "ER", "Часто вместе с"].map((heading, index) => <th key={index} scope="col" className="px-4 py-3 font-medium">{heading || <span className="sr-only">Выбрать</span>}</th>)}</tr></thead>
            <tbody>{rows.map((row) => <tr key={row.tag} className="border-t border-border/80"><td className="px-4"><input type="checkbox" aria-label={`Выбрать ${row.tag}`} checked={picked.includes(row.tag)} onChange={() => toggle(row.tag)}/></td><th scope="row" className="px-4 py-3.5 font-semibold">{row.tag}</th><td className="px-4">{row.posts}</td><td className="px-4">{compactNumber(row.avgViews)}</td><td className={`px-4 font-semibold ${row.er !== null && overall !== null && row.er > overall ? "text-positive" : ""}`}>{percent(row.er)}</td><td className="px-4 text-muted">{row.related.join(" ") || "—"}</td></tr>)}</tbody></table></div>
        </Panel>
        <div className="space-y-5 self-start">
          <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Новый набор</h2><p className="mt-1 text-xs text-muted">Отметьте хештеги в таблице: {picked.length ? picked.join(" ") : "пока ничего не выбрано"}</p>
            <form onSubmit={saveSet} className="mt-4 space-y-3"><label className="sr-only" htmlFor="set-name">Название набора</label><input id="set-name" className="input" maxLength={60} placeholder="Название набора" value={setName} onChange={(event) => setSetName(event.target.value)}/><button className="btn btn-primary w-full" disabled={!picked.length || !canSave} title={deniedReason(access.role, "analyzeHashtags")}>Сохранить для команды</button></form>
          </Panel>
          <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Наборы команды</h2>
            {sets.length ? <ul className="mt-4 space-y-3">{sets.map((set, index) => <li key={set.name} className="rounded-xl border border-border bg-canvas p-3.5 text-xs"><div className="flex items-center justify-between gap-2"><b>{set.name}</b><span className="flex gap-1"><button type="button" aria-label={`Копировать ${set.name}`} className="rounded p-1 text-muted hover:text-ink" onClick={() => void copy(set.name, set.tags)}><Icon name="copy" size={14}/></button>{canSave && <button type="button" aria-label={`Удалить ${set.name}`} className="rounded p-1 text-muted hover:text-ink" onClick={() => setSets((previous) => previous.filter((_, i) => i !== index))}><Icon name="trash" size={14}/></button>}</span></div><p className="mt-1.5 text-muted">{set.tags.join(" ")}</p></li>)}</ul> : <p className="mt-3 text-xs text-muted">Сохранённых наборов пока нет.</p>}
          </Panel>
        </div>
      </div>
      <p className="mt-5 text-xs leading-5 text-muted">Рекомендации опираются только на ваши публикации, а не на знание внутренних механизмов продвижения платформ.</p>
    </>}
  </>;
}

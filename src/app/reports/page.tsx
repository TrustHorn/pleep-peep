"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useComments, useCompetitorAccounts, usePosts } from "@/components/competitor-context";
import { useProjects } from "@/components/project-context";
import { useActivityLog, useWorkspaceAccess, useWorkspaceState } from "@/components/workspace-context";
import { EmptyState, Icon, PageHeading, Panel } from "@/components/ui";
import { compactNumber, downloadText, nowIso, percent } from "@/lib/data";
import { accountStats, commentSummary, durationBuckets, formatDateRange, inRange, MIN_RELIABLE_COMMENTS, summarize, tagStats, topicStats, type DateRange } from "@/lib/analytics";
import { summarizeResearch } from "@/lib/ai";
import { addProjectHistory } from "@/lib/projects";
import { deniedReason } from "@/lib/permissions";

type Insights = { highlights: string[]; recommendations: string[]; ideas: string[]; limitations: string[]; at: string; range: DateRange; posts: number; model: string };

export default function ReportsPage() {
  const { toast, dateRange } = useWorkspace();
  const access = useWorkspaceAccess();
  const { log } = useActivityLog(false);
  const [accounts] = useCompetitorAccounts();
  const [posts] = usePosts();
  const [allComments] = useComments();
  const [projects, setProjects] = useProjects();
  const [insights, setInsights] = useWorkspaceState<Insights | null>("report-insights", null);
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const videos = useMemo(() => inRange(posts, dateRange), [posts, dateRange]);
  const comments = allComments.filter((comment) => videos.some((post) => post.id === comment.postId));
  const totals = summarize(videos);
  const audience = commentSummary(comments);
  const accountRows = accounts.map((account) => ({ account, stats: accountStats(account, posts, dateRange) })).filter((row) => row.stats.posts);
  const platformsUsed = [...new Set(accountRows.map((row) => row.account.platform))];
  const best = [...videos].filter((post) => post.views !== null).sort((x, y) => (y.views ?? 0) - (x.views ?? 0)).slice(0, 3);
  const topics = topicStats(videos);
  const tags = tagStats(videos).slice(0, 5);
  const durations = durationBuckets(videos).filter((item) => item.posts);
  const accountOf = (id: string) => accounts.find((account) => account.id === id);
  const fresh = insights && insights.range.from === dateRange.from && insights.range.to === dateRange.to && insights.posts === videos.length;
  const noData = "Нет публикаций за выбранный период.";
  const missing = [videos.some((post) => post.views === null) && "у части публикаций нет просмотров", videos.some((post) => post.saves === null) && "сохранения доступны не везде", videos.some((post) => post.duration === null) && "длительность указана не у всех", !audience.reliable && `разобрано комментариев меньше ${MIN_RELIABLE_COMMENTS}`].filter(Boolean);

  const sections: { title: string; body: string; source?: string; ai?: boolean }[] = [
    { title: "1. Цель и параметры исследования", body: projects.length ? projects.filter((project) => project.status === "Активный").map((project) => `«${project.name}»: ${project.goal}`).join(" ") || projects[0].goal : "Цель не задана — создайте проект и опишите, что хотите понять.", source: "Проекты" },
    { title: "2. Платформы и период", body: `${platformsUsed.join(", ") || "—"} · ${formatDateRange(dateRange)}. Данные внесены командой вручную и из CSV-выгрузок.` },
    { title: "3. Объём данных", body: `Аккаунтов с публикациями: ${accountRows.length} из ${accounts.length}. Публикаций: ${videos.length} (с просмотрами — ${totals.postsWithViews}). Комментариев: ${comments.length}, разобрано AI — ${audience.analyzed}.`, source: "Публикации, Комментарии" },
    { title: "4. Характеристики успешных роликов", body: best.length ? `Лидеры по просмотрам: ${best.map((post) => `«${post.title}» (@${accountOf(post.accountId)?.handle}, ${compactNumber(post.views)}, ER ${percent(summarize([post]).er)})`).join("; ")}.${durations.length ? ` По длительности: ${durations.map((item) => `${item.label} — ER ${percent(item.er)} (${item.posts})`).join(", ")}.` : ""}` : noData, source: "Аналитика" },
    { title: "5. Выявленные закономерности", body: topics.length ? `Темы по ER: ${topics.slice(0, 4).map((item) => `«${item.topic}» ${percent(item.er)} (${item.posts})`).join(", ")}. Средний ER периода — ${percent(totals.er)}.` : videos.length ? "Темы у публикаций не указаны — сравнить их нельзя." : noData, source: "Аналитика" },
    { title: "6. Темы обсуждений аудитории", body: audience.analyzed ? `${audience.categories.map(([name, count]) => `${name.toLowerCase()} — ${count}`).join(", ")}. Положительных ${audience.positive}, отрицательных ${audience.negative}, вопросов ${audience.questions}. Мнение аудитории не является проверенным фактом.` : "Комментарии ещё не разобраны.", source: "Комментарии" },
    { title: "7. Анализ хештегов", body: tags.length ? `Частые: ${tags.map((item) => `${item.tag} (${item.posts}, ER ${percent(item.er)})`).join(", ")}.` : "Хештеги у публикаций периода не указаны.", source: "Хештеги" },
    { title: "8. Сравнение конкурентов", body: accountRows.length ? accountRows.map(({ account, stats }) => `${account.name}${account.own ? " (мы)" : ""}: ${stats.posts} публ., ER ${percent(stats.er)}, просмотры ${stats.postsWithViews ? compactNumber(stats.views) : "—"}`).join("; ") + "." : noData, source: "Аккаунты" },
    { title: "9. Рекомендации по новым роликам", body: fresh && insights.recommendations.length ? insights.recommendations.join(" ") : "Нажмите «Сформировать выводы AI» — рекомендации появятся здесь.", ai: true },
    { title: "10. Предлагаемые темы и сценарии", body: fresh && insights.ideas.length ? insights.ideas.join("; ") + ". Сценарии можно собрать в AI-студии." : "Появятся после формирования выводов AI.", ai: true },
    { title: "11. Выводы и дальнейшие действия", body: fresh && insights.highlights.length ? insights.highlights.join(" ") : "Появятся после формирования выводов AI.", ai: true },
    { title: "12. Ограничения данных", body: `Алгоритмы TikTok и Instagram закрыты, выводы — гипотезы по наблюдаемым метрикам. ${missing.length ? `В этой выборке: ${missing.join("; ")}. ` : ""}${fresh && insights.limitations.length ? insights.limitations.join(" ") : ""}`.trim() },
  ];

  async function generate() {
    setBusy(true); setAiError("");
    try {
      const input = {
        period: formatDateRange(dateRange),
        goals: projects.map((project) => ({ name: project.name, goal: project.goal })),
        totals: { posts: totals.posts, postsWithViews: totals.postsWithViews, views: totals.views, er: totals.er },
        accounts: accountRows.map(({ account, stats }) => ({ name: account.name, own: account.own, platform: account.platform, posts: stats.posts, er: stats.er, views: stats.views, growth: stats.growth })),
        topPosts: best.map((post) => ({ title: post.title, views: post.views, er: summarize([post]).er, topic: post.topic, duration: post.duration, tags: post.tags })),
        topics: topics.slice(0, 8), durations, tags,
        audience: { analyzed: audience.analyzed, positive: audience.positive, negative: audience.negative, questions: audience.questions, categories: audience.categories },
        missingData: missing,
      };
      const result = await summarizeResearch(access.current.id, input);
      setInsights({ ...result, at: nowIso(), range: dateRange, posts: videos.length });
      void log({ action: "ai_generated", title: "AI сформировал выводы для AI Summary", details: formatDateRange(dateRange), targetLink: "/reports/" });
      toast("Выводы AI готовы");
    } catch (cause) { setAiError(cause instanceof Error ? cause.message : "Не удалось сформировать выводы."); }
    finally { setBusy(false); }
  }

  function exportReport() {
    const text = `PLEEP·PEEP / AI SUMMARY\nПериод: ${formatDateRange(dateRange)}\nСформирован: ${new Date().toLocaleString("ru-RU")}\n\n${sections.map((section) => `${section.title}${section.ai && fresh ? " [вывод AI]" : ""}\n${section.body}${section.source ? `\nИсточник: раздел «${section.source}»` : ""}`).join("\n\n")}`;
    downloadText("pleep-peep-ai-summary.txt", text);
    toast("Отчёт скачан");
  }

  function saveToProject() {
    const project = projects.find((item) => item.id === projectId);
    if (!project) { toast("Выберите проект"); return; }
    const summaryText = `AI Summary за ${formatDateRange(dateRange)}: публикаций ${videos.length}, ER ${percent(totals.er)}, комментариев ${comments.length}.${best[0] ? ` Лидер — «${best[0].title}».` : ""}${fresh && insights.recommendations[0] ? ` Главная рекомендация: ${insights.recommendations[0]}` : ""}`;
    setProjects((previous) => addProjectHistory(previous, project.id, summaryText));
    void log({ action: "report_saved", title: `AI Summary сохранён в проект «${project.name}»`, details: summaryText.slice(0, 300), targetLink: "/reports/" });
    toast(`Сохранено в историю проекта «${project.name}»`);
  }

  if (!posts.length) return <>
    <PageHeading eyebrow="ИТОГ ИССЛЕДОВАНИЯ" title="AI Summary" description="Итоговый отчёт по данным пространства."/>
    <Panel><EmptyState title="Отчёт строится по публикациям" description="Добавьте аккаунты и публикации — здесь появится отчёт из 12 разделов по ТЗ."><Link href="/posts/" className="btn btn-primary">К публикациям<Icon name="arrow-right" size={16}/></Link></EmptyState></Panel>
  </>;

  return <>
    <PageHeading eyebrow="ИТОГ ИССЛЕДОВАНИЯ" title="AI Summary" description="Цифры считаются по вашим данным, рекомендации формирует AI и помечает их.">
      <button className="btn btn-secondary" onClick={generate} disabled={busy || !videos.length || !access.can("runAnalysis")} title={deniedReason(access.role, "runAnalysis")}><Icon name="sparkles" size={16}/>{busy ? "AI думает…" : fresh ? "Обновить выводы AI" : "Сформировать выводы AI"}</button>
      <button className="btn btn-primary" onClick={exportReport} disabled={!access.can("exportReports")} title={deniedReason(access.role, "exportReports")}><Icon name="download" size={16}/>Экспорт</button>
    </PageHeading>
    {aiError && <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-xs text-danger">{aiError}</p>}
    {insights && !fresh && <p role="note" className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-xs text-warning">Выводы AI построены для другого периода или до добавления новых публикаций — обновите их.</p>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
      <div className="space-y-4">{sections.map((section) => <Panel key={section.title} className="p-6"><h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">{section.title}{section.ai && fresh && <span className="badge !py-0 text-accent">AI</span>}</h2><p className="mt-2.5 text-[13px] leading-7 text-muted">{section.body}</p>{section.source && <p className="mt-3 text-xs text-muted">Источник: раздел «{section.source}»</p>}</Panel>)}</div>
      <div className="space-y-5 self-start">
        <section className="rounded-[22px] bg-[#fae6d9] p-6"><p className="section-kicker !text-[#a46644]">Главное</p><p className="mt-3 text-lg leading-snug font-semibold tracking-tight">{fresh && insights.highlights[0] ? insights.highlights[0] : best[0] ? `Лидер периода: «${best[0].title}» — ${compactNumber(best[0].views)} просмотров.` : "В выбранном периоде нет публикаций."}</p>{fresh && <p className="mt-3 text-[11px] text-[#a88a70]">Вывод AI ({insights.model}) · {new Date(insights.at).toLocaleString("ru-RU")}</p>}<Link href="/ai-studio/" className="mt-5 flex items-center justify-between border-t border-[#ebcbb5] pt-4 text-xs font-semibold text-[#8b5033]">В AI-студию<Icon name="arrow-up-right" size={16}/></Link></section>
        <Panel className="p-6"><h2 className="text-sm font-semibold">Сохранить в историю проекта</h2><p className="mt-1 text-xs leading-5 text-muted">Краткая сводка с периодом и объёмом выборки появится в истории проекта.</p>
          {projects.length ? <><label htmlFor="report-project" className="sr-only">Проект</label><select id="report-project" className="input mt-3 !text-xs" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Выберите проект…</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            <button className="btn btn-secondary mt-3 w-full" disabled={!projectId || !access.canWrite("projects")} title={access.canWrite("projects") ? "" : "Сохранять в проект могут владелец и SMM-специалист"} onClick={saveToProject}><Icon name="bookmark" size={15}/>Сохранить</button></>
            : <Link href="/projects/" className="btn btn-secondary mt-3 w-full">Создать проект</Link>}
        </Panel>
        <Panel className="p-6 text-xs leading-6 text-muted"><h2 className="mb-2 text-sm font-semibold text-ink">Как читать отчёт</h2>Разделы 1–8 и 12 посчитаны напрямую по данным — у каждого указан источник. Разделы 9–11 формирует AI по агрегированным цифрам; они помечены значком AI и являются гипотезами для проверки.</Panel>
      </div>
    </div>
  </>;
}

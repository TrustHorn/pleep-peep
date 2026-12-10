"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useComments, useCompetitorAccounts, usePosts } from "@/components/competitor-context";
import { useActivityLog, useWorkspaceAccess, useWorkspaceState } from "@/components/workspace-context";
import { EmptyState, Icon, PageHeading, Panel } from "@/components/ui";
import { commentActions, commentCategories, downloadText, nowIso, type CommentCategory, type Sentiment } from "@/lib/data";
import { commentSummary, formatDateRange, inRange, MIN_RELIABLE_COMMENTS } from "@/lib/analytics";
import { analyzeComments, COMMENT_BATCH } from "@/lib/ai";
import { deniedReason } from "@/lib/permissions";

const sentimentLabel: Record<Sentiment, string> = { positive: "Положительный", neutral: "Нейтральный", negative: "Отрицательный" };
const sentimentStyle: Record<Sentiment, string> = { positive: "bg-success-soft text-positive", neutral: "bg-soft text-muted", negative: "bg-danger-soft text-danger" };
type Digest = { summary: string; questions: string[]; at: string; count: number };

export default function CommentsPage() {
  const { toast, dateRange } = useWorkspace();
  const access = useWorkspaceAccess();
  const { log } = useActivityLog(false);
  const [accounts] = useCompetitorAccounts();
  const [posts] = usePosts();
  const [allComments, setComments] = useComments();
  const [digest, setDigest] = useWorkspaceState<Digest | null>("comments-digest", null);
  const [sentiment, setSentiment] = useState<Sentiment | "all" | "pending">("all");
  const [category, setCategory] = useState<CommentCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [aiError, setAiError] = useState("");
  const periodPosts = useMemo(() => inRange(posts, dateRange), [posts, dateRange]);
  const comments = useMemo(() => allComments.filter((comment) => periodPosts.some((post) => post.id === comment.postId)), [allComments, periodPosts]);
  const summary = commentSummary(comments);
  const pending = comments.filter((comment) => !comment.analysis);
  const postOf = (id: string) => posts.find((post) => post.id === id);
  const accountOf = (postId: string) => accounts.find((account) => account.id === postOf(postId)?.accountId);
  const canAnalyze = access.can("analyzeComments");
  const visible = comments.filter((item) =>
    (sentiment === "all" || (sentiment === "pending" ? !item.analysis : item.analysis?.sentiment === sentiment))
    && (category === "all" || item.analysis?.category === category)
    && `${item.text} ${item.author}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function runAnalysis() {
    if (!pending.length) return;
    setAiError("");
    const batches: (typeof pending)[] = [];
    for (let index = 0; index < pending.length; index += COMMENT_BATCH) batches.push(pending.slice(index, index + COMMENT_BATCH));
    setBusy({ done: 0, total: pending.length });
    let analyzed = 0;
    let lastDigest: Digest | null = null;
    try {
      for (const batch of batches) {
        const result = await analyzeComments(access.current.id, batch.map((item) => ({ id: item.id, text: item.text.slice(0, 1000) })));
        const verdicts = new Map(result.items.map((item) => [item.id, item]));
        const at = nowIso();
        setComments((previous) => previous.map((comment) => {
          const verdict = verdicts.get(comment.id);
          return verdict ? { ...comment, analysis: { sentiment: verdict.sentiment, category: verdict.category, isQuestion: verdict.isQuestion, lang: verdict.lang, analyzedAt: at } } : comment;
        }));
        analyzed += verdicts.size;
        lastDigest = { summary: result.summary, questions: result.questions, at, count: analyzed };
        setBusy({ done: Math.min(pending.length, analyzed), total: pending.length });
      }
      if (lastDigest) setDigest(lastDigest);
      void log({ action: "comments_analyzed", title: `AI разобрал комментарии: ${analyzed}`, targetLink: "/comments/" });
      toast(`Разобрано комментариев: ${analyzed}`);
    } catch (cause) {
      setAiError(cause instanceof Error ? cause.message : "Не удалось разобрать комментарии.");
    } finally { setBusy(null); }
  }

  function exportSummary() {
    const lines = [`PLEEP·PEEP — комментарии аудитории`, `Публикации за ${formatDateRange(dateRange)}`, `Комментариев: ${summary.total}, разобрано AI: ${summary.analyzed}`, `Тональность: положительных ${summary.positive}, нейтральных ${summary.neutral}, отрицательных ${summary.negative}`, "", "Категории:", ...summary.categories.map(([name, count]) => `— ${name}: ${count}. Действие: ${commentActions[name as CommentCategory]}`), "", ...(digest ? ["Вывод AI:", digest.summary, "", "Повторяющиеся вопросы:", ...digest.questions.map((item) => `— ${item}`)] : []), "", summary.reliable ? "" : `Внимание: разобрано меньше ${MIN_RELIABLE_COMMENTS} комментариев — выводы предварительные.`, "Мнения аудитории — не проверенные факты."];
    downloadText("pleep-peep-comments.txt", lines.join("\n"));
    toast("Сводка скачана");
  }

  if (!allComments.length) return <>
    <PageHeading eyebrow="ГОЛОС АУДИТОРИИ" title="Анализ комментариев" description="Тональность, повторяющиеся вопросы и темы обсуждения."/>
    <Panel><EmptyState title="Комментариев пока нет" description="Откройте публикацию на странице «Публикации», нажмите «Комментарии» и вставьте комментарии из приложения — по одному на строку. Потом их разберёт AI."><Link href="/posts/" className="btn btn-primary">К публикациям<Icon name="arrow-right" size={16}/></Link></EmptyState></Panel>
  </>;

  return <>
    <PageHeading eyebrow="ГОЛОС АУДИТОРИИ" title="Анализ комментариев" description="Тональность, вопросы и темы. Мнение аудитории — не проверенный факт.">
      <button className="btn btn-secondary" onClick={exportSummary} disabled={!access.can("exportReports")} title={deniedReason(access.role, "exportReports")}><Icon name="download" size={16}/>Скачать сводку</button>
      <button className="btn btn-primary" onClick={runAnalysis} disabled={!pending.length || !canAnalyze || busy !== null} title={canAnalyze ? "" : deniedReason(access.role, "analyzeComments")}><Icon name="sparkles" size={16}/>{busy ? `Разбираем ${busy.done}/${busy.total}…` : pending.length ? `Разобрать с AI (${pending.length})` : "Всё разобрано"}</button>
    </PageHeading>
    <p className="mb-4 text-xs text-muted">Комментарии к публикациям за {formatDateRange(dateRange)} · всего {summary.total}, разобрано {summary.analyzed}</p>
    {aiError && <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-xs text-danger">{aiError}</p>}
    {summary.analyzed > 0 && !summary.reliable && <div role="note" className="mb-5 flex items-start gap-3 rounded-2xl border border-note/25 bg-note-soft p-4 text-xs leading-6 text-note"><Icon name="info" size={17} className="mt-1 shrink-0"/><span>Разобрано {summary.analyzed} комментариев — меньше {MIN_RELIABLE_COMMENTS}. Выводы предварительные: добавьте больше комментариев, чтобы картина стала надёжнее.</span></div>}
    <div className="mb-5 grid gap-4 sm:grid-cols-3">{(["positive", "neutral", "negative"] as const).map((key) => <Panel key={key} className="p-5"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${sentimentStyle[key]}`}>{sentimentLabel[key]}</span><p className="mt-4 text-3xl font-semibold tracking-tight">{summary[key]}</p><p className="mt-1 text-xs text-muted">{summary.analyzed ? `${Math.round(summary[key] / summary.analyzed * 100)}% разобранных` : "ещё не разобраны"}</p></Panel>)}</div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
      <Panel className="min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
          <label className="relative min-w-40 flex-1"><span className="sr-only">Поиск по комментариям</span><Icon name="search" size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"/><input className="input !py-2.5 !pl-9 !text-xs" placeholder="Текст или автор" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
          <select aria-label="Тональность" className="input !w-auto !py-2.5 !text-xs" value={sentiment} onChange={(event) => setSentiment(event.target.value as typeof sentiment)}><option value="all">Любая тональность</option><option value="pending">Не разобраны</option>{(["positive", "neutral", "negative"] as const).map((key) => <option key={key} value={key}>{sentimentLabel[key]}</option>)}</select>
          <select aria-label="Категория" className="input !w-auto !py-2.5 !text-xs" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}><option value="all">Все категории</option>{commentCategories.map((item) => <option key={item}>{item}</option>)}</select>
        </div>
        {visible.length ? <ul className="max-h-[640px] divide-y divide-border overflow-y-auto">{visible.map((item) => <li key={item.id} className="px-5 py-4"><div className="flex flex-wrap items-center gap-2 text-xs text-muted">{item.author && <b className="text-ink">@{item.author}</b>}<span>к «{postOf(item.postId)?.title ?? "?"}»</span><span>· @{accountOf(item.postId)?.handle ?? "?"}</span>{item.analysis ? <><span className={`rounded-full px-2 py-0.5 font-semibold ${sentimentStyle[item.analysis.sentiment]}`}>{sentimentLabel[item.analysis.sentiment]}</span><span className="badge !py-0">{item.analysis.category}</span>{item.analysis.isQuestion && <span className="badge !py-0">вопрос</span>}</> : <span className="badge !py-0">не разобран</span>}</div><p className="mt-2 text-[13px] leading-6">{item.text}</p></li>)}</ul> : <EmptyState title="Ничего не найдено" description="Измените фильтры. Комментарии показываются для публикаций выбранного периода."/>}
      </Panel>
      <div className="space-y-5 self-start">
        {digest && <section className="rounded-[22px] bg-[#fae6d9] p-6"><p className="section-kicker !text-[#a46644]">Вывод AI</p><p className="mt-3 text-[13px] leading-6 text-[#7d5a40]">{digest.summary}</p>{digest.questions.length > 0 && <><p className="mt-4 text-xs font-semibold text-[#8b5033]">Повторяющиеся вопросы</p><ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-[#7d5a40]">{digest.questions.map((question) => <li key={question}>{question}</li>)}</ul></>}<p className="mt-4 text-[11px] text-[#a88a70]">По {digest.count} комментариям · {new Date(digest.at).toLocaleString("ru-RU")}</p><Link href={`/ai-studio/?topic=${encodeURIComponent(digest.questions[0] ?? "")}`} className="mt-4 flex items-center justify-between border-t border-[#ebcbb5] pt-3 text-xs font-semibold text-[#8b5033]">Ответить роликом<Icon name="arrow-up-right" size={16}/></Link></section>}
        <Panel className="p-6"><h2 className="text-base font-semibold tracking-tight">Что делать с темами</h2><p className="mt-1 mb-5 text-xs text-muted">Группы комментариев и следующий шаг</p>
          {summary.categories.length ? <ul className="space-y-3">{summary.categories.map(([name, total]) => <li key={name}><button onClick={() => setCategory(category === name ? "all" : name as CommentCategory)} className={`w-full rounded-xl border p-4 text-left text-xs ${category === name ? "border-accent bg-canvas" : "border-border hover:bg-canvas"}`}><span className="flex justify-between font-semibold"><span>{name}</span><span>{total}</span></span><span className="mt-1 block text-muted">{commentActions[name as CommentCategory]}</span></button></li>)}</ul> : <p className="text-xs leading-6 text-muted">Категории появятся после разбора с AI.</p>}
        </Panel>
      </div>
    </div>
    <p className="mt-5 text-xs leading-5 text-muted">Разбор выполняет Gemini по тексту комментариев; имена авторов в AI не отправляются. Результат можно проверить и отфильтровать вручную.</p>
  </>;
}

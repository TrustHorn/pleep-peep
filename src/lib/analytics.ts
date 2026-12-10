// Расчёты по данным пространства. Недоступные показатели (null) не подменяются нулём.

import type { Account, Comment, Post } from "./data";

export type DateRange = { from: string; to: string };
export type ErBase = "views" | "followers";
const DAY = 86_400_000;

export const todayIso = (date = new Date()) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().split("T")[0];
}

/** Последние N дней, включая сегодня. */
export function presetDateRange(days: number, today = todayIso()): DateRange {
  return { from: shiftDate(today, 1 - days), to: today };
}

export const defaultDateRange = () => presetDateRange(30);

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isValidDateRange(range: unknown): range is DateRange {
  if (!range || typeof range !== "object" || !("from" in range) || !("to" in range)) return false;
  return isDate(range.from) && isDate(range.to) && range.from <= range.to;
}

export function dateRangeDays(range: DateRange) {
  return Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / DAY) + 1;
}

export function previousDateRange(range: DateRange): DateRange {
  return { from: shiftDate(range.from, -dateRangeDays(range)), to: shiftDate(range.from, -1) };
}

export function formatDate(date: string, short = false) {
  return new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: short ? "short" : "2-digit", ...(short ? {} : { year: "numeric" as const }), timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export const formatDateRange = (range: DateRange) => `${formatDate(range.from)} — ${formatDate(range.to)}`;
export const inRange = (posts: Post[], range: DateRange) => posts.filter((post) => post.date >= range.from && post.date <= range.to);

/** Взаимодействия: лайки + комментарии + репосты + сохранения (если доступны). */
export const interactions = (post: Pick<Post, "likes" | "comments" | "shares" | "saves">) => post.likes + post.comments + post.shares + (post.saves ?? 0);

/**
 * Engagement Rate (ТЗ, п. 4.2) = взаимодействия / база × 100%.
 * База — просмотры публикации или подписчики аккаунта. Если базы нет — ER не считается (null).
 */
export function engagementRate(post: Pick<Post, "likes" | "comments" | "shares" | "saves" | "views">, base: ErBase, followers: number | null = null): number | null {
  const denominator = base === "views" ? post.views : followers;
  return denominator && denominator > 0 ? interactions(post) / denominator * 100 : null;
}

export type Summary = { posts: number; views: number; postsWithViews: number; likes: number; comments: number; shares: number; interactions: number; er: number | null };

/** Сводка по публикациям. ER считается только по публикациям с известными просмотрами. */
export function summarize(posts: Post[]): Summary {
  const withViews = posts.filter((post) => post.views !== null);
  const views = withViews.reduce((sum, post) => sum + (post.views ?? 0), 0);
  const viewInteractions = withViews.reduce((sum, post) => sum + interactions(post), 0);
  return {
    posts: posts.length,
    views,
    postsWithViews: withViews.length,
    likes: posts.reduce((sum, post) => sum + post.likes, 0),
    comments: posts.reduce((sum, post) => sum + post.comments, 0),
    shares: posts.reduce((sum, post) => sum + post.shares, 0),
    interactions: posts.reduce((sum, post) => sum + interactions(post), 0),
    er: views > 0 ? viewInteractions / views * 100 : null,
  };
}

/** Изменение к прошлому периоду в процентах; null, если сравнивать не с чем. */
export const growth = (current: number, previous: number) => previous > 0 ? (current - previous) / previous * 100 : null;

export function accountPosts(account: Pick<Account, "id">, posts: Post[]) {
  return posts.filter((post) => post.accountId === account.id);
}

export function accountStats(account: Account, posts: Post[], range: DateRange) {
  const own = accountPosts(account, posts);
  const current = summarize(inRange(own, range));
  const previous = summarize(inRange(own, previousDateRange(range)));
  return { ...current, growth: growth(current.views, previous.views), total: own.length, followers: account.followers };
}

export type TagStat = { tag: string; posts: number; avgViews: number | null; er: number | null; related: string[] };

export function tagStats(posts: Post[]): TagStat[] {
  const tags = [...new Set(posts.flatMap((post) => post.tags))];
  return tags.map((tag) => {
    const tagged = posts.filter((post) => post.tags.includes(tag));
    const summary = summarize(tagged);
    const coTags = tagged.flatMap((post) => post.tags.filter((item) => item !== tag));
    const counts = coTags.reduce<Record<string, number>>((result, item) => { result[item] = (result[item] ?? 0) + 1; return result; }, {});
    return {
      tag,
      posts: tagged.length,
      avgViews: summary.postsWithViews ? Math.round(summary.views / summary.postsWithViews) : null,
      er: summary.er,
      related: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([item]) => item),
    };
  }).sort((a, b) => b.posts - a.posts || (b.er ?? -1) - (a.er ?? -1));
}

export function topicStats(posts: Post[]) {
  const topics = [...new Set(posts.map((post) => post.topic.trim()).filter(Boolean))];
  return topics.map((topic) => {
    const summary = summarize(posts.filter((post) => post.topic.trim() === topic));
    return { topic, posts: summary.posts, er: summary.er, views: summary.views };
  }).sort((a, b) => (b.er ?? -1) - (a.er ?? -1));
}

/** Сравнение длительности: короткие (до 20 с), средние (21–45 с) и длинные (более 45 с) ролики. */
export function durationBuckets(posts: Post[]) {
  const buckets = [
    { label: "до 20 с", test: (value: number) => value <= 20 },
    { label: "21–45 с", test: (value: number) => value > 20 && value <= 45 },
    { label: "более 45 с", test: (value: number) => value > 45 },
  ];
  return buckets.map((bucket) => ({ label: bucket.label, ...summarize(posts.filter((post) => post.duration !== null && bucket.test(post.duration))) }));
}

export const MIN_RELIABLE_COMMENTS = 30;

export function commentSummary(comments: Comment[]) {
  const analyzed = comments.filter((comment) => comment.analysis);
  const count = (sentiment: string) => analyzed.filter((comment) => comment.analysis?.sentiment === sentiment).length;
  const categories = Object.entries(analyzed.reduce<Record<string, number>>((result, comment) => {
    const category = comment.analysis!.category;
    result[category] = (result[category] ?? 0) + 1;
    return result;
  }, {})).sort((a, b) => b[1] - a[1]);
  return {
    total: comments.length,
    analyzed: analyzed.length,
    positive: count("positive"),
    neutral: count("neutral"),
    negative: count("negative"),
    questions: analyzed.filter((comment) => comment.analysis?.isQuestion).length,
    categories,
    reliable: analyzed.length >= MIN_RELIABLE_COMMENTS,
  };
}

/** Корзины для графика: до 15 отрезков периода с суммой просмотров и ER. */
export function trendBuckets(posts: Post[], range: DateRange, offsetDays = 0) {
  const days = dateRangeDays(range);
  const count = Math.min(15, days);
  return Array.from({ length: count }, (_, index) => {
    const from = shiftDate(range.from, Math.floor(index * days / count) + offsetDays);
    const to = shiftDate(range.from, Math.floor((index + 1) * days / count) - 1 + offsetDays);
    const summary = summarize(inRange(posts, { from, to }));
    return { from, to, views: summary.views, er: summary.er ?? 0 };
  });
}

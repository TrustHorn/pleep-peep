// Модель данных рабочего пространства. Все данные вводит команда: вручную или загрузкой CSV.
// Официальные API TikTok и Instagram требуют одобрения приложения (ТЗ, п. 10), поэтому
// сервис не придумывает цифры: чего нет в исходных данных, того нет и в аналитике.

export type Platform = "TikTok" | "Instagram";
export const platforms: Platform[] = ["Instagram", "TikTok"];
export const isPlatform = (value: unknown): value is Platform => value === "TikTok" || value === "Instagram";

export type ProjectStatus = "Активный" | "На паузе" | "Завершён";
export type Project = {
  id: string;
  name: string;
  goal: string;
  platforms: Platform[];
  status: ProjectStatus;
  updated: string;
  createdAt: string;
  history: { date: string; text: string }[];
};

/** Исследуемый аккаунт: конкурент или собственный аккаунт команды. */
export type Account = {
  id: string;
  name: string;
  handle: string;
  platform: Platform;
  followers: number | null;
  category: string;
  projectId: string | null;
  own: boolean;
  addedAt: string;
};

/** Публикация с показателями. null — показатель недоступен, а не ноль. */
export type Post = {
  id: string;
  accountId: string;
  url: string;
  title: string;
  date: string;
  views: number | null;
  likes: number;
  comments: number;
  shares: number;
  saves: number | null;
  duration: number | null;
  tags: string[];
  topic: string;
  source: "manual" | "csv";
  addedAt: string;
};

export type Sentiment = "positive" | "neutral" | "negative";
export const commentCategories = ["Вопросы о товаре", "Вопросы о цене", "Положительные отзывы", "Критика", "Запросы на продолжение", "Другое"] as const;
export type CommentCategory = (typeof commentCategories)[number];
export const commentActions: Record<CommentCategory, string> = {
  "Вопросы о товаре": "Снять видео с ответами на вопросы",
  "Вопросы о цене": "Подготовить обзор цен",
  "Положительные отзывы": "Развить тему в следующих публикациях",
  "Критика": "Подготовить честное сравнение или разбор",
  "Запросы на продолжение": "Сделать продолжение ролика",
  "Другое": "Просмотреть вручную",
};

export type CommentAnalysis = { sentiment: Sentiment; category: CommentCategory; isQuestion: boolean; lang: string; analyzedAt: string };
/** Комментарий под публикацией. analysis появляется после разбора AI. */
export type Comment = { id: string; postId: string; author: string; text: string; addedAt: string; analysis: CommentAnalysis | null };

export type Role = "Владелец" | "SMM-специалист" | "Аналитик" | "Контент-креатор" | "Наблюдатель";

export const uid = (prefix: string) => `${prefix}-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
export const nowIso = () => new Date().toISOString();

export const compactNumber = (value: number | null) => value === null ? "—" : new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 1 }).format(value);
export const percent = (value: number | null) => value === null ? "—" : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`;

export function downloadText(filename: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob(["﻿", text], { type: `${type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Нормализует хештеги: «кофе, #Latte» → ["#кофе", "#latte"]. */
export function normalizeTags(value: string | string[]): string[] {
  const list = Array.isArray(value) ? value : value.split(/[\s,;]+/);
  return [...new Set(list.map((tag) => tag.trim().replace(/^#+/, "").toLowerCase()).filter(Boolean).map((tag) => `#${tag}`))].slice(0, 30);
}

export const normalizeHandle = (value: string) => value.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?(tiktok\.com\/@|instagram\.com\/)/i, "").replace(/[/?#].*$/, "").toLowerCase();

/** Определяет платформу по ссылке на публикацию. */
export function platformFromUrl(url: string): Platform | null {
  if (/tiktok\.com/i.test(url)) return "TikTok";
  if (/instagram\.com|instagr\.am/i.test(url)) return "Instagram";
  return null;
}

export function isSafeUrl(url: string) {
  if (!url) return true;
  try { const parsed = new URL(url); return parsed.protocol === "https:" || parsed.protocol === "http:"; } catch { return false; }
}

/* ---------- Проверка сохранённых данных: битые записи отбрасываются, а не ломают страницу ---------- */
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const str = (value: unknown, fallback = "") => typeof value === "string" ? value : fallback;
const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

export function cleanAccounts(value: unknown): Account[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).filter((item) => typeof item.id === "string" && typeof item.handle === "string" && isPlatform(item.platform)).map((item) => ({
    id: str(item.id), name: str(item.name, str(item.handle)), handle: str(item.handle), platform: item.platform as Platform,
    followers: num(item.followers), category: str(item.category), projectId: typeof item.projectId === "string" ? item.projectId : null,
    own: item.own === true, addedAt: str(item.addedAt),
  }));
}

export function cleanPosts(value: unknown): Post[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).filter((item) => typeof item.id === "string" && typeof item.accountId === "string" && typeof item.date === "string").map((item) => ({
    id: str(item.id), accountId: str(item.accountId), url: str(item.url), title: str(item.title, "Без названия"), date: str(item.date),
    views: num(item.views), likes: num(item.likes) ?? 0, comments: num(item.comments) ?? 0, shares: num(item.shares) ?? 0, saves: num(item.saves),
    duration: num(item.duration), tags: Array.isArray(item.tags) ? item.tags.filter((tag): tag is string => typeof tag === "string") : [],
    topic: str(item.topic), source: item.source === "csv" ? "csv" : "manual", addedAt: str(item.addedAt),
  }));
}

export function cleanComments(value: unknown): Comment[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).filter((item) => typeof item.id === "string" && typeof item.postId === "string" && typeof item.text === "string").map((item) => {
    const analysis = isRecord(item.analysis) && ["positive", "neutral", "negative"].includes(str(item.analysis.sentiment)) && (commentCategories as readonly string[]).includes(str(item.analysis.category))
      ? { sentiment: item.analysis.sentiment as Sentiment, category: item.analysis.category as CommentCategory, isQuestion: item.analysis.isQuestion === true, lang: str(item.analysis.lang, "—"), analyzedAt: str(item.analysis.analyzedAt) }
      : null;
    return { id: str(item.id), postId: str(item.postId), author: str(item.author), text: str(item.text), addedAt: str(item.addedAt), analysis };
  });
}

export function cleanProjects(value: unknown): Project[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).filter((item) => typeof item.id === "string" && typeof item.name === "string").map((item) => ({
    id: str(item.id), name: str(item.name), goal: str(item.goal), platforms: Array.isArray(item.platforms) ? item.platforms.filter(isPlatform) : [],
    status: (["Активный", "На паузе", "Завершён"] as const).find((status) => status === item.status) ?? "Активный",
    updated: str(item.updated), createdAt: str(item.createdAt),
    history: Array.isArray(item.history) ? item.history.filter(isRecord).map((entry) => ({ date: str(entry.date), text: str(entry.text) })) : [],
  }));
}

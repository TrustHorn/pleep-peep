"use client";

// Клиент AI: запросы идут в Edge Function «ai» (supabase/functions/ai), ключ Gemini хранится только там.

import { supabase, supabaseConfigured } from "./supabase";
import { commentCategories, type CommentCategory, type Sentiment } from "./data";
import type { Idea } from "./studio-drafts";

export type AiTask = "ideas" | "comments" | "summary";
export type CommentVerdict = { id: string; sentiment: Sentiment; category: CommentCategory; isQuestion: boolean; lang: string };
export type CommentsResult = { items: CommentVerdict[]; summary: string; questions: string[] };
export type SummaryResult = { highlights: string[]; recommendations: string[]; ideas: string[]; limitations: string[] };
export type IdeasResult = { ideas: (Idea & { basedOn: string })[] };

async function call<T>(task: AiTask, workspaceId: string, input: Record<string, unknown>): Promise<{ result: T; model: string }> {
  if (!supabaseConfigured) throw new Error("Сервис не подключён к Supabase.");
  if (workspaceId === "local") throw new Error("AI работает в командном пространстве. Примените миграцию базы данных.");
  const { data, error } = await supabase.functions.invoke("ai", { body: { task, workspaceId, input } });
  if (error) {
    // supabase-js кладёт ответ функции в error.context — достаём понятный текст ошибки.
    const context = (error as { context?: Response }).context;
    const message = context && typeof context.json === "function" ? await context.json().then((body: { error?: string }) => body.error).catch(() => null) : null;
    throw new Error(message ?? (/Failed to send|fetch/i.test(error.message) ? "AI-функция не развёрнута или недоступна." : error.message));
  }
  if (!data || typeof data !== "object" || !("result" in data)) throw new Error("AI вернул пустой ответ.");
  return data as { result: T; model: string };
}

const str = (value: unknown) => typeof value === "string" ? value : "";

export async function generateIdeas(workspaceId: string, input: Record<string, unknown>) {
  const { result, model } = await call<IdeasResult>("ideas", workspaceId, input);
  const ideas = (Array.isArray(result.ideas) ? result.ideas : []).filter((idea) => idea && Array.isArray(idea.scenes) && idea.scenes.length).map((idea) => ({
    title: str(idea.title), format: str(idea.format), angle: str(idea.angle), hook: str(idea.hook), cta: str(idea.cta), description: str(idea.description), hashtags: str(idea.hashtags), basedOn: str(idea.basedOn),
    scenes: idea.scenes.map((scene) => ({ time: str(scene.time), title: str(scene.title), visual: str(scene.visual), voice: str(scene.voice) })),
  }));
  if (!ideas.length) throw new Error("AI не предложил идей. Уточните бриф и попробуйте ещё раз.");
  return { ideas, model };
}

export async function analyzeComments(workspaceId: string, comments: { id: string; text: string }[]) {
  const { result, model } = await call<CommentsResult>("comments", workspaceId, { comments });
  const items = (Array.isArray(result.items) ? result.items : []).filter((item) => item && typeof item.id === "string" && ["positive", "neutral", "negative"].includes(item.sentiment)).map((item) => ({
    ...item, category: (commentCategories as readonly string[]).includes(item.category) ? item.category : "Другое" as CommentCategory, isQuestion: item.isQuestion === true, lang: str(item.lang) || "—",
  }));
  return { items, summary: str(result.summary), questions: Array.isArray(result.questions) ? result.questions.map(str).filter(Boolean) : [], model };
}

export async function summarizeResearch(workspaceId: string, input: Record<string, unknown>) {
  const { result, model } = await call<SummaryResult>("summary", workspaceId, input);
  const list = (value: unknown) => Array.isArray(value) ? value.map(str).filter(Boolean) : [];
  return { highlights: list(result.highlights), recommendations: list(result.recommendations), ideas: list(result.ideas), limitations: list(result.limitations), model };
}

/** Комментарии отправляются частями, чтобы не упереться в размер запроса. */
export const COMMENT_BATCH = 80;

// Согласование контента (ТЗ, п. 7.4–7.5):
// Черновик → На согласовании → Одобрен → В генерации → Готов к проверке → Утверждён → Архивирован.
// Отклонённый материал возвращается на доработку с причиной.
// Та же таблица переходов есть в базе (content_review_allowed), там она и проверяется.

import type { WorkspaceRole } from "./permissions";

export const reviewStatuses = ["Черновик", "На согласовании", "Одобрен", "В генерации", "Готов к проверке", "Утверждён", "Архивирован"] as const;
export type ReviewStatus = (typeof reviewStatuses)[number];

export type Transition = { from: ReviewStatus; to: ReviewStatus; roles: WorkspaceRole[]; label: string; rejection?: boolean };

export const transitions: Transition[] = [
  { from: "Черновик", to: "На согласовании", roles: ["owner", "smm", "creator"], label: "Отправить сценарий на согласование" },
  { from: "На согласовании", to: "Одобрен", roles: ["owner"], label: "Одобрить сценарий" },
  { from: "На согласовании", to: "Черновик", roles: ["owner"], label: "Вернуть на доработку", rejection: true },
  { from: "Одобрен", to: "В генерации", roles: ["owner", "smm", "creator"], label: "Начать видеочерновик" },
  { from: "В генерации", to: "Готов к проверке", roles: ["owner", "smm", "creator"], label: "Отправить видео на проверку" },
  { from: "Готов к проверке", to: "Утверждён", roles: ["owner"], label: "Утвердить видео" },
  { from: "Готов к проверке", to: "В генерации", roles: ["owner"], label: "Вернуть на исправление", rejection: true },
  { from: "Утверждён", to: "Архивирован", roles: ["owner"], label: "Отправить в архив" },
];

export const MIN_REASON_LENGTH = 5;

export function isReviewStatus(value: unknown): value is ReviewStatus {
  return typeof value === "string" && (reviewStatuses as readonly string[]).includes(value);
}

export function findTransition(from: ReviewStatus, to: ReviewStatus) {
  return transitions.find((item) => item.from === from && item.to === to);
}

/** Действия, которые роль может выполнить над материалом в этом статусе. */
export function availableTransitions(role: WorkspaceRole | null | undefined, from: ReviewStatus): Transition[] {
  if (!role) return [];
  return transitions.filter((item) => item.from === from && item.roles.includes(role));
}

/** Все следующие шаги из статуса, даже если они недоступны этой роли (чтобы показать, кто должен действовать). */
export function nextSteps(from: ReviewStatus): Transition[] {
  return transitions.filter((item) => item.from === from);
}

/** Текст ошибки или null, если переход разрешён. */
export function validateTransition(role: WorkspaceRole | null | undefined, from: ReviewStatus, to: ReviewStatus, reason = ""): string | null {
  const transition = findTransition(from, to);
  if (!transition) return `Переход «${from}» → «${to}» не предусмотрен.`;
  if (!role || !transition.roles.includes(role)) return `Переход «${from}» → «${to}» недоступен для вашей роли.`;
  if (transition.rejection && reason.trim().length < MIN_REASON_LENGTH) return `Укажите причину отклонения (не менее ${MIN_REASON_LENGTH} символов).`;
  return null;
}

/** Этап видеостудии (0–5) для полосы прогресса: Идея, Сценарий, Подтверждение, Видеочерновик, Правки, Экспорт. */
export function studioStage(status: ReviewStatus): number {
  switch (status) {
    case "Черновик": return 1;
    case "На согласовании": return 2;
    case "Одобрен":
    case "В генерации": return 3;
    case "Готов к проверке": return 4;
    case "Утверждён":
    case "Архивирован": return 5;
  }
}

export const isEditable = (status: ReviewStatus) => status === "Черновик" || status === "В генерации";

export type ReviewItem = { itemId: string; title: string; status: ReviewStatus; reason: string | null; updatedAt: string };
export type ReviewEvent = { id: string; itemId: string; from: ReviewStatus; to: ReviewStatus; reason: string | null; actorName: string; actorRole: string; createdAt: string };
export type ReviewState = { items: Record<string, ReviewItem>; events: ReviewEvent[] };
export const emptyReviewState: ReviewState = { items: {}, events: [] };

/** Применяет переход к локальному состоянию (демо-режим без базы). Бросает ошибку, если переход запрещён. */
export function applyTransition(
  state: ReviewState,
  input: { itemId: string; title: string; to: ReviewStatus; reason?: string; role: WorkspaceRole; actorName: string; actorRole: string; now?: Date },
): ReviewState {
  const current = state.items[input.itemId]?.status ?? "Черновик";
  const error = validateTransition(input.role, current, input.to, input.reason ?? "");
  if (error) throw new Error(error);
  const rejection = Boolean(findTransition(current, input.to)?.rejection);
  const at = (input.now ?? new Date()).toISOString();
  const reason = rejection ? (input.reason ?? "").trim() : null;
  return {
    items: { ...state.items, [input.itemId]: { itemId: input.itemId, title: input.title, status: input.to, reason, updatedAt: at } },
    events: [{ id: `ev-${at}-${state.events.length}`, itemId: input.itemId, from: current, to: input.to, reason, actorName: input.actorName, actorRole: input.actorRole, createdAt: at }, ...state.events].slice(0, 500),
  };
}

export function statusOf(state: ReviewState, itemId: string): ReviewStatus {
  return state.items[itemId]?.status ?? "Черновик";
}

export const statusTone: Record<ReviewStatus, string> = {
  "Черновик": "bg-soft text-muted",
  "На согласовании": "bg-warning-soft text-warning",
  "Одобрен": "bg-note-soft text-note",
  "В генерации": "bg-note-soft text-note",
  "Готов к проверке": "bg-warning-soft text-warning",
  "Утверждён": "bg-success-soft text-positive",
  "Архивирован": "bg-soft text-muted",
};

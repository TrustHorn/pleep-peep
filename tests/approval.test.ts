import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { applyTransition, availableTransitions, emptyReviewState, isEditable, reviewStatuses, statusOf, studioStage, transitions, validateTransition, type ReviewState, type ReviewStatus } from "../src/lib/approval";
import type { WorkspaceRole } from "../src/lib/permissions";

const migration = readFileSync(new URL("../supabase/migrations/202612100001_workspaces_and_approvals.sql", import.meta.url), "utf8");

function step(state: ReviewState, role: WorkspaceRole, to: ReviewStatus, reason?: string) {
  return applyTransition(state, { itemId: "d1", title: "Ролик", to, reason, role, actorName: role, actorRole: role, now: new Date("2026-12-10T10:00:00Z") });
}

describe("approval", () => {
  it("статусы идут в порядке из ТЗ (п. 7.5)", () => {
    assert.deepEqual([...reviewStatuses], ["Черновик", "На согласовании", "Одобрен", "В генерации", "Готов к проверке", "Утверждён", "Архивирован"]);
  });

  it("полный путь от черновика до архива с участием креатора и владельца", () => {
    let state = emptyReviewState;
    state = step(state, "creator", "На согласовании");
    state = step(state, "owner", "Одобрен");
    state = step(state, "creator", "В генерации");
    state = step(state, "creator", "Готов к проверке");
    state = step(state, "owner", "Утверждён");
    state = step(state, "owner", "Архивирован");
    assert.equal(statusOf(state, "d1"), "Архивирован");
    assert.equal(state.events.length, 6);
    assert.deepEqual(state.events.map((event) => event.to).reverse(), ["На согласовании", "Одобрен", "В генерации", "Готов к проверке", "Утверждён", "Архивирован"]);
  });

  it("одобрять и утверждать может только владелец", () => {
    for (const role of ["smm", "analyst", "creator", "viewer"] as const) {
      assert.ok(validateTransition(role, "На согласовании", "Одобрен"), role);
      assert.ok(validateTransition(role, "Готов к проверке", "Утверждён"), role);
    }
    assert.equal(validateTransition("owner", "На согласовании", "Одобрен"), null);
  });

  it("отклонение требует причину и сохраняет её", () => {
    const sent = step(emptyReviewState, "smm", "На согласовании");
    assert.throws(() => step(sent, "owner", "Черновик", "нет"), /причину/);
    const back = step(sent, "owner", "Черновик", "  Слишком длинное вступление ");
    assert.equal(back.items.d1.reason, "Слишком длинное вступление");
    assert.equal(back.events[0].reason, "Слишком длинное вступление");
    // После повторной отправки причина очищается.
    assert.equal(step(back, "smm", "На согласовании").items.d1.reason, null);
  });

  it("нельзя перескочить этап или вернуть утверждённое", () => {
    assert.throws(() => step(emptyReviewState, "owner", "Утверждён"), /не предусмотрен/);
    assert.match(validateTransition("owner", "Утверждён", "Черновик") ?? "", /не предусмотрен/);
  });

  it("наблюдатель и аналитик не видят действий", () => {
    for (const status of reviewStatuses) {
      assert.deepEqual(availableTransitions("viewer", status), []);
      assert.deepEqual(availableTransitions("analyst", status), []);
    }
  });

  it("редактировать можно только черновик и видео в генерации; этапы студии растут", () => {
    assert.deepEqual(reviewStatuses.filter(isEditable), ["Черновик", "В генерации"]);
    const stages = reviewStatuses.map(studioStage);
    assert.deepEqual(stages, [...stages].sort((a, b) => a - b));
  });

  it("таблица переходов совпадает с content_review_allowed в базе", () => {
    const body = migration.slice(migration.indexOf("function public.content_review_allowed"), migration.indexOf("function public.content_review_is_rejection"));
    const rows = [...body.matchAll(/\('([^']+)', '([^']+)', array\[([^\]]+)\]\)/g)].map((match) => ({ from: match[1], to: match[2], roles: match[3].split(",").map((item) => item.trim().replace(/'/g, "")) }));
    assert.deepEqual(rows, transitions.map(({ from, to, roles }) => ({ from, to, roles })));
    const rejections = migration.match(/function public\.content_review_is_rejection[\s\S]*?in \((.*)\);/)?.[1] ?? "";
    for (const item of transitions.filter((transition) => transition.rejection)) assert.ok(rejections.includes(`('${item.from}', '${item.to}')`), `${item.from} → ${item.to}`);
  });
});

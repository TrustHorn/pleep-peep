import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { accessFor, can, canWriteKey, deniedReason, permissionRows, sharedKeys, workspaceRoles, type WorkspaceRole } from "../src/lib/permissions";

const migration = readFileSync(new URL("../supabase/migrations/202612100001_workspaces_and_approvals.sql", import.meta.url), "utf8");

// Матрица из ТЗ (п. 5.2): Владелец, SMM, Аналитик, Креатор, Наблюдатель.
const tz: Record<string, string[]> = {
  "Создание проектов": ["Да", "Свой", "Нет", "Нет", "Нет"],
  "Добавление конкурентов": ["Да", "Свой", "Свой", "Нет", "Нет"],
  "Запуск анализа публикаций": ["Да", "Свой", "Свой", "Нет", "Нет"],
  "Анализ комментариев": ["Да", "Свой", "Свой", "Нет", "Нет"],
  "Анализ хештегов": ["Да", "Свой", "Свой", "Нет", "Нет"],
  "Просмотр отчётов": ["Да", "Свой", "Свой", "Свой", "Свой"],
  "Генерация сценариев": ["Да", "Свой", "Нет", "Свой", "Нет"],
  "Создание видеочерновиков": ["Да", "Свой", "Нет", "Свой", "Нет"],
  "Редактирование видеоматериалов": ["Да", "Свой", "Нет", "Свой", "Нет"],
  "Утверждение контента": ["Да", "Нет", "Нет", "Нет", "Нет"],
  "Экспорт разрешённых отчётов": ["Да", "Свой", "Свой", "Нет", "Нет"],
  "Управление участниками": ["Да", "Нет", "Нет", "Нет", "Нет"],
  "Удаление рабочего пространства": ["Да", "Нет", "Нет", "Нет", "Нет"],
};
const label = (value: ReturnType<typeof accessFor>) => value === true ? "Да" : value === "own" ? "Свой" : "Нет";

describe("permissions", () => {
  it("матрица прав совпадает с ТЗ построчно", () => {
    assert.deepEqual(permissionRows.map((row) => row.feature), Object.keys(tz));
    for (const row of permissionRows) {
      assert.deepEqual(workspaceRoles.map((role) => label(accessFor(role, row.action))), tz[row.feature], row.feature);
    }
  });

  it("без роли ничего нельзя", () => {
    assert.equal(can(null, "viewReports"), false);
    assert.equal(canWriteKey(undefined, "projects"), false);
  });

  it("наблюдатель только читает", () => {
    for (const key of sharedKeys) assert.equal(canWriteKey("viewer", key), false, key);
    assert.equal(can("viewer", "viewReports"), true);
  });

  it("право на действие совпадает с правом записи в соответствующий раздел", () => {
    const pairs: [Parameters<typeof can>[1], string][] = [["createProject", "projects"], ["addCompetitor", "competitors"], ["analyzeHashtags", "hashtags-sets"], ["createDrafts", "studio-drafts"], ["editVideo", "video-titles"], ["editSettings", "workspace-settings"]];
    for (const role of workspaceRoles) for (const [action, key] of pairs) assert.equal(can(role, action), canWriteKey(role, key), `${role}: ${action} ↔ ${key}`);
  });

  it("подсказка объясняет, какая роль нужна", () => {
    assert.equal(deniedReason("owner", "approveContent"), "");
    assert.match(deniedReason("creator", "approveContent"), /Контент-креатор.*Владелец/);
  });

  it("права записи в браузере совпадают с функцией workspace_can_write в базе", () => {
    const body = migration.slice(migration.indexOf("function public.workspace_can_write"), migration.indexOf("function public.content_review_allowed"));
    const sqlAllowed = (role: WorkspaceRole, key: string) => {
      if (role === "owner") return /when 'owner' then true/.test(body);
      if (role === "smm") return /when 'smm' then p_key <> 'workspace-settings'/.test(body) && key !== "workspace-settings";
      const match = body.match(new RegExp(`when '${role}' then p_key in \\(([^)]*)\\)`));
      return match ? match[1].split(",").map((item) => item.trim().replace(/'/g, "")).includes(key) : false;
    };
    for (const role of workspaceRoles) for (const key of sharedKeys) assert.equal(canWriteKey(role, key), sqlAllowed(role, key), `${role} / ${key}`);
  });
});

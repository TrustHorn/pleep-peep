import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addProjectHistory, describeProjectChanges, historyDate, projectHref } from "../src/lib/projects";
import type { Project } from "../src/lib/data";

const demoProjects: Project[] = [
  { id: "slow-coffee", name: "Запуск", goal: "Цель", platforms: ["Instagram"], status: "Активный", updated: "", createdAt: "", history: [] },
  { id: "autumn-menu", name: "Осеннее меню", goal: "Цель", platforms: ["Instagram"], status: "Активный", updated: "", createdAt: "", history: [] },
];

describe("projects", () => {
  const now = new Date("2026-12-10T12:00:00Z");

  it("добавляет запись в начало истории и обновляет дату", () => {
    const next = addProjectHistory(demoProjects, "autumn-menu", "Сохранён AI Summary", now);
    const project = next.find((item) => item.id === "autumn-menu")!;
    assert.equal(project.history[0].text, "Сохранён AI Summary");
    assert.equal(project.updated, historyDate(now));
    assert.equal(next.find((item) => item.id === "slow-coffee"), demoProjects.find((item) => item.id === "slow-coffee"));
  });

  it("описывает изменения проекта", () => {
    const before = demoProjects[0];
    assert.equal(describeProjectChanges(before, before), "");
    assert.match(describeProjectChanges(before, { ...before, status: "Завершён" }), /статус: Активный → Завершён/);
  });

  it("проект открывается по адресу с ?id=", () => {
    assert.equal(projectHref({ id: "project-1 2" }), "/projects/view/?id=project-1%202");
  });
});

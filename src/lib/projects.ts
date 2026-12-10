import type { Project } from "./data";

/** Дата в формате истории проекта: «10 дек 2026». */
export function historyDate(date = new Date()) {
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" }).replace(/\.(?= )/g, "").replace(" г.", "");
}

/** Добавляет запись в начало истории проекта и обновляет дату изменения. Возвращает новый массив проектов. */
export function addProjectHistory(projects: Project[], projectId: string, text: string, date = new Date()): Project[] {
  const label = historyDate(date);
  return projects.map((project) => project.id === projectId
    ? { ...project, updated: label, history: [{ date: label, text }, ...project.history].slice(0, 100) }
    : project);
}

/** Описывает изменения проекта для истории: «Статус: Активный → На паузе; переименован». */
export function describeProjectChanges(before: Project, after: Pick<Project, "name" | "goal" | "status" | "platforms">): string {
  const changes: string[] = [];
  if (before.name !== after.name) changes.push(`название: «${after.name}»`);
  if (before.status !== after.status) changes.push(`статус: ${before.status} → ${after.status}`);
  if (before.goal !== after.goal) changes.push("обновлена цель");
  if (before.platforms.join() !== after.platforms.join()) changes.push(`платформы: ${after.platforms.join(", ")}`);
  return changes.length ? `Изменено — ${changes.join("; ")}` : "";
}

/** Ссылка на страницу проекта (сайт статический, поэтому id передаётся параметром). */
export function projectHref(project: Pick<Project, "id">) {
  return `/projects/view/?id=${encodeURIComponent(project.id)}`;
}

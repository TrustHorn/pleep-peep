// Роли рабочего пространства и права из ТЗ (п. 5.2).
// Та же логика записана в базе: workspace_can_write в supabase/migrations/202612100001_workspaces_and_approvals.sql.
// Если меняете одно, меняйте и другое: браузер только скрывает кнопки, а запрещает база.

import type { Role } from "./data";

export type WorkspaceRole = "owner" | "smm" | "analyst" | "creator" | "viewer";
export const workspaceRoles: WorkspaceRole[] = ["owner", "smm", "analyst", "creator", "viewer"];
export const invitableRoles: WorkspaceRole[] = ["smm", "analyst", "creator", "viewer"];

export const roleLabels: Record<WorkspaceRole, Role> = {
  owner: "Владелец",
  smm: "SMM-специалист",
  analyst: "Аналитик",
  creator: "Контент-креатор",
  viewer: "Наблюдатель",
};

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === "string" && (workspaceRoles as string[]).includes(value);
}

export type Action =
  | "createProject"
  | "addCompetitor"
  | "runAnalysis"
  | "analyzeComments"
  | "analyzeHashtags"
  | "viewReports"
  | "generateScripts"
  | "createDrafts"
  | "editVideo"
  | "approveContent"
  | "exportReports"
  | "manageMembers"
  | "deleteWorkspace"
  | "editSettings";

const allowed: Record<Action, WorkspaceRole[]> = {
  createProject: ["owner", "smm"],
  addCompetitor: ["owner", "smm", "analyst"],
  runAnalysis: ["owner", "smm", "analyst"],
  analyzeComments: ["owner", "smm", "analyst"],
  analyzeHashtags: ["owner", "smm", "analyst"],
  viewReports: ["owner", "smm", "analyst", "creator", "viewer"],
  generateScripts: ["owner", "smm", "creator"],
  createDrafts: ["owner", "smm", "creator"],
  editVideo: ["owner", "smm", "creator"],
  approveContent: ["owner"],
  exportReports: ["owner", "smm", "analyst"],
  manageMembers: ["owner"],
  deleteWorkspace: ["owner"],
  editSettings: ["owner"],
};

export function can(role: WorkspaceRole | null | undefined, action: Action): boolean {
  return role ? allowed[action].includes(role) : false;
}

/** Короткое объяснение для подсказки на недоступной кнопке. */
export function deniedReason(role: WorkspaceRole | null | undefined, action: Action): string {
  if (can(role, action)) return "";
  const who = allowed[action].map((item) => roleLabels[item]).join(", ");
  return `Недоступно для роли «${role ? roleLabels[role] : "гость"}». Нужна роль: ${who}.`;
}

/** Разделы, общие для всей команды пространства. Остальное (тема, музыка, черновик брифа) личное. */
export const sharedKeys = [
  "projects",
  "competitors",
  "posts",
  "comments",
  "comments-digest",
  "report-insights",
  "team-notes",
  "inspiration-cards",
  "hashtags-sets",
  "studio-drafts",
  "video-titles",
  "content-calendar",
  "workspace-settings",
] as const;
export type SharedKey = (typeof sharedKeys)[number];

/** Может ли роль менять раздел. Совпадает с функцией workspace_can_write в базе. */
export function canWriteKey(role: WorkspaceRole | null | undefined, key: string): boolean {
  switch (role) {
    case "owner": return true;
    case "smm": return key !== "workspace-settings";
    case "analyst": return ["competitors", "posts", "comments", "comments-digest", "report-insights", "hashtags-sets", "team-notes", "inspiration-cards"].includes(key);
    case "creator": return ["studio-drafts", "video-titles", "content-calendar", "team-notes", "inspiration-cards"].includes(key);
    default: return false;
  }
}

/** Матрица для таблицы на странице «Команда»: true — «Да», "own" — «Свой», false — «Нет». */
export type Access = true | "own" | false;
export const permissionRows: { feature: string; action: Action }[] = [
  { feature: "Создание проектов", action: "createProject" },
  { feature: "Добавление конкурентов", action: "addCompetitor" },
  { feature: "Запуск анализа публикаций", action: "runAnalysis" },
  { feature: "Анализ комментариев", action: "analyzeComments" },
  { feature: "Анализ хештегов", action: "analyzeHashtags" },
  { feature: "Просмотр отчётов", action: "viewReports" },
  { feature: "Генерация сценариев", action: "generateScripts" },
  { feature: "Создание видеочерновиков", action: "createDrafts" },
  { feature: "Редактирование видеоматериалов", action: "editVideo" },
  { feature: "Утверждение контента", action: "approveContent" },
  { feature: "Экспорт разрешённых отчётов", action: "exportReports" },
  { feature: "Управление участниками", action: "manageMembers" },
  { feature: "Удаление рабочего пространства", action: "deleteWorkspace" },
];

export function accessFor(role: WorkspaceRole, action: Action): Access {
  if (!can(role, action)) return false;
  // Владелец действует во всём пространстве, остальные — в пределах своих проектов.
  return role === "owner" ? true : "own";
}

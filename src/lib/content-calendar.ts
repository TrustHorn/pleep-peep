import type { Platform } from "./data";

export type ContentStatus = "Идея" | "Сценарий" | "Съёмка" | "Согласовано" | "Опубликовано";

export type CalendarItem = {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  title: string;
  platform: Platform;
  status: ContentStatus;
  assignee: string;
  description: string;
  tags: string[];
  approvedBy?: string;
  approvedAt?: string;
  /** Черновик из AI-студии. Если задан, утверждение берётся из видеостудии (`video-statuses`). */
  draftId?: string;
};

export const statusColors: Record<ContentStatus, { bg: string; text: string; border: string }> = {
  "Идея": { bg: "bg-[#f0f2ed]", text: "text-[#555f52]", border: "border-[#d8ded4]" },
  "Сценарий": { bg: "bg-[#fef4e8]", text: "text-[#ad6522]", border: "border-[#f8dec0]" },
  "Съёмка": { bg: "bg-[#faeee5]", text: "text-[#bd5738]", border: "border-[#f4d1c4]" },
  "Согласовано": { bg: "bg-[#edf6f2]", text: "text-[#2e7456]", border: "border-[#c4e6d6]" },
  "Опубликовано": { bg: "bg-[#e5f0e3]", text: "text-[#396d35]", border: "border-[#bed9b7]" },
};

export const initialCalendarItems: CalendarItem[] = [];

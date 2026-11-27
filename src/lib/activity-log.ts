export type ActivityAction =
  | "project_created"
  | "competitor_added"
  | "competitor_removed"
  | "calendar_scheduled"
  | "calendar_approved"
  | "script_generated"
  | "note_added"
  | "report_exported"
  | "member_invited";

export type ActivityEntry = {
  id: string;
  time: string;
  date: string;
  author: string;
  authorRole: string;
  action: ActivityAction;
  title: string;
  details?: string;
  targetLink?: string;
};

export const initialActivities: ActivityEntry[] = [
  {
    id: "act-1",
    date: "2026-10-30",
    time: "15:40",
    author: "Айдана Серикова",
    authorRole: "Владелец",
    action: "calendar_approved",
    title: "Утверждён сценарий «Утренний флэт уайт»",
    details: "Переведён в статус «Согласовано» для публикации 2 ноября в Instagram",
    targetLink: "/calendar",
  },
  {
    id: "act-2",
    date: "2026-10-29",
    time: "17:15",
    author: "Тимур Ахметов",
    authorRole: "SMM-специалист",
    action: "note_added",
    title: "Добавлена заметка к ролику Daily Brew",
    details: "«Обратить внимание на ракурс наливания молока — зрители спрашивают про сироп»",
    targetLink: "/dashboard",
  },
  {
    id: "act-3",
    date: "2026-10-28",
    time: "12:30",
    author: "Мадина Касымова",
    authorRole: "Аналитик",
    action: "report_exported",
    title: "Выгружен сравнительный отчёт конкурентов",
    details: "Сравнение Slow Club и Bean & Co. за октябрь",
    targetLink: "/compare",
  },
  {
    id: "act-4",
    date: "2026-10-26",
    time: "11:05",
    author: "Арман Жексенов",
    authorRole: "Контент-креатор",
    action: "script_generated",
    title: "Сгенерирован сценарий в AI-студии",
    details: "«Кофе без спешки: 3 простых шага» из референса Bean & Co.",
    targetLink: "/ai-studio",
  },
  {
    id: "act-5",
    date: "2026-10-24",
    time: "09:50",
    author: "Айдана Серикова",
    authorRole: "Владелец",
    action: "competitor_added",
    title: "Добавлен конкурент @drip.stories",
    details: "Категория «Кофейная культура», TikTok",
    targetLink: "/competitors",
  },
];

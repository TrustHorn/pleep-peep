import type { Platform } from "./demo-data";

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

export const initialCalendarItems: CalendarItem[] = [
  {
    id: "cal-1",
    date: "2026-11-02",
    time: "10:00",
    title: "Маленький ритуал большого города",
    platform: "TikTok",
    status: "Согласовано",
    assignee: "Арман Жексенов",
    description: "Короткий атмосферный ролик: утренний город, включение кофемашины, наливание эспрессо. Акцент на звуках (ASMR).",
    tags: ["#утреннийритуал", "#slowmorning", "#coffeetime"],
    approvedBy: "Айдана Серикова",
    approvedAt: "2026-10-30",
  },
  {
    id: "cal-2",
    date: "2026-11-04",
    time: "15:30",
    title: "Кофе без спешки: 3 простых шага",
    platform: "Instagram",
    status: "Съёмка",
    assignee: "Тимур Ахметов",
    description: "Разбор домашнего заваривания в воронке V60. Показываем помол, температуру воды и время пролива.",
    tags: ["#homebrew", "#кофеалматы", "#спешелти"],
  },
  {
    id: "cal-3",
    date: "2026-11-06",
    time: "12:00",
    title: "Три мифа про эспрессо и давление",
    platform: "TikTok",
    status: "Сценарий",
    assignee: "Мадина Касымова",
    description: "Развенчиваем миф о том, что эспрессо крепче фильтр-кофе по содержанию кофеина. Динамичные плашки с цифрами.",
    tags: ["#мифыокофе", "#кофейныефакты", "#бариста"],
  },
  {
    id: "cal-4",
    date: "2026-11-08",
    time: "17:00",
    title: "По ту сторону стойки: один день бариста",
    platform: "Instagram",
    status: "Идея",
    assignee: "Арман Жексенов",
    description: "POV-формат: утренняя калибровка помола, заготовка сиропов, общение с первыми постоянными гостями.",
    tags: ["#бариста", "#будникомпании", "#slowcoffee"],
  },
  {
    id: "cal-5",
    date: "2026-10-28",
    time: "11:15",
    title: "Латте-арт тюльпан за 20 секунд",
    platform: "TikTok",
    status: "Опубликовано",
    assignee: "Тимур Ахметов",
    description: "Обучающий короткий ролик с замедленной съёмкой вливания молока. Высокое вовлечение и сохранения.",
    tags: ["#латтеарт", "#туториал", "#coffeetime"],
    approvedBy: "Айдана Серикова",
    approvedAt: "2026-10-27",
  },
  {
    id: "cal-6",
    date: "2026-11-12",
    time: "14:00",
    title: "Сезонный раф с кардамоном и кедром",
    platform: "Instagram",
    status: "Идея",
    assignee: "Айдана Серикова",
    description: "Презентация нового напитка осеннего меню. Теплые оттенки, пар, макросъемка специй.",
    tags: ["#осеннееменю", "#кофеалматы", "#новинка"],
  },
];

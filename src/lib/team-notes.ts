export type TeamNote = {
  id: string;
  targetId: string;
  targetTitle: string;
  author: string;
  authorRole: string;
  createdAt: string;
  text: string;
};

export const initialTeamNotes: TeamNote[] = [
  {
    id: "note-1",
    targetId: "v1",
    targetTitle: "Маленький ритуал большого города",
    author: "Айдана Серикова",
    authorRole: "Владелец",
    createdAt: "2026-10-23 11:20",
    text: "Обратите внимание на подачу: кадр без лица, только руки и кофе. В комментариях много вопросов про сироп — давайте снимем похожий ролик с нашим осенним сиропом.",
  },
  {
    id: "note-2",
    targetId: "v1",
    targetTitle: "Маленький ритуал большого города",
    author: "Тимур Ахметов",
    authorRole: "SMM-специалист",
    createdAt: "2026-10-23 14:05",
    text: "Поставил в календарь на 2 ноября. Будет ритуал утреннего города под спокойный трек.",
  },
  {
    id: "note-3",
    targetId: "v2",
    targetTitle: "По ту сторону кофейной стойки",
    author: "Мадина Касымова",
    authorRole: "Аналитик",
    createdAt: "2026-10-20 09:40",
    text: "У этого ролика самый высокий процент сохранений (1 320). Формат закулисья бариста отлично конвертирует в подписчиков.",
  },
  {
    id: "note-4",
    targetId: "cal-2",
    targetTitle: "Кофе без спешки: 3 простых шага",
    author: "Арман Жексенов",
    authorRole: "Контент-креатор",
    createdAt: "2026-10-28 16:15",
    text: "Штатив и свет уже в кофейне на Абая. Снимаем в четверг до открытия в 8:30 утра, пока свет мягкий.",
  },
];

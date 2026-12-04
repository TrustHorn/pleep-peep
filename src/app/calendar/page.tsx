"use client";

import { useMemo, useState } from "react";
import { Icon, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { Modal } from "@/components/ui";
import { useUserState, useAuth } from "@/components/auth-context";
import { useWorkspace } from "@/components/app-shell";
import {
  initialCalendarItems,
  statusColors,
  type CalendarItem,
  type ContentStatus,
} from "@/lib/content-calendar";
import { initialActivities, type ActivityEntry } from "@/lib/activity-log";
import { TeamNotesModal } from "@/components/team-notes-modal";
import { demoMembers, downloadText } from "@/lib/demo-data";
import { useStudioDrafts } from "@/lib/studio-drafts";

const daysOfWeek = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const allStatuses: ContentStatus[] = ["Идея", "Сценарий", "Съёмка", "Согласовано", "Опубликовано"];

const EMPTY_STATUSES: Record<string, string> = {};

/** Единственный источник правды об утверждении — видеостудия: для записи с черновиком «Согласовано» вычисляется из его статуса. */
function syncWithVideoStudio(item: CalendarItem, draftIds: Set<string>, statuses: Record<string, string>): CalendarItem {
  if (!item.draftId || !draftIds.has(item.draftId) || item.status === "Опубликовано") return item;
  const approved = statuses[item.draftId] === "Утверждён";
  const reached = allStatuses.indexOf(item.status) >= allStatuses.indexOf("Согласовано");
  if (approved) return reached ? item : { ...item, status: "Согласовано" };
  return reached ? { ...item, status: "Съёмка" } : item;
}

export default function CalendarPage() {
  const { user } = useAuth();
  const { toast } = useWorkspace();
  const [storedItems, setItems] = useUserState<CalendarItem[]>("content-calendar", initialCalendarItems);
  const [videoStatuses] = useUserState<Record<string, string>>("video-statuses", EMPTY_STATUSES);
  const [drafts] = useStudioDrafts();
  const items = useMemo(() => {
    const ids = new Set(drafts.map((draft) => draft.id));
    return storedItems.map((item) => syncWithVideoStudio(item, ids, videoStatuses));
  }, [storedItems, drafts, videoStatuses]);
  const draftState = (item: CalendarItem) => !item.draftId || !drafts.some((draft) => draft.id === item.draftId) ? null : videoStatuses[item.draftId] === "Утверждён";
  const [, setActivities] = useUserState<ActivityEntry[]>("activity-log", initialActivities);

  const [currentYear, setCurrentYear] = useState(2026);
  const [currentMonth, setCurrentMonth] = useState(10); // Ноябрь (0-indexed: 10 = ноябрь)
  const [platformFilter, setPlatformFilter] = useState<"Все" | "TikTok" | "Instagram">("Все");
  const [statusFilter, setStatusFilter] = useState<string>("Все");

  // Модальные окна
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<CalendarItem | null>(null);
  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);

  // Форма нового элемента
  const [formTitle, setFormTitle] = useState("");
  const [formDate, setFormDate] = useState("2026-11-15");
  const [formTime, setFormTime] = useState("12:00");
  const [formPlatform, setFormPlatform] = useState<"TikTok" | "Instagram">("Instagram");
  const [formStatus, setFormStatus] = useState<ContentStatus>("Идея");
  const [formAssignee, setFormAssignee] = useState(demoMembers[0].name);
  const [formDescription, setFormDescription] = useState("");
  const [formTags, setFormTags] = useState("#slowcoffee, #новинка");

  const monthNames = [
    "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
  ];

  // Вычисление дней сетки месяца
  const calendarGrid = useMemo(() => {
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);

    // В JS 0 - это воскресенье. Приводим к Пн=0 .. Вс=6
    let startingDay = firstDayOfMonth.getDay() - 1;
    if (startingDay < 0) startingDay = 6;

    const totalDays = lastDayOfMonth.getDate();
    const days: { day: number; dateStr: string; isCurrentMonth: boolean }[] = [];

    // Предыдущий месяц
    const prevMonthLastDay = new Date(currentYear, currentMonth, 0).getDate();
    for (let i = startingDay - 1; i >= 0; i--) {
      const d = prevMonthLastDay - i;
      const m = currentMonth === 0 ? 12 : currentMonth;
      const y = currentMonth === 0 ? currentYear - 1 : currentYear;
      const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      days.push({ day: d, dateStr, isCurrentMonth: false });
    }

    // Текущий месяц
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      days.push({ day: d, dateStr, isCurrentMonth: true });
    }

    // Дополняем сетку до конца недели (кратно 7)
    const remaining = 7 - (days.length % 7);
    if (remaining < 7) {
      for (let d = 1; d <= remaining; d++) {
        const m = currentMonth + 2 > 12 ? 1 : currentMonth + 2;
        const y = currentMonth + 2 > 12 ? currentYear + 1 : currentYear;
        const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        days.push({ day: d, dateStr, isCurrentMonth: false });
      }
    }

    return days;
  }, [currentYear, currentMonth]);

  // Фильтрация
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (platformFilter !== "Все" && item.platform !== platformFilter) return false;
      if (statusFilter !== "Все" && item.status !== statusFilter) return false;
      return true;
    });
  }, [items, platformFilter, statusFilter]);

  function handleCreate() {
    if (!formTitle.trim()) return;
    const newItem: CalendarItem = {
      id: `cal-${Date.now()}`,
      title: formTitle.trim(),
      date: formDate,
      time: formTime,
      platform: formPlatform,
      status: formStatus,
      assignee: formAssignee,
      description: formDescription.trim(),
      tags: formTags.split(",").map((t) => t.trim()).filter(Boolean),
    };

    setItems((prev) => [newItem, ...prev]);

    // Логируем
    const now = new Date();
    setActivities((prev) => [
      {
        id: `act-${Date.now()}`,
        date: now.toISOString().slice(0, 10),
        time: now.toTimeString().slice(0, 5),
        author: user?.name || "Айдана Серикова",
        authorRole: "Владелец",
        action: "calendar_scheduled",
        title: `Запланирован ролик «${newItem.title}»`,
        details: `Дата: ${newItem.date}, платформа: ${newItem.platform}, статус: ${newItem.status}`,
        targetLink: "/calendar",
      },
      ...prev,
    ]);

    setCreateOpen(false);
    setFormTitle("");
    setFormDescription("");
    toast("Ролик успешно запланирован в календаре");
  }

  function linkDraft(item: CalendarItem, draftId: string) {
    const value = draftId || undefined;
    setItems((prev) => prev.map((it) => it.id === item.id ? { ...it, draftId: value } : it));
    const ids = new Set(drafts.map((draft) => draft.id));
    setSelectedItem((prev) => prev ? syncWithVideoStudio({ ...prev, draftId: value }, ids, videoStatuses) : null);
  }

  function handleStatusChange(item: CalendarItem, newStatus: ContentStatus) {
    if (draftState(item) === false && (newStatus === "Согласовано" || newStatus === "Опубликовано")) {
      toast("Сначала утвердите связанный черновик в видеостудии");
      return;
    }
    const isApproving = newStatus === "Согласовано";
    const authorName = user?.name || "Айдана Серикова";
    const authorRole = "Владелец";

    setItems((prev) => prev.map((it) => {
      if (it.id === item.id) {
        return {
          ...it,
          status: newStatus,
          approvedBy: isApproving ? authorName : it.approvedBy,
          approvedAt: isApproving ? new Date().toISOString().slice(0, 10) : it.approvedAt,
        };
      }
      return it;
    }));

    if (selectedItem?.id === item.id) {
      setSelectedItem((prev) => (prev ? { ...prev, status: newStatus } : null));
    }

    // Запись в журнал действий
    const now = new Date();
    setActivities((prev) => [
      {
        id: `act-${Date.now()}`,
        date: now.toISOString().slice(0, 10),
        time: now.toTimeString().slice(0, 5),
        author: authorName,
        authorRole,
        action: isApproving ? "calendar_approved" : "calendar_scheduled",
        title: `${isApproving ? "Утверждён" : "Обновлён статус"} ролика «${item.title}»`,
        details: `Новый статус: «${newStatus}»`,
        targetLink: "/calendar",
      },
      ...prev,
    ]);

    toast(`Статус изменён на «${newStatus}»`);
  }

  function handleDelete(id: string) {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelectedItem(null);
    toast("Публикация удалена из календаря");
  }

  function exportCalendarTxt() {
    let text = `КАЛЕНДАРЬ ПУБЛИКАЦИЙ — ${monthNames[currentMonth]} ${currentYear}\n`;
    text += `Экспортировано: ${new Date().toLocaleDateString("ru-RU")}\n\n`;
    filteredItems.forEach((it) => {
      text += `[${it.date}] ${it.time ? it.time + " " : ""}(${it.platform}) — ${it.title}\n`;
      text += `Статус: ${it.status} | Ответственный: ${it.assignee}\n`;
      if (it.approvedBy) text += `Согласовано: ${it.approvedBy} (${it.approvedAt})\n`;
      if (it.description) text += `Описание: ${it.description}\n`;
      if (it.tags.length) text += `Теги: ${it.tags.join(" ")}\n`;
      text += `----------------------------------------\n`;
    });
    downloadText(`content-calendar-${currentYear}-${currentMonth + 1}.txt`, text);
    toast("Календарь экспортирован в TXT");
  }

  return (
    <div className="space-y-7">
      <PageHeading
        eyebrow="План публикаций и согласование"
        title="Календарь контента"
        description="Сетка коротких видеороликов, движение по этапам продакшна и утверждение контента перед публикацией."
      >
        <button onClick={exportCalendarTxt} className="btn btn-secondary text-xs">
          <Icon name="download" size={15} />
          Экспорт (TXT)
        </button>
        <button onClick={() => setCreateOpen(true)} className="btn btn-primary text-xs">
          <Icon name="plus" size={16} />
          Запланировать ролик
        </button>
      </PageHeading>

      {/* Панель фильтров и переключения месяцев */}
      <Panel className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (currentMonth === 0) {
                  setCurrentMonth(11);
                  setCurrentYear((y) => y - 1);
                } else {
                  setCurrentMonth((m) => m - 1);
                }
              }}
              className="btn btn-secondary h-8 w-8 p-0"
              aria-label="Предыдущий месяц"
            >
              <Icon name="chevron-down" size={16} className="rotate-90" />
            </button>
            <span className="min-w-[140px] text-center text-sm font-semibold text-ink">
              {monthNames[currentMonth]} {currentYear}
            </span>
            <button
              onClick={() => {
                if (currentMonth === 11) {
                  setCurrentMonth(0);
                  setCurrentYear((y) => y + 1);
                } else {
                  setCurrentMonth((m) => m + 1);
                }
              }}
              className="btn btn-secondary h-8 w-8 p-0"
              aria-label="Следующий месяц"
            >
              <Icon name="chevron-down" size={16} className="-rotate-90" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-border bg-soft p-1 text-xs">
              {(["Все", "Instagram", "TikTok"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPlatformFilter(p)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                    platformFilter === p ? "bg-white text-ink shadow-xs" : "text-muted hover:text-ink"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-muted">Статус:</span>
              <select
                className="rounded-xl border border-border bg-white px-2.5 py-1 text-xs text-ink"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="Все">Все статусы</option>
                {allStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Сводка по пайплайну */}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-4 sm:grid-cols-5">
          {allStatuses.map((st) => {
            const count = items.filter((i) => i.status === st).length;
            const col = statusColors[st];
            return (
              <div
                key={st}
                onClick={() => setStatusFilter(statusFilter === st ? "Все" : st)}
                className={`cursor-pointer rounded-xl border p-2.5 transition-all ${
                  statusFilter === st ? "ring-2 ring-accent" : "hover:border-[#c2cac0]"
                } ${col.bg} ${col.border}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-semibold ${col.text}`}>{st}</span>
                  <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${col.text}`}>{count}</span>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Календарная сетка */}
      <Panel className="overflow-hidden p-0">
        <div className="grid grid-cols-7 border-b border-border bg-soft/60 text-center text-[11px] font-bold uppercase tracking-wider text-muted">
          {daysOfWeek.map((d) => (
            <div key={d} className="py-2.5">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-border">
          {calendarGrid.map((cell, idx) => {
            const dayItems = filteredItems.filter((i) => i.date === cell.dateStr);
            const isToday = cell.dateStr === "2026-10-30";

            return (
              <div
                key={idx}
                className={`min-h-[110px] p-2 transition-colors sm:min-h-[135px] ${
                  cell.isCurrentMonth ? "bg-white" : "bg-canvas/50 text-muted"
                } ${isToday ? "bg-accent/5 ring-1 ring-accent inset-0" : ""}`}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday ? "bg-accent text-white" : cell.isCurrentMonth ? "text-ink" : "text-muted"
                    }`}
                  >
                    {cell.day}
                  </span>
                  {cell.isCurrentMonth && (
                    <button
                      onClick={() => {
                        setFormDate(cell.dateStr);
                        setCreateOpen(true);
                      }}
                      className="rounded p-0.5 text-muted opacity-0 hover:bg-soft hover:text-ink hover:opacity-100 group-hover:opacity-100 sm:opacity-40"
                      title="Добавить ролик на этот день"
                    >
                      <Icon name="plus" size={13} />
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {dayItems.map((item) => {
                    const col = statusColors[item.status];
                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className={`cursor-pointer rounded-lg border p-1.5 text-[11px] transition-all hover:scale-[1.01] hover:shadow-xs ${col.bg} ${col.border}`}
                      >
                        <div className="flex items-center gap-1">
                          <PlatformBadge platform={item.platform} compact />
                          <span className={`truncate font-semibold ${col.text}`}>{item.title}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[9px] text-muted">
                          <span>{item.time || item.status}</span>
                          <span>{item.assignee.split(" ")[0]}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Модалка подробностей и согласования */}
      {selectedItem && (
        <Modal
          open={Boolean(selectedItem)}
          onClose={() => setSelectedItem(null)}
          title={selectedItem.title}
          description={`Запланировано на ${selectedItem.date} в ${selectedItem.time || "12:00"}`}
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
              <PlatformBadge platform={selectedItem.platform} />
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  statusColors[selectedItem.status].bg
                } ${statusColors[selectedItem.status].text} ${statusColors[selectedItem.status].border}`}
              >
                {selectedItem.status}
              </span>
              {selectedItem.approvedBy && (
                <span className="flex items-center gap-1 rounded bg-[#edf6f2] px-2 py-0.5 text-[10px] font-semibold text-[#2e7456]">
                  <Icon name="check" size={12} />
                  Согласовано: {selectedItem.approvedBy}
                </span>
              )}
            </div>

            {selectedItem.description && (
              <div>
                <p className="text-[11px] font-semibold uppercase text-muted">Описание и тезисы</p>
                <p className="mt-1 text-xs leading-relaxed text-ink">{selectedItem.description}</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl bg-canvas p-3">
                <span className="text-[10px] text-muted">Ответственный</span>
                <p className="mt-1 font-semibold text-ink">{selectedItem.assignee}</p>
              </div>
              <div className="rounded-xl bg-canvas p-3">
                <span className="text-[10px] text-muted">Теги</span>
                <p className="mt-1 font-semibold text-ink">
                  {selectedItem.tags.length ? selectedItem.tags.join(" ") : "—"}
                </p>
              </div>
            </div>

            {/* Изменение статуса пайплайна */}
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase text-muted">Сменить статус публикации</p>
              <div className="flex flex-wrap gap-1.5">
                {allStatuses.map((st) => (
                  <button
                    key={st}
                    disabled={draftState(selectedItem) === false && (st === "Согласовано" || st === "Опубликовано")}
                    onClick={() => handleStatusChange(selectedItem, st)}
                    className={`btn text-xs ${
                      selectedItem.status === st
                        ? "btn-primary"
                        : "btn-secondary"
                    }`}
                  >
                    {st === "Согласовано" && <Icon name="check" size={14} />}
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="cal-draft" className="mb-2 block text-[11px] font-semibold uppercase text-muted">Черновик из AI-студии</label>
              <select id="cal-draft" className="input" value={selectedItem.draftId && drafts.some((draft) => draft.id === selectedItem.draftId) ? selectedItem.draftId : ""} onChange={(event) => linkDraft(selectedItem, event.target.value)}>
                <option value="">Без привязки</option>
                {drafts.map((draft) => <option key={draft.id} value={draft.id}>{draft.ideas[draft.selected]?.title ?? "Черновик"} · {videoStatuses[draft.id] ?? "Черновик"}</option>)}
              </select>
              {draftState(selectedItem) === false && <p className="mt-2 text-[11px] leading-5 text-muted">Пока черновик не утверждён в видеостудии, статусы «Согласовано» и «Опубликовано» недоступны.</p>}
              {draftState(selectedItem) === true && <p className="mt-2 text-[11px] leading-5 text-muted">Черновик утверждён в видеостудии — статус «Согласовано» выставлен автоматически.</p>}
            </div>

            {/* Быстрые действия: заметки команды и удаление */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <button
                onClick={() => setNotesTarget({ id: selectedItem.id, title: selectedItem.title })}
                className="btn btn-secondary text-xs"
              >
                <Icon name="message" size={15} />
                Заметки команды к ролику
              </button>
              <button
                onClick={() => handleDelete(selectedItem.id)}
                className="btn btn-ghost text-xs text-red-600 hover:bg-red-50"
              >
                <Icon name="trash" size={15} />
                Удалить из плана
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Модалка создания публикации */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Запланировать ролик в календарь"
        description="Добавьте новую идею или готовый сценарий в производственный план."
      >
        <div className="space-y-4">
          <div>
            <label className="field-label" htmlFor="cal-title">
              Название ролика / темы *
            </label>
            <input
              id="cal-title"
              className="input"
              placeholder="Например: Как взбить молоко во френч-прессе"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label" htmlFor="cal-date">
                Дата *
              </label>
              <input
                id="cal-date"
                type="date"
                className="input"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="cal-time">
                Время публикации
              </label>
              <input
                id="cal-time"
                type="time"
                className="input"
                value={formTime}
                onChange={(e) => setFormTime(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label" htmlFor="cal-platform">
                Платформа
              </label>
              <select
                id="cal-platform"
                className="input"
                value={formPlatform}
                onChange={(e) => setFormPlatform(e.target.value as "TikTok" | "Instagram")}
              >
                <option value="Instagram">Instagram (Reels)</option>
                <option value="TikTok">TikTok</option>
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="cal-status">
                Статус
              </label>
              <select
                id="cal-status"
                className="input"
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as ContentStatus)}
              >
                {allStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="cal-assignee">
              Ответственный
            </label>
            <select
              id="cal-assignee"
              className="input"
              value={formAssignee}
              onChange={(e) => setFormAssignee(e.target.value)}
            >
              {demoMembers.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="field-label" htmlFor="cal-desc">
              Описание / сценарий / тезисы
            </label>
            <textarea
              id="cal-desc"
              rows={3}
              className="input resize-none"
              placeholder="Краткий план съёмки, ключевые кадры и хук..."
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
            />
          </div>

          <div>
            <label className="field-label" htmlFor="cal-tags">
              Хештеги (через запятую)
            </label>
            <input
              id="cal-tags"
              className="input"
              placeholder="#slowcoffee, #новинка, #бариста"
              value={formTags}
              onChange={(e) => setFormTags(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <button onClick={() => setCreateOpen(false)} className="btn btn-secondary text-xs">
              Отмена
            </button>
            <button onClick={handleCreate} disabled={!formTitle.trim()} className="btn btn-primary text-xs">
              <Icon name="check" size={15} />
              Сохранить в календарь
            </button>
          </div>
        </div>
      </Modal>

      {/* Модалка заметок команды */}
      {notesTarget && (
        <TeamNotesModal
          open={Boolean(notesTarget)}
          onClose={() => setNotesTarget(null)}
          targetId={notesTarget.id}
          targetTitle={notesTarget.title}
          toast={toast}
        />
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Icon, Modal } from "./ui";
import { useAuth } from "./auth-context";
import { initialTeamNotes, type TeamNote } from "@/lib/team-notes";
import { useActivityLog, useWorkspaceAccess, useWorkspaceState } from "@/components/workspace-context";

export function TeamNotesModal({
  open,
  onClose,
  targetId,
  targetTitle,
  toast,
}: {
  open: boolean;
  onClose: () => void;
  targetId: string;
  targetTitle: string;
  toast?: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [notes, setNotes] = useWorkspaceState<TeamNote[]>("team-notes", initialTeamNotes);
  const { log } = useActivityLog(false);
  const { roleLabel, canWrite } = useWorkspaceAccess();
  const [text, setText] = useState("");

  const itemNotes = notes.filter((n) => n.targetId === targetId);

  function handleAdd() {
    if (!text.trim()) return;
    const authorName = user?.name || "Айдана Серикова";
    const authorRole = roleLabel;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 5);

    const newNote: TeamNote = {
      id: `note-${Date.now()}`,
      targetId,
      targetTitle,
      author: authorName,
      authorRole,
      createdAt: `${dateStr} ${timeStr}`,
      text: text.trim(),
    };

    setNotes((prev) => [newNote, ...prev]);

    void log({
      action: "note_added",
      title: `Заметка к «${targetTitle}»`,
      details: text.trim().slice(0, 80) + (text.length > 80 ? "…" : ""),
      targetLink: "/dashboard",
    });

    setText("");
    toast?.("Заметка сохранена в обсуждение команды");
  }

  function handleDelete(id: string) {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    toast?.("Заметка удалена");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Заметки команды"
      description={`Обсуждение и комментарии к «${targetTitle}»`}
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <input
            className="input flex-1"
            placeholder={canWrite("team-notes") ? "Напишите комментарий для команды…" : "Наблюдатель может только читать заметки"}
            disabled={!canWrite("team-notes")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleAdd();
              }
            }}
          />
          <button onClick={handleAdd} disabled={!text.trim() || !canWrite("team-notes")} className="btn btn-primary shrink-0">
            <Icon name="send" size={16} />
            Отправить
          </button>
        </div>

        <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1 scrollbar-soft">
          {itemNotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted">
              Пока нет заметок к этому материалу. Оставьте первую мысль или задачу для коллег.
            </div>
          ) : (
            itemNotes.map((note) => (
              <div key={note.id} className="rounded-xl border border-border bg-canvas p-3.5 text-xs">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-soft text-xs font-bold text-ink">
                      {note.author.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="font-semibold text-ink">{note.author}</span>
                    <span className="rounded bg-soft px-1.5 py-0.5 text-[11px] text-muted">{note.authorRole}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted">{note.createdAt}</span>
                    {canWrite("team-notes") && (note.author === user?.name || roleLabel === "Владелец") && <button
                      onClick={() => handleDelete(note.id)}
                      className="text-muted hover:text-accent"
                      title="Удалить заметку"
                    >
                      <Icon name="trash" size={13} />
                    </button>}
                  </div>
                </div>
                <p className="whitespace-pre-line leading-relaxed text-ink">{note.text}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}

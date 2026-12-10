"use client";

import Link from "next/link";
import { Icon, Modal } from "./ui";
import { useActivityLog } from "./workspace-context";

export function ActivityLogModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { entries: activities, loading } = useActivityLog(open);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Журнал действий команды"
      description="История правок, согласований контента, заметок и генераций в пространстве."
    >
      <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1 scrollbar-soft">
        {loading ? (
          <p role="status" className="py-8 text-center text-xs text-muted">Загружаем журнал…</p>
        ) : activities.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted">Журнал действий пуст.</p>
        ) : (
          activities.map((act) => (
            <div key={act.id} className="flex items-start gap-3 rounded-xl border border-border bg-canvas p-3.5 text-xs">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-soft text-accent">
                <Icon
                  name={
                    act.action === "calendar_approved" || act.action === "content_status"
                      ? "check"
                      : act.action === "note_added"
                        ? "message"
                        : act.action === "script_generated"
                          ? "sparkles"
                          : act.action === "report_exported"
                            ? "download"
                            : "clock"
                  }
                  size={16}
                />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <p className="font-semibold text-ink">{act.title}</p>
                  <span className="text-xs text-muted">
                    {act.date} в {act.time}
                  </span>
                </div>
                {act.details && <p className="mt-1 text-xs leading-relaxed text-muted">{act.details}</p>}
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs">
                  <span className="text-muted">
                    {act.author} · <span className="font-medium text-ink">{act.authorRole}</span>
                  </span>
                  {act.targetLink && (
                    <Link
                      href={act.targetLink}
                      onClick={onClose}
                      className="font-semibold text-accent hover:underline"
                    >
                      Перейти →
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}

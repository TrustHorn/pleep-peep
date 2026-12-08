"use client";

import Link from "next/link";
import { EmptyState, Panel } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <Panel className="mx-auto mt-10 max-w-xl p-8">
    <EmptyState title="Что-то пошло не так" description="Раздел не смог загрузиться. Данные не потеряны: попробуйте ещё раз или вернитесь к обзору.">
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-primary" onClick={reset}>Повторить</button>
        <Link href="/dashboard" className="btn btn-secondary">К обзору</Link>
      </div>
      {error.digest && <p className="mt-4 text-xs text-muted">Код ошибки: {error.digest}</p>}
    </EmptyState>
  </Panel>;
}

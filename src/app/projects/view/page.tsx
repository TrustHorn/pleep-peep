"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ProjectDetail } from "@/components/project-detail";

function ProjectFromQuery() {
  const id = useSearchParams().get("id") ?? "";
  return <ProjectDetail id={id}/>;
}

/** Страница проекта, созданного в приложении: сайт статический, поэтому id передаётся в адресе. */
export default function ProjectViewPage() {
  return <Suspense fallback={<p role="status" className="py-20 text-center text-xs text-muted">Открываем проект…</p>}><ProjectFromQuery/></Suspense>;
}

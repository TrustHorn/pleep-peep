"use client";

import { SharedTeam, PermissionMatrix } from "@/components/team-workspace";
import { useWorkspaceAccess } from "@/components/workspace-context";
import { PageHeading } from "@/components/ui";

export default function TeamPage() {
  const { mode, setupError } = useWorkspaceAccess();
  if (mode === "shared") return <SharedTeam/>;
  return <>
    <PageHeading eyebrow="СОВМЕСТНАЯ РАБОТА" title="Команда" description="Участники рабочего пространства и права доступа по ролям."/>
    <p role="alert" className="rounded-2xl border border-warning/30 bg-warning-soft p-4 text-xs leading-6 text-warning">{setupError || "Командные пространства недоступны: база данных ещё не готова. Обратитесь к администратору."}</p>
    <PermissionMatrix/>
  </>;
}

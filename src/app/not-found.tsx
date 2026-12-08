import Link from "next/link";
import { EmptyState, Panel } from "@/components/ui";

export default function NotFound() {
  return <Panel className="mx-auto mt-10 max-w-xl p-8">
    <EmptyState title="Страница не найдена" description="Возможно, ссылка устарела или раздел был переименован.">
      <Link href="/dashboard" className="btn btn-primary mt-4">К обзору проекта</Link>
    </EmptyState>
  </Panel>;
}

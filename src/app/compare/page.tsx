"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { useCompetitorAccounts } from "@/components/competitor-context";
import { compactNumber, percent, downloadText } from "@/lib/demo-data";
import { useWorkspace } from "@/components/app-shell";

export default function ComparePage() {
  const [accounts] = useCompetitorAccounts();
  const { toast } = useWorkspace();

  const [accIdA, setAccIdA] = useState<string>(accounts[0]?.id || "1");
  const [accIdB, setAccIdB] = useState<string>(accounts[1]?.id || "2");

  const accountA = useMemo(() => accounts.find((a) => a.id === accIdA) || accounts[0], [accounts, accIdA]);
  const accountB = useMemo(() => accounts.find((a) => a.id === accIdB) || accounts[1] || accounts[0], [accounts, accIdB]);

  // Расчёт ER
  const erA = useMemo(() => {
    if (!accountA.views || !accountA.interactions) return 0;
    return ((accountA.interactions / accountA.views) * 100);
  }, [accountA]);

  const erB = useMemo(() => {
    if (!accountB.views || !accountB.interactions) return 0;
    return ((accountB.interactions / accountB.views) * 100);
  }, [accountB]);

  const avgViewsA = useMemo(() => {
    if (!accountA.views || !accountA.videos) return 0;
    return Math.round(accountA.views / accountA.videos);
  }, [accountA]);

  const avgViewsB = useMemo(() => {
    if (!accountB.views || !accountB.videos) return 0;
    return Math.round(accountB.views / accountB.videos);
  }, [accountB]);

  function exportCompareTxt() {
    let t = `СРАВНИТЕЛЬНЫЙ АНАЛИЗ АККАУНТОВ: ${accountA.name} VS ${accountB.name}\n`;
    t += `Дата: ${new Date().toLocaleDateString("ru-RU")}\n\n`;

    t += `--- ${accountA.name} (@${accountA.handle}) [${accountA.platform}] ---\n`;
    t += `Подписчики: ${compactNumber(accountA.followers)}\n`;
    t += `Просмотры: ${compactNumber(accountA.views)}\n`;
    t += `Взаимодействия: ${compactNumber(accountA.interactions)}\n`;
    t += `ER (вовлечённость): ${percent(erA)}\n`;
    t += `Средние просмотры на ролик: ${compactNumber(avgViewsA)}\n`;
    t += `Прирост: +${accountA.growth}%\n\n`;

    t += `--- ${accountB.name} (@${accountB.handle}) [${accountB.platform}] ---\n`;
    t += `Подписчики: ${compactNumber(accountB.followers)}\n`;
    t += `Просмотры: ${compactNumber(accountB.views)}\n`;
    t += `Взаимодействия: ${compactNumber(accountB.interactions)}\n`;
    t += `ER (вовлечённость): ${percent(erB)}\n`;
    t += `Средние просмотры на ролик: ${compactNumber(avgViewsB)}\n`;
    t += `Прирост: +${accountB.growth}%\n\n`;

    t += `ВЫВОДЫ:\n`;
    if ((accountA.followers || 0) > (accountB.followers || 0)) {
      t += `• По размеру аудитории лидирует ${accountA.name}.\n`;
    } else {
      t += `• По размеру аудитории лидирует ${accountB.name}.\n`;
    }
    if (erA > erB) {
      t += `• По уровню вовлечённости (ER) опережает ${accountA.name} (${percent(erA)} против ${percent(erB)}).\n`;
    } else {
      t += `• По уровню вовлечённости (ER) опережает ${accountB.name} (${percent(erB)} против ${percent(erA)}).\n`;
    }
    downloadText(`compare-${accountA.handle}-vs-${accountB.handle}.txt`, t);
    toast("Сравнительный отчёт скачан в TXT");
  }

  const comparisonRows = [
    {
      label: "Подписчики",
      valA: compactNumber(accountA.followers),
      valB: compactNumber(accountB.followers),
      rawA: accountA.followers || 0,
      rawB: accountB.followers || 0,
    },
    {
      label: "Всего просмотров",
      valA: compactNumber(accountA.views),
      valB: compactNumber(accountB.views),
      rawA: accountA.views || 0,
      rawB: accountB.views || 0,
    },
    {
      label: "Видео в выборке",
      valA: accountA.videos ? `${accountA.videos} видео` : "—",
      valB: accountB.videos ? `${accountB.videos} видео` : "—",
      rawA: accountA.videos || 0,
      rawB: accountB.videos || 0,
    },
    {
      label: "Ср. просмотры на ролик",
      valA: compactNumber(avgViewsA),
      valB: compactNumber(avgViewsB),
      rawA: avgViewsA,
      rawB: avgViewsB,
    },
    {
      label: "Взаимодействия (суммарно)",
      valA: compactNumber(accountA.interactions),
      valB: compactNumber(accountB.interactions),
      rawA: accountA.interactions || 0,
      rawB: accountB.interactions || 0,
    },
    {
      label: "Вовлечённость (ER)",
      valA: percent(erA),
      valB: percent(erB),
      rawA: erA,
      rawB: erB,
    },
    {
      label: "Темп прироста",
      valA: accountA.growth ? `+${accountA.growth}%` : "—",
      valB: accountB.growth ? `+${accountB.growth}%` : "—",
      rawA: accountA.growth || 0,
      rawB: accountB.growth || 0,
    },
  ];

  return (
    <div className="space-y-7">
      <PageHeading
        eyebrow="Конкурентный анализ"
        title="Сравнение двух аккаунтов"
        description="Сопоставление метрик, аудитории, вовлечённости и тем публикаций между двумя конкурентами бок о бок."
      >
        <button onClick={exportCompareTxt} className="btn btn-secondary text-xs">
          <Icon name="download" size={15} />
          Экспорт сравнения (TXT)
        </button>
      </PageHeading>

      {/* Селекторы двух аккаунтов */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Panel className="p-5">
          <label className="field-label" htmlFor="select-acc-a">
            Первый аккаунт (А)
          </label>
          <select
            id="select-acc-a"
            className="input font-semibold"
            value={accIdA}
            onChange={(e) => setAccIdA(e.target.value)}
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} disabled={acc.id === accIdB}>
                {acc.name} (@{acc.handle}) — {acc.platform}
              </option>
            ))}
          </select>

          <div className="mt-4 flex items-center gap-3 rounded-2xl bg-canvas p-3.5">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-bold uppercase ${accountA.color}`}>
              {accountA.initials}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate font-semibold text-ink">{accountA.name}</p>
                <PlatformBadge platform={accountA.platform} compact />
              </div>
              <p className="text-xs text-muted">@{accountA.handle} · {accountA.category}</p>
            </div>
          </div>
        </Panel>

        <Panel className="p-5">
          <label className="field-label" htmlFor="select-acc-b">
            Второй аккаунт (Б)
          </label>
          <select
            id="select-acc-b"
            className="input font-semibold"
            value={accIdB}
            onChange={(e) => setAccIdB(e.target.value)}
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} disabled={acc.id === accIdA}>
                {acc.name} (@{acc.handle}) — {acc.platform}
              </option>
            ))}
          </select>

          <div className="mt-4 flex items-center gap-3 rounded-2xl bg-canvas p-3.5">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-bold uppercase ${accountB.color}`}>
              {accountB.initials}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate font-semibold text-ink">{accountB.name}</p>
                <PlatformBadge platform={accountB.platform} compact />
              </div>
              <p className="text-xs text-muted">@{accountB.handle} · {accountB.category}</p>
            </div>
          </div>
        </Panel>
      </div>

      {/* Таблица сравнения показателей */}
      <Panel className="overflow-hidden p-0">
        <div className="border-b border-border bg-soft/50 p-4 sm:p-5">
          <h2 className="text-base font-semibold">Сравнительная таблица показателей</h2>
          <p className="mt-1 text-xs text-muted">
            Зелёный индикатор выделяет аккаунт с более высоким значением показателя в текущей выборке.
          </p>
        </div>

        <div className="divide-y divide-border">
          {comparisonRows.map((row) => {
            const aWins = row.rawA > row.rawB;
            const bWins = row.rawB > row.rawA;

            return (
              <div
                key={row.label}
                className="grid grid-cols-1 items-center gap-2 p-3.5 sm:grid-cols-3 sm:gap-4 sm:p-4 hover:bg-soft/30 transition-colors"
              >
                <div className="text-xs font-medium text-muted">{row.label}</div>

                <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                  <span className="text-xs font-semibold text-ink sm:text-sm">{row.valA}</span>
                  {aWins && (
                    <span className="rounded-full bg-[#edf6f2] px-2 py-0.5 text-[10px] font-bold text-[#2e7456]">
                      Лидер
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                  <span className="text-xs font-semibold text-ink sm:text-sm">{row.valB}</span>
                  {bWins && (
                    <span className="rounded-full bg-[#edf6f2] px-2 py-0.5 text-[10px] font-bold text-[#2e7456]">
                      Лидер
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Выводы и рекомендации AI */}
      <Panel className="p-5 sm:p-6 bg-gradient-to-br from-white to-[#fbf8f3] dark:from-[#1d221c] dark:to-[#222920]">
        <div className="flex items-center gap-2 text-accent">
          <Icon name="sparkles" size={20} />
          <h3 className="font-semibold text-ink">Аналитическое заключение по паре</h3>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 text-xs leading-relaxed text-muted sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-canvas p-4">
            <p className="font-semibold text-ink mb-1">Сильные стороны {accountA.name}</p>
            <p>
              {erA > erB
                ? `Высокая отдача на просмотр (ER ${percent(erA)}). Аудитория активнее оставляет комментарии и сохраняет видео.`
                : `Широкий охват аудитории (${compactNumber(accountA.views)} просмотров) и стабильная регулярность публикаций.`}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-canvas p-4">
            <p className="font-semibold text-ink mb-1">Сильные стороны {accountB.name}</p>
            <p>
              {erB > erA
                ? `Высокая вовлечённость (ER ${percent(erB)}). Формат роликов вызывает больше откликов у зрителей.`
                : `Сильный темп прироста подписчиков (+${accountB.growth}%) за счет вирусных коротких форматов.`}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <span className="text-xs text-muted">Хотите сгенерировать контент на основе лучших форматов?</span>
          <Link href="/ai-studio" className="btn btn-primary text-xs">
            <Icon name="sparkles" size={15} />
            Перейти в AI-студию
          </Link>
        </div>
      </Panel>
    </div>
  );
}

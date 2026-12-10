"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, PageHeading, Panel, PlatformBadge, Modal } from "@/components/ui";
import { useUserState } from "@/components/auth-context";
import { useWorkspace } from "@/components/app-shell";
import { initialInspirations, type InspirationCard, type InspirationReference } from "@/lib/inspiration-data";
import { compactNumber, downloadText, normalizeTags } from "@/lib/data";
import { usePosts, useCompetitorAccounts } from "@/components/competitor-context";
import { TeamNotesModal } from "@/components/team-notes-modal";
import { useWorkspaceAccess, useWorkspaceState } from "@/components/workspace-context";
import { deniedReason } from "@/lib/permissions";

const categories = ["Все", "Рецепты и лайфхаки", "Закулисье и люди", "Хуки и мифы", "Эстетика и атмосфера"] as const;

export default function InspirationPage() {
  const router = useRouter();
  const { toast } = useWorkspace();
  const access = useWorkspaceAccess();
  const [cards, setCards] = useWorkspaceState<InspirationCard[]>("inspiration-cards", initialInspirations);
  const [, setAiReference] = useUserState<InspirationReference | null>("inspiration-reference", null);

  const [activeCategory, setActiveCategory] = useState<string>("Все");
  const [searchQuery, setSearchQuery] = useState("");
  const [notesTarget, setNotesTarget] = useState<{ id: string; title: string } | null>(null);

  // Модалка добавления
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [hook, setHook] = useState("");
  const [account, setAccount] = useState("");
  const [fromPost, setFromPost] = useState("");
  const [posts] = usePosts();
  const [accountsList] = useCompetitorAccounts();
  const [platform, setPlatform] = useState<"TikTok" | "Instagram">("TikTok");
  const [category, setCategory] = useState<InspirationCard["category"]>("Рецепты и лайфхаки");
  const [whyItWorked, setWhyItWorked] = useState("");
  const [tags, setTags] = useState("");

  const filtered = useMemo(() => {
    return cards.filter((c) => {
      if (activeCategory !== "Все" && c.category !== activeCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inTitle = c.title.toLowerCase().includes(q);
        const inHook = c.hook.toLowerCase().includes(q);
        const inTags = c.tags.some((t) => t.toLowerCase().includes(q));
        if (!inTitle && !inHook && !inTags) return false;
      }
      return true;
    });
  }, [cards, activeCategory, searchQuery]);

  function handleSendToAiStudio(item: InspirationCard) {
    setAiReference({ topic: item.suggestedTopic, hook: item.hook, whyItWorked: item.whyItWorked, tags: item.tags });
    toast(`Референс «${item.title}» перенесён в AI-студию`);
    router.push("/ai-studio");
  }

  function handleAdd() {
    if (!title.trim() || !hook.trim()) return;
    const sourcePost = posts.find((post) => post.id === fromPost);
    const newCard: InspirationCard = {
      id: `insp-${Date.now()}`,
      title: title.trim(),
      hook: hook.trim(),
      account: account.trim(),
      platform,
      views: sourcePost?.views ?? null,
      likes: sourcePost?.likes ?? null,
      saves: sourcePost?.saves ?? null,
      url: sourcePost?.url ?? "",
      category,
      whyItWorked: whyItWorked.trim(),
      keyInsight: "",
      suggestedTopic: title.trim(),
      sampleScript: "",
      tags: normalizeTags(tags),
    };

    setCards((prev) => [newCard, ...prev]);
    setCreateOpen(false);
    setTitle("");
    setHook("");
    setWhyItWorked("");
    setFromPost("");
    toast("Референс добавлен на доску вдохновения");
  }

  function exportTxt() {
    let t = `ДОСКА ВДОХНОВЕНИЯ И РЕФЕРЕНСЫ — PLEEP-PEEP\n`;
    t += `Экспортировано: ${new Date().toLocaleDateString("ru-RU")}\n\n`;

    filtered.forEach((c) => {
      t += `[${c.category}] ${c.title} (@${c.account} · ${c.platform})\n`;
      t += `Хук: ${c.hook}\n`;
      t += `Просмотры: ${compactNumber(c.views)} | Лайки: ${compactNumber(c.likes)} | Сохранения: ${compactNumber(c.saves)}\n`;
      t += `Что сработало: ${c.whyItWorked}\n`;
      if (c.keyInsight) t += `Инсайт: ${c.keyInsight}\n`;
      t += `Теги: ${c.tags.join(" ")}\n`;
      t += `--------------------------------------------------\n`;
    });

    downloadText("inspiration-board.txt", t);
    toast("Доска вдохновения экспортирована в TXT");
  }

  return (
    <div className="space-y-7">
      <PageHeading
        eyebrow="Банк идей и трендов"
        title="Доска вдохновения"
        description="Коллекция вирусных референсов конкурентов, разбор механик («что сработало») и прямая отправка в AI-студию."
      >
        <button onClick={exportTxt} className="btn btn-secondary text-xs" disabled={!access.can("exportReports")} title={deniedReason(access.role, "exportReports")}>
          <Icon name="download" size={15} />
          Экспорт идей (TXT)
        </button>
        <button onClick={() => setCreateOpen(true)} className="btn btn-primary text-xs">
          <Icon name="plus" size={16} />
          Добавить референс
        </button>
      </PageHeading>

      {/* Панель поиска и фильтров */}
      <Panel className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeCategory === cat ? "bg-ink text-white" : "bg-soft text-muted hover:bg-[#e4e8dc] hover:text-ink"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Icon name="search" size={15} className="absolute left-3 top-2.5 text-muted" />
            <input
              className="input py-2 pl-9 pr-3 text-xs"
              placeholder="Поиск по хукам и тегам…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </Panel>

      {/* Сетка карточек вдохновения */}
      {filtered.length === 0 ? (
        <Panel className="p-12 text-center text-xs text-muted">
          {cards.length ? "Нет референсов по заданным фильтрам. Попробуйте сбросить категорию." : "Доска пока пустая. Сохраняйте сюда ролики, которые зацепили: свои лучшие публикации или находки у конкурентов — с объяснением, почему они сработали."}
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <Panel key={item.id} className="flex flex-col justify-between p-5 transition-all hover:border-[#bdc5b8]">
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-semibold text-muted">
                    {item.category}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <PlatformBadge platform={item.platform} compact />
                    <span className="text-xs text-muted">@{item.account}</span>
                  </div>
                </div>

                <h3 className="text-base font-semibold text-ink">{item.title}</h3>

                {/* Хук ролика */}
                <div className="my-3 rounded-xl border border-accent/20 bg-[#fdf5f2] p-3 text-xs text-[#8c4c36] dark:bg-[#2b1f1a] dark:text-[#f3a48e]">
                  <span className="text-xs font-bold uppercase tracking-wider opacity-75">Хук ролика:</span>
                  <p className="mt-0.5 font-medium italic">{item.hook}</p>
                </div>

                {/* Что сработало */}
                <div className="space-y-2 text-xs text-muted">
                  <div>
                    <span className="font-semibold text-ink">Что сработало: </span>
                    <span>{item.whyItWorked}</span>
                  </div>
                  {item.keyInsight && <div>
                    <span className="font-semibold text-ink">Инсайт: </span>
                    <span>{item.keyInsight}</span>
                  </div>}
                </div>

                {/* Показатели */}
                <div className="mt-4 flex items-center gap-4 border-t border-border pt-3 text-xs text-muted">
                  <span className="flex items-center gap-1">
                    <Icon name="eye" size={13} />
                    {compactNumber(item.views)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Icon name="heart" size={13} />
                    {compactNumber(item.likes)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Icon name="bookmark" size={13} />
                    {compactNumber(item.saves)}
                  </span>
                </div>

                {/* Теги */}
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {item.tags.map((t) => (
                    <span key={t} className="rounded bg-soft px-1.5 py-0.5 text-xs text-muted">
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              {/* Действия */}
              <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-3.5">
                <button
                  onClick={() => setNotesTarget({ id: item.id, title: item.title })}
                  className="btn btn-secondary text-xs py-1.5 px-3"
                  title="Обсудить с командой"
                >
                  <Icon name="message" size={14} />
                  Заметка
                </button>

                <button
                  onClick={() => handleSendToAiStudio(item)}
                  className="btn btn-primary text-xs py-1.5 px-3"
                >
                  <Icon name="sparkles" size={14} />
                  В AI-студию →
                </button>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {/* Модалка добавления референса */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Добавить референс на доску"
        description="Сохраните удачный пример конкурента, зафиксируйте механику и используйте в новых сценариях."
      >
        <div className="space-y-4">
          {posts.length > 0 && <div>
            <label className="field-label" htmlFor="insp-from">Взять из публикаций (необязательно)</label>
            <select id="insp-from" className="input" value={fromPost} onChange={(e) => {
              const post = posts.find((item) => item.id === e.target.value);
              setFromPost(e.target.value);
              if (!post) return;
              const owner = accountsList.find((item) => item.id === post.accountId);
              setTitle(post.title); setTags(post.tags.join(" "));
              if (owner) { setAccount(owner.handle); setPlatform(owner.platform); }
            }}>
              <option value="">Ввести вручную</option>
              {[...posts].sort((x, y) => (y.views ?? -1) - (x.views ?? -1)).slice(0, 100).map((post) => <option key={post.id} value={post.id}>{post.title.slice(0, 60)} · {compactNumber(post.views)} просм.</option>)}
            </select>
            <p className="mt-1.5 text-xs text-muted">Показатели подставятся из публикации. Без неё карточка сохранится без цифр.</p>
          </div>}
          <div>
            <label className="field-label" htmlFor="insp-title">
              Название формата / темы *
            </label>
            <input
              id="insp-title"
              className="input"
              placeholder="Например: Звуки утреннего приготовления кофе (ASMR)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label className="field-label" htmlFor="insp-hook">
              Вводный хук (первые 2 секунды) *
            </label>
            <input
              id="insp-hook"
              className="input"
              placeholder="«Не заказывай кофе, пока не узнаешь это…»"
              value={hook}
              onChange={(e) => setHook(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label" htmlFor="insp-cat">
                Категория
              </label>
              <select
                id="insp-cat"
                className="input"
                value={category}
                onChange={(e) => setCategory(e.target.value as InspirationCard["category"])}
              >
                <option value="Рецепты и лайфхаки">Рецепты и лайфхаки</option>
                <option value="Закулисье и люди">Закулисье и люди</option>
                <option value="Хуки и мифы">Хуки и мифы</option>
                <option value="Эстетика и атмосфера">Эстетика и атмосфера</option>
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="insp-platform">
                Платформа
              </label>
              <select
                id="insp-platform"
                className="input"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as "TikTok" | "Instagram")}
              >
                <option value="TikTok">TikTok</option>
                <option value="Instagram">Instagram</option>
              </select>
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="insp-account">
              Аккаунт автора
            </label>
            <input
              id="insp-account"
              className="input"
              placeholder="account"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
            />
          </div>

          <div>
            <label className="field-label" htmlFor="insp-why">
              Что сработало (разбор механики)
            </label>
            <textarea
              id="insp-why"
              rows={2}
              className="input resize-none"
              placeholder="Почему ролик набрал просмотры: ракурс, динамика, звук..."
              value={whyItWorked}
              onChange={(e) => setWhyItWorked(e.target.value)}
            />
          </div>

          <div>
            <label className="field-label" htmlFor="insp-tags">
              Теги (через запятую)
            </label>
            <input
              id="insp-tags"
              className="input"
              placeholder="#slowmorning, #coffeetime, #рецепт"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <button onClick={() => setCreateOpen(false)} className="btn btn-secondary text-xs">
              Отмена
            </button>
            <button onClick={handleAdd} disabled={!title.trim() || !hook.trim() || !access.canWrite("inspiration-cards")} className="btn btn-primary text-xs">
              <Icon name="check" size={15} />
              Сохранить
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

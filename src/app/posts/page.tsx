"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/app-shell";
import { useComments, useCompetitorAccounts, usePosts } from "@/components/competitor-context";
import { useActivityLog, useWorkspaceAccess } from "@/components/workspace-context";
import { EmptyState, Icon, Modal, PageHeading, Panel, PlatformBadge } from "@/components/ui";
import { compactNumber, downloadText, isSafeUrl, normalizeHandle, normalizeTags, nowIso, percent, uid, type Account, type Post } from "@/lib/data";
import { engagementRate, formatDate, formatDateRange, inRange, todayIso } from "@/lib/analytics";
import { csvTemplate, importPosts, parseCommentLines, parseCount, parseDuration, type ImportResult } from "@/lib/csv";
import { deniedReason } from "@/lib/permissions";

type Draft = { accountId: string; url: string; title: string; date: string; views: string; likes: string; comments: string; shares: string; saves: string; duration: string; tags: string; topic: string };
const emptyDraft = (accountId = ""): Draft => ({ accountId, url: "", title: "", date: todayIso(), views: "", likes: "", comments: "", shares: "", saves: "", duration: "", tags: "", topic: "" });
const fromPost = (post: Post): Draft => ({ accountId: post.accountId, url: post.url, title: post.title, date: post.date, views: post.views?.toString() ?? "", likes: String(post.likes), comments: String(post.comments), shares: String(post.shares), saves: post.saves?.toString() ?? "", duration: post.duration?.toString() ?? "", tags: post.tags.join(" "), topic: post.topic });

/** Публикации: основа всей аналитики. Вносятся вручную или загрузкой CSV. */
export default function PostsPage() {
  const { toast, dateRange } = useWorkspace();
  const access = useWorkspaceAccess();
  const { log } = useActivityLog(false);
  const [accounts, setAccounts] = useCompetitorAccounts();
  const [posts, setPosts] = usePosts();
  const [comments, setComments] = useComments();
  const [accountFilter, setAccountFilter] = useState("all");
  const [onlyPeriod, setOnlyPeriod] = useState(true);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [formError, setFormError] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [commentsFor, setCommentsFor] = useState<Post | null>(null);
  const canEdit = access.can("runAnalysis");
  const accountOf = (id: string) => accounts.find((account) => account.id === id);

  const visible = useMemo(() => {
    const base = onlyPeriod ? inRange(posts, dateRange) : posts;
    return base.filter((post) => (accountFilter === "all" || post.accountId === accountFilter) && `${post.title} ${post.tags.join(" ")} ${post.topic}`.toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [posts, onlyPeriod, dateRange, accountFilter, query]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const { draft } = editing;
    const account = accountOf(draft.accountId);
    if (!account) { setFormError("Выберите аккаунт."); return; }
    if (!draft.title.trim()) { setFormError("Укажите название или первые слова подписи."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || draft.date > todayIso()) { setFormError("Дата публикации не может быть в будущем."); return; }
    if (draft.url && !isSafeUrl(draft.url.trim())) { setFormError("Ссылка должна начинаться с https://"); return; }
    const likes = parseCount(draft.likes);
    if (likes === null) { setFormError("Укажите число лайков (можно 0)."); return; }
    const numbers = { views: parseCount(draft.views), comments: parseCount(draft.comments) ?? 0, shares: parseCount(draft.shares) ?? 0, saves: parseCount(draft.saves) };
    if (draft.views.trim() && numbers.views === null) { setFormError("Просмотры: только число, например 12500 или 12,5K."); return; }
    const post: Post = {
      id: editing.id ?? uid("post"), accountId: account.id, url: draft.url.trim(), title: draft.title.trim().slice(0, 200), date: draft.date,
      views: numbers.views, likes, comments: numbers.comments, shares: numbers.shares, saves: numbers.saves, duration: parseDuration(draft.duration),
      tags: normalizeTags(draft.tags), topic: draft.topic.trim().slice(0, 80), source: editing.id ? posts.find((item) => item.id === editing.id)?.source ?? "manual" : "manual",
      addedAt: editing.id ? posts.find((item) => item.id === editing.id)?.addedAt ?? nowIso() : nowIso(),
    };
    setPosts((previous) => editing.id ? previous.map((item) => item.id === editing.id ? post : item) : [post, ...previous]);
    if (!editing.id) void log({ action: "post_added", title: `Добавлена публикация «${post.title}»`, details: `@${account.handle}, ${formatDate(post.date)}`, targetLink: "/posts/" });
    toast(editing.id ? "Публикация обновлена" : "Публикация добавлена");
    setEditing(null); setFormError("");
  }

  function remove(post: Post) {
    setPosts((previous) => previous.filter((item) => item.id !== post.id));
    setComments((previous) => previous.filter((item) => item.postId !== post.id));
    toast("Публикация и её комментарии удалены");
  }

  function exportCsv() {
    const header = "account;platform;url;title;date;views;likes;comments;shares;saves;duration;hashtags;topic";
    const escape = (value: string) => /[;"\n]/.test(value) ? `"${value.replace(/"/g, "\"\"")}"` : value;
    const lines = visible.map((post) => { const account = accountOf(post.accountId); return [account?.handle ?? "", account?.platform ?? "", post.url, post.title, post.date, post.views ?? "", post.likes, post.comments, post.shares, post.saves ?? "", post.duration ?? "", post.tags.join(" "), post.topic].map((value) => escape(String(value))).join(";"); });
    downloadText("pleep-peep-posts.csv", [header, ...lines].join("\n"), "text/csv");
    toast("Публикации выгружены в CSV");
  }

  const draft = editing?.draft;
  const set = (patch: Partial<Draft>) => { setEditing((value) => value && { ...value, draft: { ...value.draft, ...patch } }); setFormError(""); };

  return <>
    <PageHeading eyebrow="ИСХОДНЫЕ ДАННЫЕ" title="Публикации" description="Ролики и посты, по которым строится вся аналитика. Добавляйте вручную или загружайте выгрузку статистики в CSV.">
      {posts.length > 0 && <button className="btn btn-secondary" onClick={exportCsv} disabled={!access.can("exportReports")} title={deniedReason(access.role, "exportReports")}><Icon name="download" size={16}/>CSV</button>}
      <button className="btn btn-secondary" onClick={() => setImportOpen(true)} disabled={!canEdit || !accounts.length} title={!accounts.length ? "Сначала добавьте аккаунт" : deniedReason(access.role, "runAnalysis")}><Icon name="file" size={16}/>Загрузить CSV</button>
      <button className="btn btn-primary" onClick={() => { setEditing({ id: null, draft: emptyDraft(accountFilter !== "all" ? accountFilter : accounts[0]?.id) }); setFormError(""); }} disabled={!canEdit || !accounts.length} title={!accounts.length ? "Сначала добавьте аккаунт" : deniedReason(access.role, "runAnalysis")}><Icon name="plus" size={17}/>Добавить публикацию</button>
    </PageHeading>

    {!accounts.length ? <Panel><EmptyState title="Сначала добавьте аккаунт" description="Публикации привязываются к аккаунту: вашему или конкурента. Добавьте хотя бы один, чтобы вносить данные."><Link href="/competitors/" className="btn btn-primary">К аккаунтам<Icon name="arrow-right" size={16}/></Link></EmptyState></Panel> : <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="relative min-w-48 flex-1 sm:max-w-xs"><span className="sr-only">Поиск</span><Icon name="search" size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"/><input className="input !py-2.5 !pl-9 !text-xs" placeholder="Название, хештег, тема" value={query} onChange={(event) => setQuery(event.target.value)}/></label>
        <select aria-label="Аккаунт" className="input !w-auto !py-2.5 !text-xs" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}><option value="all">Все аккаунты</option>{accounts.map((account) => <option key={account.id} value={account.id}>@{account.handle} · {account.platform}</option>)}</select>
        <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={onlyPeriod} onChange={(event) => setOnlyPeriod(event.target.checked)}/>Только за период {formatDateRange(dateRange)}</label>
        <span className="ml-auto text-xs text-muted">Показано: {visible.length} из {posts.length}</span>
      </div>
      <Panel className="overflow-hidden">{visible.length ? <div className="relative overflow-x-auto"><table className="w-full min-w-[920px] text-left text-xs">
        <thead className="bg-canvas/60 text-muted"><tr>{["Публикация", "Дата", "Просмотры", "Лайки", "Комм.", "Репосты", "Сохр.", "ER (просм.)", "Комментарии", ""].map((heading, index) => <th key={index} scope="col" className="px-4 py-3.5 font-medium">{heading || <span className="sr-only">Действия</span>}</th>)}</tr></thead>
        <tbody>{visible.map((post) => { const account = accountOf(post.accountId); const count = comments.filter((item) => item.postId === post.id).length; return <tr key={post.id} className="border-t border-border/80 align-top hover:bg-canvas/50">
          <th scope="row" className="max-w-[280px] px-4 py-3.5 font-normal"><span className="block truncate font-semibold" title={post.title}>{post.url ? <a href={post.url} target="_blank" rel="noreferrer noopener" className="hover:text-accent">{post.title}</a> : post.title}</span><span className="mt-1 flex items-center gap-2 text-muted">{account && <PlatformBadge platform={account.platform}/>}@{account?.handle ?? "удалённый аккаунт"}{post.source === "csv" && <span className="badge !py-0">CSV</span>}</span>{post.tags.length > 0 && <span className="mt-1 block truncate text-muted">{post.tags.join(" ")}</span>}</th>
          <td className="px-4 py-3.5 whitespace-nowrap">{formatDate(post.date)}</td>
          <td className="px-4 py-3.5">{compactNumber(post.views)}</td><td className="px-4 py-3.5">{compactNumber(post.likes)}</td><td className="px-4 py-3.5">{compactNumber(post.comments)}</td><td className="px-4 py-3.5">{compactNumber(post.shares)}</td><td className="px-4 py-3.5">{compactNumber(post.saves)}</td>
          <td className="px-4 py-3.5 font-semibold">{percent(engagementRate(post, "views"))}</td>
          <td className="px-4 py-3.5"><button className="btn btn-ghost !min-h-8 !px-2 !py-1 !text-xs" onClick={() => setCommentsFor(post)}><Icon name="message" size={14}/>{count || "Добавить"}</button></td>
          <td className="px-4 py-3.5 text-right whitespace-nowrap">{canEdit && <><button className="btn btn-ghost !min-h-8 !px-2 !py-1" aria-label={`Изменить «${post.title}»`} onClick={() => { setEditing({ id: post.id, draft: fromPost(post) }); setFormError(""); }}><Icon name="edit" size={14}/></button><button className="btn btn-ghost !min-h-8 !px-2 !py-1" aria-label={`Удалить «${post.title}»`} onClick={() => remove(post)}><Icon name="trash" size={14}/></button></>}</td>
        </tr>; })}</tbody></table></div>
        : <EmptyState title={posts.length ? "Ничего не найдено" : "Публикаций пока нет"} description={posts.length ? "Измените фильтры или снимите галочку периода." : "Добавьте публикацию вручную или загрузите CSV-выгрузку статистики из TikTok Studio или Meta Business Suite."}>{!posts.length && canEdit && <button className="btn btn-primary" onClick={() => setImportOpen(true)}><Icon name="file" size={16}/>Загрузить CSV</button>}</EmptyState>}
      </Panel>
      <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted"><Icon name="info" size={13} className="mt-0.5 shrink-0"/>Пустое поле — показатель недоступен (например, сохранения в TikTok), он не считается нулём. ER = (лайки + комментарии + репосты + сохранения) / просмотры × 100%.</p>
    </>}

    <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? "Изменить публикацию" : "Новая публикация"} description="Цифры берите из статистики публикации. Пустое поле — данных нет.">
      {draft && <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="field-label" htmlFor="post-account">Аккаунт</label><select id="post-account" className="input" value={draft.accountId} onChange={(event) => set({ accountId: event.target.value })}>{accounts.map((account) => <option key={account.id} value={account.id}>@{account.handle} · {account.platform}</option>)}</select></div>
          <div><label className="field-label" htmlFor="post-date">Дата публикации</label><input id="post-date" type="date" max={todayIso()} className="input" value={draft.date} onChange={(event) => set({ date: event.target.value })}/></div>
        </div>
        <div><label className="field-label" htmlFor="post-title">Название или начало подписи</label><input id="post-title" maxLength={200} className="input" value={draft.title} onChange={(event) => set({ title: event.target.value })}/></div>
        <div><label className="field-label" htmlFor="post-url">Ссылка</label><input id="post-url" type="url" className="input" placeholder="https://www.tiktok.com/@…/video/…" value={draft.url} onChange={(event) => set({ url: event.target.value })}/></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{([["views", "Просмотры"], ["likes", "Лайки *"], ["comments", "Комментарии"], ["shares", "Репосты"], ["saves", "Сохранения"], ["duration", "Длительность, с"]] as const).map(([key, label]) => <div key={key}><label className="field-label" htmlFor={`post-${key}`}>{label}</label><input id={`post-${key}`} inputMode="numeric" className="input" value={draft[key]} placeholder={key === "duration" ? "0:24" : "—"} onChange={(event) => set({ [key]: event.target.value } as Partial<Draft>)}/></div>)}</div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="field-label" htmlFor="post-tags">Хештеги</label><input id="post-tags" className="input" placeholder="#кофе #утро" value={draft.tags} onChange={(event) => set({ tags: event.target.value })}/></div>
          <div><label className="field-label" htmlFor="post-topic">Тема</label><input id="post-topic" maxLength={80} className="input" placeholder="Например, советы бариста" value={draft.topic} onChange={(event) => set({ topic: event.target.value })}/></div>
        </div>
        {formError && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{formError}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4"><button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Отмена</button><button type="submit" className="btn btn-primary">Сохранить</button></div>
      </form>}
    </Modal>

    <ImportModal open={importOpen} onClose={() => setImportOpen(false)} accounts={accounts} onImport={(rows, fallbackAccount) => {
      const created: Account[] = [];
      const findAccount = (handle: string, platform: Account["platform"] | null) => [...accounts, ...created].find((item) => item.handle === handle && (!platform || item.platform === platform));
      const fresh: Post[] = [];
      let skipped = 0;
      for (const row of rows) {
        let account = row.account ? findAccount(row.account, row.platform) : accountOf(fallbackAccount);
        if (!account && row.account && row.platform) {
          account = { id: uid("acc"), name: row.account, handle: row.account, platform: row.platform, followers: null, category: "", projectId: null, own: false, addedAt: nowIso() };
          created.push(account);
        }
        account ??= accountOf(fallbackAccount);
        if (!account) { skipped += 1; continue; }
        const duplicate = posts.some((post) => post.accountId === account.id && ((row.url && post.url === row.url) || (post.date === row.date && post.title === row.title)));
        if (duplicate) { skipped += 1; continue; }
        fresh.push({ id: uid("post"), accountId: account.id, url: isSafeUrl(row.url) ? row.url : "", title: row.title, date: row.date, views: row.views, likes: row.likes, comments: row.comments, shares: row.shares, saves: row.saves, duration: row.duration, tags: row.tags, topic: row.topic, source: "csv", addedAt: nowIso() });
      }
      if (created.length) setAccounts((previous) => [...previous, ...created]);
      if (fresh.length) setPosts((previous) => [...fresh, ...previous]);
      void log({ action: "posts_imported", title: `Загружено публикаций из CSV: ${fresh.length}`, details: skipped ? `Пропущено повторов и строк без аккаунта: ${skipped}` : undefined, targetLink: "/posts/" });
      toast(`Загружено: ${fresh.length}${created.length ? `, новых аккаунтов: ${created.length}` : ""}${skipped ? `, пропущено: ${skipped}` : ""}`);
      setOnlyPeriod(false);
      setImportOpen(false);
    }}/>

    {commentsFor && <CommentsModal post={commentsFor} onClose={() => setCommentsFor(null)} canEdit={access.can("analyzeComments")}/>}
  </>;
}

function ImportModal({ open, onClose, accounts, onImport }: { open: boolean; onClose: () => void; accounts: Account[]; onImport: (rows: ImportResult["rows"], fallbackAccount: string) => void }) {
  const [result, setResult] = useState<ImportResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [fallback, setFallback] = useState(accounts[0]?.id ?? "");
  const input = useRef<HTMLInputElement>(null);

  async function read(file: File) {
    if (file.size > 5 * 1024 * 1024) { setResult({ rows: [], errors: [{ line: 0, message: "Файл больше 5 МБ. Разделите выгрузку на части." }], columns: [] }); return; }
    if (!/\.(csv|txt|tsv)$/i.test(file.name)) { setResult({ rows: [], errors: [{ line: 0, message: "Нужен файл CSV. В Excel или Google Таблицах: Файл → Скачать → CSV." }], columns: [] }); return; }
    setFileName(file.name);
    setResult(importPosts(await file.text()));
  }
  const needsFallback = result?.rows.some((row) => !row.account) ?? false;

  return <Modal open={open} onClose={() => { setResult(null); setFileName(""); onClose(); }} title="Загрузка публикаций из CSV" description="Подходит выгрузка TikTok Studio, Meta Business Suite или своя таблица. Колонки распознаются по названию на русском или английском.">
    <div className="space-y-4 text-xs">
      <div className="rounded-xl bg-canvas p-4 leading-6 text-muted">Обязательны <b className="text-ink">дата</b> и <b className="text-ink">лайки</b>. Остальное — по возможности: account, platform, url, title, views, comments, shares, saves, duration, hashtags, topic. <button type="button" className="font-semibold text-accent hover:underline" onClick={() => downloadText("pleep-peep-template.csv", csvTemplate, "text/csv")}>Скачать шаблон</button></div>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void read(file); event.target.value = ""; }}/>
      <button type="button" className="flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-surface px-4 py-8 text-muted hover:border-accent hover:text-ink" onClick={() => input.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) void read(file); }}><Icon name="file" size={22}/>{fileName || "Выберите файл или перетащите его сюда"}</button>
      {result && <>
        <p className="text-ink"><b>{result.rows.length}</b> публикаций готово к загрузке{result.columns.length ? ` · колонки: ${result.columns.join(", ")}` : ""}</p>
        {result.errors.length > 0 && <ul role="alert" className="max-h-32 space-y-1 overflow-y-auto rounded-xl bg-danger-soft p-3 text-danger">{result.errors.slice(0, 20).map((error, index) => <li key={index}>{error.line ? `Строка ${error.line}: ` : ""}{error.message}</li>)}{result.errors.length > 20 && <li>…и ещё {result.errors.length - 20}</li>}</ul>}
        {needsFallback && <div><label className="field-label" htmlFor="import-account">Аккаунт для строк без колонки account</label><select id="import-account" className="input" value={fallback} onChange={(event) => setFallback(event.target.value)}>{accounts.map((account) => <option key={account.id} value={account.id}>@{account.handle} · {account.platform}</option>)}</select></div>}
        {result.rows.length > 0 && <div className="max-h-48 overflow-auto rounded-xl border border-border"><table className="w-full text-left"><thead className="bg-canvas/60 text-muted"><tr><th className="px-3 py-2 font-medium">Дата</th><th className="px-3 py-2 font-medium">Аккаунт</th><th className="px-3 py-2 font-medium">Название</th><th className="px-3 py-2 font-medium">Просм.</th><th className="px-3 py-2 font-medium">Лайки</th></tr></thead><tbody>{result.rows.slice(0, 8).map((row) => <tr key={row.line} className="border-t border-border/70"><td className="px-3 py-2">{row.date}</td><td className="px-3 py-2">{row.account ? `@${row.account}` : "—"}</td><td className="max-w-[200px] truncate px-3 py-2">{row.title}</td><td className="px-3 py-2">{compactNumber(row.views)}</td><td className="px-3 py-2">{compactNumber(row.likes)}</td></tr>)}</tbody></table></div>}
        <p className="text-muted">Аккаунты из колонки account, которых ещё нет, будут созданы автоматически (если указана платформа или ссылка). Повторы пропускаются.</p>
      </>}
      <div className="flex justify-end gap-2 border-t border-border pt-4"><button type="button" className="btn btn-secondary" onClick={() => { setResult(null); setFileName(""); onClose(); }}>Отмена</button><button type="button" className="btn btn-primary" disabled={!result?.rows.length || (needsFallback && !fallback)} onClick={() => { if (result) { onImport(result.rows, fallback); setResult(null); setFileName(""); } }}>Загрузить {result?.rows.length || ""}</button></div>
    </div>
  </Modal>;
}

function CommentsModal({ post, onClose, canEdit }: { post: Post; onClose: () => void; canEdit: boolean }) {
  const { toast } = useWorkspace();
  const [comments, setComments] = useComments();
  const [text, setText] = useState("");
  const own = comments.filter((item) => item.postId === post.id);
  const parsed = parseCommentLines(text);

  function add() {
    if (!parsed.length) return;
    const now = nowIso();
    setComments((previous) => [...parsed.map((item) => ({ id: uid("cm"), postId: post.id, author: normalizeHandle(item.author), text: item.text, addedAt: now, analysis: null })), ...previous]);
    toast(`Добавлено комментариев: ${parsed.length}. Разберите их с AI на странице «Комментарии».`);
    setText("");
  }

  return <Modal open onClose={onClose} title={`Комментарии: «${post.title}»`} description="Вставьте комментарии из приложения — по одному на строку. Можно в формате «автор: текст».">
    <div className="space-y-4 text-xs">
      {canEdit && <><textarea className="input min-h-32" value={text} onChange={(event) => setText(event.target.value)} placeholder={"aigerim_k: Как называется этот сироп?\nСделайте вторую часть!"}/>
        <div className="flex items-center justify-between gap-3"><span className="text-muted">{parsed.length ? `Распознано: ${parsed.length}` : "Имена авторов можно не указывать."}</span><button className="btn btn-primary" disabled={!parsed.length} onClick={add}><Icon name="plus" size={15}/>Добавить</button></div></>}
      <div className="max-h-72 space-y-2 overflow-y-auto">{own.length ? own.map((item) => <div key={item.id} className="flex items-start gap-3 rounded-xl border border-border bg-canvas p-3"><p className="flex-1 leading-5">{item.author && <b>@{item.author}: </b>}{item.text}{item.analysis && <span className="mt-1 block text-muted">{item.analysis.category}</span>}</p>{canEdit && <button className="text-muted hover:text-accent" aria-label="Удалить комментарий" onClick={() => setComments((previous) => previous.filter((entry) => entry.id !== item.id))}><Icon name="trash" size={13}/></button>}</div>) : <p className="py-6 text-center text-muted">Комментариев пока нет.</p>}</div>
      <div className="flex justify-between border-t border-border pt-4"><Link href="/comments/" className="btn btn-ghost" onClick={onClose}>К анализу комментариев<Icon name="arrow-right" size={14}/></Link><button className="btn btn-secondary" onClick={onClose}>Закрыть</button></div>
    </div>
  </Modal>;
}

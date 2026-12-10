import Link from "next/link";
import { Brand, Icon } from "./ui";
import { ThemeToggle } from "./theme-toggle";

const steps = [
  { icon: "folder", title: "Создайте проект", text: "Опишите цель исследования и платформы: TikTok, Instagram или обе." },
  { icon: "users", title: "Добавьте аккаунты", text: "Свои и конкурентов. Публикации вносятся вручную или загрузкой CSV-файла из TikTok Studio и Meta Business Suite." },
  { icon: "chart", title: "Смотрите закономерности", text: "ER по выбранной базе, форматы, длительность, хештеги и темы — с указанием периода и размера выборки." },
  { icon: "sparkles", title: "Превращайте в идеи", text: "AI разбирает комментарии, предлагает сценарии и собирает итоговый отчёт. Команда согласует ролик до публикации." },
];

const features = [
  { icon: "chart", title: "Метрики по вашим данным", text: "Просмотры, ER, длительность и форматы за выбранный период. Если метрики нет в выгрузке, она не заменяется догадкой." },
  { icon: "message", title: "Голос аудитории", text: "Вставьте комментарии — AI определит тональность, вопросы и темы. При маленькой выборке честно предупредим." },
  { icon: "hash", title: "Хештеги и темы", text: "Какие метки и темы встречаются у сильных публикаций, какие сочетания используют вместе." },
  { icon: "video", title: "От сценария к черновику", text: "Сценарий, раскадровка и видеочерновик из титров. Скачать ролик можно после утверждения." },
  { icon: "check", title: "Согласование", text: "Черновик → согласование → утверждение. Отклонить можно только с причиной, вся история сохраняется." },
  { icon: "shield", title: "Команда и роли", text: "Владелец, SMM-специалист, аналитик, креатор и наблюдатель. Права проверяет база данных." },
  { icon: "file", title: "AI Summary", text: "Итоговый отчёт: выводы, рекомендации и ограничения данных. Экспорт и сохранение в историю проекта." },
  { icon: "phone", title: "Созвоны и чат", text: "Каналы команды, голос, камера и показ экрана прямо на сайте — обсудить сценарий, не переключаясь в другие приложения." },
  { icon: "user", title: "Профили команды", text: "Кто в сети, кто когда заходил, у кого сколько времени. Профиль видят только коллеги по пространству." },
];

/**
 * Картинка внутри телефона на главной. Положите свой скриншот рилса или кадр в public/
 * (лучше 1179×2556 — это экран iPhone) и впишите имя файла, например "hero-reel.jpg".
 * Пусто — показывается нарисованный пример ролика.
 */
const HERO_REEL_IMAGE = "";

/** iPhone: титановая рамка, Dynamic Island, строка состояния и боковые кнопки. Экран 9 : 19,5, как у настоящего. */
function IPhone({ children }: { children: React.ReactNode }) {
  const side = "absolute w-[3px] rounded-[2px] bg-[linear-gradient(90deg,#3d4146,#8d9296_45%,#4a4e53)]";
  return <div className="iphone relative mx-auto w-[236px] sm:mr-2 sm:w-[252px]">
    {/* Слева: кнопка действия, громкость +, громкость −. Справа: кнопка питания. */}
    <span className={`${side} top-[15%] -left-[3px] h-[26px] rounded-l-[2px]`} aria-hidden="true"/>
    <span className={`${side} top-[22.5%] -left-[3px] h-[42px] rounded-l-[2px]`} aria-hidden="true"/>
    <span className={`${side} top-[32%] -left-[3px] h-[42px] rounded-l-[2px]`} aria-hidden="true"/>
    <span className={`${side} top-[27%] -right-[3px] h-[72px] rounded-r-[2px]`} aria-hidden="true"/>
    <div className="rounded-[46px] bg-[linear-gradient(145deg,#8a8f93_0%,#3a3e42_22%,#2a2d30_50%,#4b4f53_78%,#9a9fa3_100%)] p-[3px] shadow-[0_40px_80px_-20px_rgba(0,0,0,.65)]">
      <div className="rounded-[43px] bg-black p-[9px] ring-1 ring-black/60">
        <div className="relative aspect-[9/19.5] overflow-hidden rounded-[34px] bg-[#0d0f0d]">
          {children}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-[46px] items-center justify-between pr-[16px] pl-[24px] text-white" aria-hidden="true">
            <span className="text-[12.5px] font-semibold tracking-tight">9:41</span>
            <span className="flex items-center gap-[4px]">
              <svg width="14" height="10" viewBox="0 0 16 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx=".8"/><rect x="4.3" y="5" width="3" height="6" rx=".8"/><rect x="8.6" y="2.6" width="3" height="8.4" rx=".8"/><rect x="12.9" y="0" width="3" height="11" rx=".8"/></svg>
              <svg width="13" height="10" viewBox="0 0 15 11" fill="currentColor"><path d="M7.5 2.2c2.1 0 4 .8 5.5 2.1l1.2-1.2A9.6 9.6 0 0 0 7.5.5C4.9.5 2.6 1.5.8 3.1L2 4.3a7.9 7.9 0 0 1 5.5-2.1Zm0 3.4c1.2 0 2.3.4 3.1 1.2l1.2-1.2a6.2 6.2 0 0 0-8.6 0l1.2 1.2c.8-.8 1.9-1.2 3.1-1.2Zm0 3.3c-.5 0-1 .2-1.3.5L7.5 10.7l1.3-1.3a1.9 1.9 0 0 0-1.3-.5Z"/></svg>
              <span className="relative flex h-[10.5px] w-[21px] items-center rounded-[3px] border border-white/45 p-[1.5px]"><span className="h-full w-[78%] rounded-[2px] bg-white"/><span className="absolute -right-[3px] h-[4px] w-[1.5px] rounded-r bg-white/45"/></span>
            </span>
          </div>
          <div className="absolute top-[10px] left-1/2 z-10 flex h-[24px] w-[72px] -translate-x-1/2 items-center justify-end rounded-full bg-black pr-[8px]" aria-hidden="true">
            <span className="h-[9px] w-[9px] rounded-full bg-[radial-gradient(circle_at_35%_35%,#3d5a80_0%,#16213a_45%,#05070c_75%)] ring-1 ring-[#1a1d22]"/>
          </div>
          <span className="pointer-events-none absolute bottom-[7px] left-1/2 z-10 h-[4px] w-[88px] -translate-x-1/2 rounded-full bg-white/85" aria-hidden="true"/>
        </div>
      </div>
    </div>
  </div>;
}

/** Главный образ страницы: разбор одного ролика — так выглядит работа в pleep·peep. Цифры — пример. */
function ReelBreakdown() {
  const notes = [
    { side: "left", top: "8%", title: "ER 8,4 %", text: "в 2,1 раза выше медианы аккаунта за 30 дней" },
    { side: "left", top: "37%", title: "Длительность 22 с", text: "ролики 18–25 с у конкурентов набирают больше досмотров" },
    { side: "left", top: "66%", title: "«Где купить?» — 14 раз", text: "частый вопрос в комментариях — идея для следующего ролика" },
  ] as const;
  return <figure className="reel-demo relative mx-auto w-full max-w-[520px]" aria-label="Пример разбора ролика">
    <IPhone>
      {HERO_REEL_IMAGE
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/${HERO_REEL_IMAGE}`} alt="Ролик, который разбирают в pleep·peep" className="absolute inset-0 h-full w-full object-cover"/>
        : <>
      <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_30%_20%,#f3a27f_0%,#c8603f_32%,#3a2620_70%,#151815_100%)]"/>
      <div className="absolute inset-x-0 top-0 flex justify-center gap-4 pt-[46px] text-[11px] font-semibold text-white/70"><span>Подписки</span><span className="text-white">Рекомендации</span></div>
      <p className="absolute top-[26%] left-5 right-14 text-[26px] leading-[1.05] font-bold tracking-tight text-white">Собрала образ на неделю из 7 вещей</p>
      <div className="absolute right-3 bottom-24 flex flex-col items-center gap-4 text-[10px] font-semibold text-white">
        {[["heart", "41,2 тыс."], ["message", "1 284"], ["bookmark", "6 930"], ["send", "2 115"]].map(([icon, count]) => <span key={icon} className="flex flex-col items-center gap-1"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/25 backdrop-blur"><Icon name={icon} size={18}/></span>{count}</span>)}
      </div>
      <div className="absolute inset-x-4 bottom-8 text-white"><p className="text-xs font-semibold">@ваш.аккаунт</p><p className="mt-1 text-[11px] leading-4 text-white/80">капсульный гардероб #стиль #осень</p></div>
      <div className="absolute inset-x-0 bottom-[18px] h-[3px] bg-white/20"><div className="reel-progress h-full bg-white"/></div>
        </>}
    </IPhone>
    {notes.map((note, index) => <figcaption key={note.title} style={{ top: note.top, animationDelay: `${0.5 + index * 0.45}s` }}
      className={`reel-note absolute hidden w-[210px] rounded-2xl border border-border bg-surface p-3.5 shadow-xl sm:block ${note.side === "left" ? "left-0" : "right-0"}`}>
      <span className={`absolute top-6 h-px w-[58px] bg-accent ${note.side === "left" ? "-right-[58px]" : "-left-[58px]"}`} aria-hidden="true"/><span className={`absolute top-[21px] h-[7px] w-[7px] rounded-full bg-accent ${note.side === "left" ? "-right-[62px]" : "-left-[62px]"}`} aria-hidden="true"/>
      <span className="block text-sm font-semibold">{note.title}</span><span className="mt-1 block text-[11.5px] leading-[1.45] text-muted">{note.text}</span>
    </figcaption>)}
    <ul className="mt-6 space-y-2 sm:hidden">{notes.map((note) => <li key={note.title} className="rounded-2xl border border-border bg-surface p-3.5"><span className="block text-sm font-semibold">{note.title}</span><span className="mt-1 block text-xs text-muted">{note.text}</span></li>)}</ul>
    <p className="mt-4 text-center text-[11px] text-muted sm:text-right sm:pr-10">Пример разбора. Цифры условные.</p>
  </figure>;
}

/** Ознакомительная страница для гостей. */
export function Landing() {
  return <div className="min-h-screen bg-canvas">
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-5 sm:gap-4 sm:px-8 sm:py-6">
      <Brand/>
      <nav className="flex items-center gap-1 sm:gap-2" aria-label="Вход">
        <ThemeToggle/>
        <Link href="/login/" className="btn btn-ghost max-[380px]:!hidden !px-3 sm:!px-4">Войти</Link>
        <Link href="/register/" className="btn btn-primary">Начать</Link>
      </nav>
    </header>
    <main id="main-content">
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-8 pb-16 sm:px-8 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        <div>
        <h1 className="max-w-3xl text-[38px] leading-[1.05] font-semibold tracking-[-1.6px] sm:text-[52px]">Разберите, почему ролик конкурента зашёл. И снимите свой.</h1>
        <p className="mt-6 max-w-xl text-[15px] leading-7 text-muted">pleep·peep собирает публикации ваших конкурентов и ваши собственные в одно пространство, показывает, какие форматы работают, разбирает комментарии аудитории и помогает команде придумать, согласовать и подготовить следующий ролик.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/register/" className="btn btn-primary !px-6 !py-3">Создать аккаунт<Icon name="arrow-right" size={16}/></Link>
          <Link href="/login/" className="btn btn-secondary !px-6 !py-3">У меня уже есть аккаунт</Link>
        </div>
        <p className="mt-4 text-xs text-muted">Регистрация по почте. Пространство создаётся сразу, данные видит только ваша команда.</p>
        </div>
        <ReelBreakdown/>
      </section>

      <section className="border-y border-border bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
          <h2 className="text-2xl font-semibold tracking-tight">Как это работает</h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{steps.map((step, index) => <li key={step.title} className="rounded-2xl border border-border bg-canvas p-5">
            <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-soft text-accent"><Icon name={step.icon} size={18}/></span><span className="text-xs font-semibold text-muted">Шаг {index + 1}</span></div>
            <h3 className="mt-4 text-[15px] font-semibold">{step.title}</h3><p className="mt-2 text-xs leading-6 text-muted">{step.text}</p>
          </li>)}</ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <h2 className="text-2xl font-semibold tracking-tight">Что внутри</h2>
        <dl className="mt-8 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">{features.map((feature) => <div key={feature.title} className="border-t border-border pt-5">
          <dt className="flex items-center gap-2.5 text-[15px] font-semibold"><Icon name={feature.icon} size={18} className="text-accent"/>{feature.title}</dt><dd className="mt-2 max-w-sm text-[13px] leading-6 text-muted">{feature.text}</dd>
        </div>)}</dl>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <div className="rounded-[24px] bg-sand p-7 sm:p-10">
          <h2 className="text-xl font-semibold tracking-tight">Честно о данных</h2>
          <div className="mt-4 grid gap-4 text-xs leading-6 text-muted md:grid-cols-3">
            <p>Алгоритмы TikTok и Instagram закрыты. Мы не обещаем просмотров — мы показываем закономерности в тех публикациях, которые вы добавили.</p>
            <p>Показатели берутся из ваших выгрузок и ручного ввода. Если метрики нет (например, сохранений в TikTok), она не подменяется догадкой.</p>
            <p>Выводы AI отмечены как выводы AI, рядом всегда указаны период, размер выборки и база расчёта ER.</p>
          </div>
          <Link href="/register/" className="btn btn-primary mt-7">Попробовать на своих данных<Icon name="arrow-right" size={16}/></Link>
        </div>
      </section>
    </main>
    <footer className="border-t border-border"><div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-5 py-6 text-xs text-muted sm:px-8"><span>pleep·peep — от наблюдений к идеям</span><span>Медет, Аманкос, Олжас · 2026</span></div></footer>
  </div>;
}

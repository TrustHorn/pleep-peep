// Edge Function «ai»: единственное место, где используется ключ Gemini.
// Браузер присылает задачу и данные, функция проверяет вход и роль в пространстве,
// вызывает Gemini и возвращает структурированный JSON.
//
// Секреты (Supabase → Edge Functions → Secrets):
//   GEMINI_API_KEY — ключ из Google AI Studio (обязательно)
//   GEMINI_MODEL   — модель, по умолчанию gemini-3.5-flash
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAX_BODY = 80_000;
const FALLBACK_MODELS = ["gemini-3.5-flash", "gemini-2.5-flash"];

type Task = "ideas" | "comments" | "summary";
const allowedRoles: Record<Task, string[]> = {
  ideas: ["owner", "smm", "creator"],
  comments: ["owner", "smm", "analyst"],
  summary: ["owner", "smm", "analyst"],
};
const categories = ["Вопросы о товаре", "Вопросы о цене", "Положительные отзывы", "Критика", "Запросы на продолжение", "Другое"];

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

const schemas: Record<Task, unknown> = {
  ideas: {
    type: "OBJECT",
    properties: {
      ideas: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING" }, format: { type: "STRING" }, angle: { type: "STRING" }, hook: { type: "STRING" },
            scenes: { type: "ARRAY", items: { type: "OBJECT", properties: { time: { type: "STRING" }, title: { type: "STRING" }, visual: { type: "STRING" }, voice: { type: "STRING" } }, required: ["time", "title", "visual", "voice"] } },
            cta: { type: "STRING" }, description: { type: "STRING" }, hashtags: { type: "STRING" }, basedOn: { type: "STRING" },
          },
          required: ["title", "format", "angle", "hook", "scenes", "cta", "description", "hashtags", "basedOn"],
        },
      },
    },
    required: ["ideas"],
  },
  comments: {
    type: "OBJECT",
    properties: {
      items: { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, sentiment: { type: "STRING", enum: ["positive", "neutral", "negative"] }, category: { type: "STRING", enum: categories }, isQuestion: { type: "BOOLEAN" }, lang: { type: "STRING" } }, required: ["id", "sentiment", "category", "isQuestion", "lang"] } },
      summary: { type: "STRING" },
      questions: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["items", "summary", "questions"],
  },
  summary: {
    type: "OBJECT",
    properties: {
      highlights: { type: "ARRAY", items: { type: "STRING" } },
      recommendations: { type: "ARRAY", items: { type: "STRING" } },
      ideas: { type: "ARRAY", items: { type: "STRING" } },
      limitations: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["highlights", "recommendations", "ideas", "limitations"],
  },
};

const system = `Ты — аналитик коротких видео TikTok и Instagram в сервисе pleep-peep. Пиши по-русски, конкретно и кратко.
Правила: опирайся только на переданные данные; не придумывай цифры и факты; отделяй мнение аудитории от фактов;
если данных мало — прямо скажи об этом; алгоритмы платформ закрыты, поэтому формулируй выводы как гипотезы;
не предлагай копировать чужие ролики дословно — только оригинальные идеи.`;

function prompt(task: Task, input: Record<string, unknown>) {
  const data = JSON.stringify(input);
  if (task === "ideas") return `Придумай 3 оригинальные идеи коротких видео по брифу. Для каждой: название, формат, угол подачи, «крючок» на первые 2 секунды, 3–5 сцен с таймингом в формате «0–3 с» (общая длительность — как в брифе), призыв к действию, описание публикации, хештеги через пробел, и в basedOn — на какие данные из контекста опирается идея (или «бриф», если контекста нет).\nДанные: ${data}`;
  if (task === "comments") return `Разбери комментарии аудитории. Для каждого верни id, тональность, одну категорию из списка, является ли он вопросом и язык (ru, kk, en или другой код). В summary — 2–3 предложения о том, что волнует аудиторию; в questions — до 5 повторяющихся вопросов своими словами.\nКомментарии: ${data}`;
  return `По агрегированным данным исследования сформулируй: highlights — 3–5 ключевых наблюдений с цифрами из данных; recommendations — 3–5 рекомендаций для следующих роликов; ideas — 3 темы роликов; limitations — ограничения данных (размер выборки, отсутствующие метрики, период).\nДанные: ${data}`;
}

async function callGemini(task: Task, input: Record<string, unknown>, key: string) {
  const preferred = Deno.env.get("GEMINI_MODEL");
  const models = preferred ? [preferred, ...FALLBACK_MODELS.filter((model) => model !== preferred)] : FALLBACK_MODELS;
  let lastError = "";
  for (const model of models) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt(task, input) }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: schemas[task], temperature: task === "ideas" ? 0.9 : 0.2 },
      }),
    });
    if (response.status === 404) { lastError = `Модель ${model} недоступна`; continue; }
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message = body?.error?.message ?? `Gemini ответил ${response.status}`;
      if (response.status === 429) throw new Error("Превышен лимит запросов к Gemini. Попробуйте через минуту.");
      if (response.status === 400 && /API key/i.test(message)) throw new Error("Ключ Gemini недействителен. Проверьте секрет GEMINI_API_KEY.");
      throw new Error(message);
    }
    const text = body?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
    if (!text) throw new Error("Gemini не вернул ответ. Попробуйте ещё раз.");
    return { model, result: JSON.parse(text) };
  }
  throw new Error(lastError || "Нет доступной модели Gemini.");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Только POST" });
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json(413, { error: "Слишком много данных за один запрос. Уменьшите выборку." });
    const { task, workspaceId, input } = JSON.parse(raw) as { task: Task; workspaceId: string; input: Record<string, unknown> };
    if (!(task in schemas) || typeof workspaceId !== "string" || !input || typeof input !== "object") return json(400, { error: "Некорректный запрос." });

    const auth = request.headers.get("Authorization") ?? "";
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return json(401, { error: "Войдите в аккаунт." });
    const { data: role, error: roleError } = await supabase.rpc("workspace_role", { p_workspace: workspaceId });
    if (roleError || !role) return json(403, { error: "Нет доступа к этому пространству." });
    if (!allowedRoles[task].includes(role)) return json(403, { error: "Ваша роль не позволяет выполнить это действие." });

    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) return json(503, { error: "AI не настроен: администратор должен добавить ключ GEMINI_API_KEY в секреты Supabase." });
    const { model, result } = await callGemini(task, input, key);
    return json(200, { model, result });
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "Ошибка AI." });
  }
});

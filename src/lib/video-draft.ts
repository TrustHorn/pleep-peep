// Тайминг сцен видеочерновика из строк сценария вида «0–5 с», «5–20 с».

export type SceneSlot = { start: number; end: number };

const MIN_SCENE = 2;
const DEFAULT_SCENE = 5;

/** Разбирает «0–5 с» → { start: 0, end: 5 }. Возвращает null, если формат не распознан. */
export function parseSceneTime(value: string): SceneSlot | null {
  const match = value.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end } : null;
}

/**
 * Последовательная шкала сцен: каждая сцена длится столько, сколько указано в сценарии,
 * но не меньше MIN_SCENE секунд; нераспознанные сцены получают DEFAULT_SCENE секунд.
 */
export function sceneTimeline(times: string[]): SceneSlot[] {
  let cursor = 0;
  return times.map((time) => {
    const parsed = parseSceneTime(time);
    const length = Math.max(MIN_SCENE, parsed ? parsed.end - parsed.start : DEFAULT_SCENE);
    const slot = { start: cursor, end: cursor + length };
    cursor = slot.end;
    return slot;
  });
}

"use client";

import { useSyncExternalStore } from "react";
import { readBrowserValue, writeBrowserValue } from "./browser-storage";
import { supabase, supabaseConfigured } from "./supabase";

/**
 * Синхронизация пользовательских данных с Supabase (таблица public.user_data).
 *
 * localStorage остаётся быстрым кэшем: интерфейс читает и пишет только его, а этот модуль
 *  - при входе подтягивает данные пользователя из БД в кэш (БД — источник правды);
 *  - после каждого изменения с небольшой задержкой записывает значение в БД;
 *  - при первом входе создаёт в БД стартовые данные (проекты, конкуренты и т.д.).
 */

const SAVE_DELAY_MS = 700;
const RETRY_DELAY_MS = 5000;
const localKey = (userId: string, key: string) => `user:${userId}:${key}`;

type Pending = { userId: string; key: string; value: unknown; timer: ReturnType<typeof setTimeout> | null };
const pending = new Map<string, Pending>();
const cloudKeys = new Map<string, Set<string>>();
const synced = new Set<string>();
let syncError = "";
let version = 0;
const listeners = new Set<() => void>();

function emit() { version += 1; listeners.forEach((listener) => listener()); }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function setError(message: string) { if (syncError !== message) { syncError = message; emit(); } }

export function useCloudSyncError() {
  return useSyncExternalStore(subscribe, () => syncError, () => "");
}

/** true, когда данные пользователя загружены из БД (или БД недоступна и работаем по кэшу). */
export function useCloudSynced(userId: string | undefined) {
  return useSyncExternalStore(subscribe, () => (userId ? synced.has(userId) : true), () => false);
}
export function useCloudVersion() { return useSyncExternalStore(subscribe, () => version, () => 0); }

export const isCloudSynced = (userId: string) => synced.has(userId);

async function write(item: Pending) {
  const { error } = await supabase.from("user_data").upsert(
    { user_id: item.userId, key: item.key, value: item.value },
    { onConflict: "user_id,key" },
  );
  if (error) throw error;
  cloudKeys.get(item.userId)?.add(item.key);
}

async function flushOne(id: string) {
  const item = pending.get(id);
  if (!item) return;
  if (item.timer) { clearTimeout(item.timer); item.timer = null; }
  try {
    await write(item);
    // Если за время записи значение изменилось, в pending уже лежит новый объект.
    if (pending.get(id) === item) pending.delete(id);
    if (pending.size === 0) setError("");
  } catch {
    setError("Не удалось сохранить изменения на сервере. Данные сохранены в браузере, повторим попытку автоматически.");
    const current = pending.get(id);
    if (current && !current.timer) current.timer = setTimeout(() => { void flushOne(id); }, RETRY_DELAY_MS);
  }
}

/** Ставит значение в очередь на запись в БД (с объединением частых изменений). */
export function queueCloudSave(userId: string, key: string, value: unknown) {
  if (!supabaseConfigured) return;
  const id = `${userId}\u0000${key}`;
  const previous = pending.get(id);
  if (previous?.timer) clearTimeout(previous.timer);
  const item: Pending = { userId, key, value, timer: null };
  item.timer = setTimeout(() => { void flushOne(id); }, SAVE_DELAY_MS);
  pending.set(id, item);
}

/** Немедленно отправляет все ожидающие записи (выход из аккаунта, закрытие вкладки). */
export async function flushCloudSaves(userId?: string) {
  const ids = [...pending.entries()].filter(([, item]) => !userId || item.userId === userId).map(([id]) => id);
  await Promise.all(ids.map((id) => flushOne(id)));
}

/** Загружает все данные пользователя из БД в локальный кэш. */
export async function loadCloudData(userId: string) {
  if (!supabaseConfigured) { synced.add(userId); emit(); return; }
  const { data, error } = await supabase.from("user_data").select("key, value").eq("user_id", userId);
  if (error) {
    // Работаем по локальному кэшу; запись в БД повторится при следующем изменении.
    setError("Не удалось загрузить данные с сервера. Показаны данные из браузера.");
    synced.add(userId);
    emit();
    return;
  }
  const keys = new Set<string>();
  for (const row of data ?? []) {
    keys.add(row.key);
    if (pending.has(`${userId}\u0000${row.key}`)) continue; // локальное изменение ещё не отправлено
    try { writeBrowserValue(localKey(userId, row.key), row.value); } catch { /* кэш недоступен — не критично */ }
  }
  cloudKeys.set(userId, keys);
  synced.add(userId);
  if (syncError.startsWith("Не удалось загрузить")) syncError = "";
  emit();
}

/** Первый вход: если ключа ещё нет в БД, сохраняем в неё стартовое значение. */
export function seedCloudKey<T>(userId: string, key: string, initial: T) {
  if (!supabaseConfigured || !synced.has(userId)) return;
  const keys = cloudKeys.get(userId);
  if (!keys || keys.has(key) || pending.has(`${userId}\u0000${key}`)) return;
  keys.add(key);
  const value = readBrowserValue<T>(localKey(userId, key), initial);
  void supabase.from("user_data")
    .upsert({ user_id: userId, key, value }, { onConflict: "user_id,key", ignoreDuplicates: true })
    .then(({ error }) => { if (error) keys.delete(key); });
}

/** Забывает состояние пользователя при выходе (кэш в браузере очищает auth-context). */
export function resetCloudState(userId: string) {
  synced.delete(userId);
  cloudKeys.delete(userId);
  for (const [id, item] of pending) if (item.userId === userId) { if (item.timer) clearTimeout(item.timer); pending.delete(id); }
  emit();
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./ui";
import type { Idea } from "@/lib/studio-drafts";
import { sceneTimeline } from "@/lib/video-draft";

const WIDTH = 360;
const HEIGHT = 640;
const palette = ["#424b3c", "#5b4a3a", "#3e4a4c", "#4b3f4f"];

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  let line = "";
  let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      if (lines === maxLines - 1) { ctx.fillText(`${line}…`, x, y + lines * lineHeight); return lines + 1; }
      ctx.fillText(line, x, y + lines * lineHeight);
      line = word;
      lines += 1;
    } else line = test;
  }
  if (line) { ctx.fillText(line, x, y + lines * lineHeight); lines += 1; }
  return lines;
}

/** Рисует кадр видеочерновика: фон сцены, титр, описание кадра и субтитр озвучки. */
function drawFrame(ctx: CanvasRenderingContext2D, idea: Idea, title: string, sceneIndex: number, progress: number) {
  const scene = idea.scenes[sceneIndex];
  ctx.fillStyle = palette[sceneIndex % palette.length];
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  // Мягкое «дыхание» фона, чтобы кадр не был статичным.
  const glow = ctx.createRadialGradient(WIDTH / 2, HEIGHT * (0.35 + progress * 0.1), 20, WIDTH / 2, HEIGHT * 0.4, HEIGHT * 0.7);
  glow.addColorStop(0, "rgba(235,234,223,0.18)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = "rgba(235,234,223,0.7)";
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.fillText(`${sceneIndex + 1}/${idea.scenes.length} · ${scene.time}`, 24, 40);
  ctx.fillText(title.slice(0, 40), 24, 60);

  ctx.fillStyle = "#ebeadf";
  ctx.font = "700 28px system-ui, sans-serif";
  const titleLines = wrap(ctx, sceneIndex === 0 ? idea.hook : scene.title, 24, 200, WIDTH - 48, 34, 4);
  ctx.fillStyle = "rgba(235,234,223,0.8)";
  ctx.font = "400 15px system-ui, sans-serif";
  wrap(ctx, `Кадр: ${scene.visual}`, 24, 200 + titleLines * 34 + 24, WIDTH - 48, 21, 5);

  // Субтитр озвучки внизу.
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(16, HEIGHT - 150, WIDTH - 32, 104);
  ctx.fillStyle = "#ffffff";
  ctx.font = "500 16px system-ui, sans-serif";
  wrap(ctx, scene.voice, 30, HEIGHT - 118, WIDTH - 60, 22, 3);
  if (sceneIndex === idea.scenes.length - 1 && idea.cta) {
    ctx.fillStyle = "#f2c9a9";
    ctx.font = "600 14px system-ui, sans-serif";
    wrap(ctx, idea.cta, 24, HEIGHT - 175, WIDTH - 48, 18, 1);
  }
  // Полоса прогресса сцены.
  ctx.fillStyle = "rgba(235,234,223,0.25)";
  ctx.fillRect(24, HEIGHT - 28, WIDTH - 48, 3);
  ctx.fillStyle = "#ebeadf";
  ctx.fillRect(24, HEIGHT - 28, (WIDTH - 48) * progress, 3);
}

/**
 * Базовый видеочерновик из титров и шаблона (ТЗ, п. 4.6): сцены идут по таймингу сценария.
 * После утверждения ролик можно скачать как WebM — он записывается прямо в браузере.
 */
export function VideoDraftPlayer({ idea, title, canExport, exportHint, onExported }: { idea: Idea; title: string; canExport: boolean; exportHint: string; onExported?: (ok: boolean, message: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const timeline = sceneTimeline(idea.scenes.map((scene) => scene.time));
  const total = timeline.at(-1)?.end ?? 0;

  const render = useCallback((seconds: number) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    if (!timeline.length) return;
    const found = timeline.findIndex((item) => seconds < item.end);
    const index = found === -1 ? timeline.length - 1 : found;
    const current = timeline[index];
    drawFrame(ctx, idea, title, index, Math.max(0, Math.min(1, (seconds - current.start) / (current.end - current.start))));
  }, [idea, title, timeline]);

  useEffect(() => { render(0); }, [render]);
  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  const play = useCallback((onDone?: () => void) => {
    cancelAnimationFrame(frameRef.current);
    const started = performance.now();
    setPlaying(true);
    const tick = (now: number) => {
      const seconds = (now - started) / 1000;
      if (seconds >= total) { render(total - 0.001); setPlaying(false); onDone?.(); return; }
      render(seconds);
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
  }, [render, total]);

  function stop() { cancelAnimationFrame(frameRef.current); setPlaying(false); render(0); }

  function exportVideo() {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined" || !("captureStream" in canvas)) {
      onExported?.(false, "Браузер не умеет записывать видео. Откройте страницу в Chrome, Edge или Firefox.");
      return;
    }
    const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((item) => MediaRecorder.isTypeSupported(item));
    if (!type) { onExported?.(false, "Браузер не поддерживает запись WebM."); return; }
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 2_500_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      setRecording(false);
      const url = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60) || "pleep-peep-video"}.webm`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      onExported?.(true, "Видеочерновик скачан в формате WebM");
    };
    setRecording(true);
    recorder.start();
    play(() => recorder.stop());
  }

  return <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
    <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} className="mx-auto aspect-[9/16] w-full max-w-[220px] rounded-2xl bg-[#424b3c]" aria-label={`Предпросмотр видеочерновика «${title}»`} role="img"/>
    <div className="text-xs leading-6 text-muted">
      <p>Черновик собирается из сценария: титры, описание кадра и субтитры озвучки идут по таймингу сцен. Общая длительность — <b className="text-ink">{Math.round(total)} с</b>.</p>
      <p className="mt-2">Это базовая версия из ТЗ: без съёмки и без генерации изображений. Ролик служит черновиком для согласования и монтажа.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {playing && !recording ? <button className="btn btn-secondary" onClick={stop}><Icon name="pause" size={16}/>Остановить</button> : <button className="btn btn-secondary" disabled={recording} onClick={() => play()}><Icon name="play" size={16}/>Смотреть черновик</button>}
        <button className="btn btn-primary" disabled={!canExport || recording || playing} onClick={exportVideo} title={canExport ? "" : exportHint}><Icon name="download" size={16}/>{recording ? "Записываем…" : "Скачать видео"}</button>
      </div>
      {recording && <p role="status" className="mt-3 text-accent">Идёт запись: ролик проигрывается целиком, это займёт {Math.round(total)} с.</p>}
      {!canExport && <p className="mt-3">{exportHint}</p>}
    </div>
  </div>;
}

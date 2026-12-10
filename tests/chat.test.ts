import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aggregateReactions, applyShortcodes, avatarColor, dayLabel, emojiCode, groupMessages, initials, isEmojiOnly, parseMessage, type ChatMessage } from "../src/lib/chat";
import { shouldInitiate } from "../src/lib/call/mesh";

const message = (patch: Partial<ChatMessage>): ChatMessage => ({ id: "m", channel_id: "c", workspace_id: "w", author_id: "a", body: "текст", reply_to: null, edited_at: null, created_at: "2026-12-10T10:00:00Z", ...patch });

describe("chat", () => {
  it("группирует подряд идущие сообщения одного автора", () => {
    const groups = groupMessages([
      message({ id: "1", created_at: "2026-12-10T10:00:00Z" }),
      message({ id: "2", created_at: "2026-12-10T10:03:00Z" }),
      message({ id: "3", created_at: "2026-12-10T10:20:00Z" }),
      message({ id: "4", author_id: "b", created_at: "2026-12-10T10:21:00Z" }),
      message({ id: "5", author_id: "b", reply_to: "1", created_at: "2026-12-10T10:21:30Z" }),
    ]);
    assert.deepEqual(groups.map((group) => group.items.map((item) => item.id)), [["1", "2"], ["3"], ["4"], ["5"]]);
  });

  it("разбирает ссылки, упоминания и эмодзи без HTML", () => {
    const segments = parseMessage("Смотри https://example.com/a?b=1, @olzhas 👍🏽 <b>");
    assert.deepEqual(segments.map((segment) => segment.type), ["text", "link", "text", "mention", "text", "emoji", "text"]);
    assert.equal(segments[1].value, "https://example.com/a?b=1");
    assert.equal(segments.at(-1)!.value, " <b>");
  });

  it("распознаёт сообщения только из эмодзи", () => {
    assert.equal(isEmojiOnly("🔥🔥"), true);
    assert.equal(isEmojiOnly(" 👨‍👩‍👧 "), true);
    assert.equal(isEmojiOnly("ок 🔥"), false);
    assert.equal(isEmojiOnly("🔥🔥🔥🔥"), false);
  });

  it("строит коды картинок эмодзи", () => {
    assert.equal(emojiCode("👍🏽"), "1f44d-1f3fd");
    assert.equal(emojiCode("❤️"), "2764");
    assert.equal(emojiCode("👨‍👩‍👧"), "1f468-200d-1f469-200d-1f467");
  });

  it("собирает реакции по эмодзи", () => {
    const list = aggregateReactions([{ message_id: "m", workspace_id: "w", user_id: "a", emoji: "🔥" }, { message_id: "m", workspace_id: "w", user_id: "b", emoji: "🔥" }, { message_id: "x", workspace_id: "w", user_id: "a", emoji: "👍" }], "m");
    assert.deepEqual(list, [{ emoji: "🔥", users: ["a", "b"], count: 2 }]);
  });

  it("заменяет короткие коды на эмодзи только отдельными словами", () => {
    assert.equal(applyShortcodes("Привет :) и <3"), "Привет 🙂 и ❤️");
    assert.equal(applyShortcodes("http://x:)"), "http://x:)");
  });

  it("подписи дней, инициалы и цвет аватара", () => {
    const now = new Date("2026-12-10T12:00:00");
    assert.equal(dayLabel("2026-12-10T08:00:00", now), "Сегодня");
    assert.equal(dayLabel("2026-12-09T08:00:00", now), "Вчера");
    assert.equal(initials("Олжас Касымов"), "ОК");
    assert.equal(avatarColor("u-1"), avatarColor("u-1"));
  });

  it("соединение начинает только одна сторона", () => {
    assert.equal(shouldInitiate("b", "a"), true);
    assert.equal(shouldInitiate("a", "b"), false);
  });
});

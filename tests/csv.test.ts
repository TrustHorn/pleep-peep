import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { csvTemplate, importPosts, parseCommentLines, parseCount, parseCsv, parseDate, parseDuration } from "../src/lib/csv";
import { normalizeHandle, normalizeTags, platformFromUrl } from "../src/lib/data";

describe("csv", () => {
  it("разбирает кавычки, точку с запятой и переносы внутри полей", () => {
    assert.deepEqual(parseCsv('a;b\n"x; y";"строка\nвторая"\n'), [["a", "b"], ["x; y", "строка\nвторая"]]);
    assert.deepEqual(parseCsv("﻿a,b\r\n1,2"), [["a", "b"], ["1", "2"]]);
  });

  it("понимает числа в разных записях", () => {
    assert.equal(parseCount("12 345"), 12345);
    assert.equal(parseCount("1,2K"), 1200);
    assert.equal(parseCount("3.4 тыс"), 3400);
    assert.equal(parseCount("1,5 млн"), 1_500_000);
    assert.equal(parseCount("12.345"), 12345);
    assert.equal(parseCount("—"), null);
    assert.equal(parseCount(""), null);
    assert.equal(parseCount("abc"), null);
  });

  it("понимает даты и длительность", () => {
    assert.equal(parseDate("2026-11-03 18:40"), "2026-11-03");
    assert.equal(parseDate("03.11.2026"), "2026-11-03");
    assert.equal(parseDate("11/03/2026"), "2026-11-03");
    assert.equal(parseDate("31.02.2026"), null);
    assert.equal(parseDuration("0:24"), 24);
    assert.equal(parseDuration("1:05"), 65);
    assert.equal(parseDuration("45 с"), 45);
    assert.equal(parseDuration(""), null);
  });

  it("импортирует шаблон и распознаёт русские заголовки", () => {
    const fromTemplate = importPosts(csvTemplate);
    assert.equal(fromTemplate.errors.length, 0);
    assert.equal(fromTemplate.rows[0].account, "brand.account");
    assert.equal(fromTemplate.rows[0].saves, null);
    assert.equal(fromTemplate.rows[0].duration, 24);
    const ru = importPosts("Дата;Лайки;Просмотры;Ссылка;Хештеги\n03.11.2026;1 200;15K;https://www.tiktok.com/@shop.kz/video/1;кофе, #Latte");
    assert.equal(ru.rows[0].views, 15000);
    assert.equal(ru.rows[0].platform, "TikTok");
    assert.equal(ru.rows[0].account, "shop.kz");
    assert.deepEqual(ru.rows[0].tags, ["#кофе", "#latte"]);
  });

  it("сообщает об ошибках по строкам и не теряет хорошие строки", () => {
    const result = importPosts("date;likes\n2026-11-01;10\nвчера;5\n2026-11-02;");
    assert.equal(result.rows.length, 1);
    assert.deepEqual(result.errors.map((error) => error.line), [3, 4]);
    assert.match(importPosts("title;views\nx;1").errors[0].message, /дат/);
  });

  it("разбирает вставленные комментарии", () => {
    assert.deepEqual(parseCommentLines("aigerim_k: Как называется сироп?\n\nСделайте вторую часть!"), [{ author: "aigerim_k", text: "Как называется сироп?" }, { author: "", text: "Сделайте вторую часть!" }]);
  });

  it("нормализует ники, хештеги и платформу по ссылке", () => {
    assert.equal(normalizeHandle("https://www.instagram.com/Slow.Club/"), "slow.club");
    assert.equal(normalizeHandle("@Daily.Brew"), "daily.brew");
    assert.deepEqual(normalizeTags("кофе #Кофе  ##утро"), ["#кофе", "#утро"]);
    assert.equal(platformFromUrl("https://instagram.com/p/xyz"), "Instagram");
    assert.equal(platformFromUrl("https://example.com"), null);
  });
});

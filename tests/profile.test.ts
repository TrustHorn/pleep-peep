import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanSocials, isHex, lastSeenLabel, localTime, plural, socialUrl } from "../src/lib/profile";

const now = new Date("2026-12-10T15:00:00");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe("«был(а) в сети»", () => {
  it("в сети, скрыто, никогда", () => {
    assert.equal(lastSeenLabel(null, { online: true }), "в сети");
    assert.equal(lastSeenLabel(ago(60_000), { now }), "в сети");
    assert.equal(lastSeenLabel(null, { hidden: true }), "время в сети скрыто");
    assert.equal(lastSeenLabel(null, { now }), "ещё не заходил(а)");
  });
  it("минуты и часы с правильным окончанием", () => {
    assert.equal(lastSeenLabel(ago(5 * 60_000), { now }), "был(а) 5 минут назад");
    assert.equal(lastSeenLabel(ago(21 * 60_000), { now }), "был(а) 21 минуту назад");
    assert.equal(lastSeenLabel(ago(3 * 3_600_000), { now }), "был(а) 3 часа назад");
  });
  it("вчера и давно", () => {
    assert.match(lastSeenLabel(new Date("2026-12-09T18:40:00").toISOString(), { now }), /^был\(а\) вчера в 18:40$/);
    assert.equal(lastSeenLabel(new Date("2026-01-01T10:00:00").toISOString(), { now }), "был(а) давно");
  });
  it("склонение", () => {
    assert.deepEqual([1, 2, 5, 11, 22, 25].map((n) => plural(n, "час", "часа", "часов")), ["час", "часа", "часов", "часов", "часа", "часов"]);
  });
});

describe("ссылки на соцсети", () => {
  it("ник и ссылка дают одну и ту же ссылку", () => {
    assert.equal(socialUrl("instagram", "@pleep.peep"), "https://www.instagram.com/pleep.peep/");
    assert.equal(socialUrl("instagram", "https://instagram.com/pleep.peep/"), "https://www.instagram.com/pleep.peep/");
    assert.equal(socialUrl("tiktok", "https://www.tiktok.com/@pleep_peep?lang=ru"), "https://www.tiktok.com/@pleep_peep");
    assert.equal(socialUrl("telegram", "t.me/pleep"), "https://t.me/pleep");
    assert.equal(socialUrl("telegram", "https://t.me/pleep_team"), "https://t.me/pleep_team");
  });
  it("не пропускает опасные адреса", () => {
    assert.equal(socialUrl("website", "javascript:alert(1)"), null);
    assert.equal(socialUrl("instagram", "<script>"), null);
    assert.equal(socialUrl("website", "example.com"), "https://example.com/");
  });
  it("cleanSocials выбрасывает пустое и неверное", () => {
    assert.deepEqual(cleanSocials({ instagram: " @ok_name ", tiktok: "", website: "javascript:x" }), { instagram: "@ok_name" });
  });
});

describe("цвета и время", () => {
  it("цвет только #rrggbb", () => { assert.ok(isHex("#ef7956")); assert.ok(!isHex("red")); assert.ok(!isHex("#fff")); });
  it("местное время", () => {
    assert.equal(localTime(null), null);
    assert.equal(localTime("Not/AZone"), null);
    assert.match(localTime("Asia/Almaty", now) ?? "", /^\d{2}:\d{2}/);
  });
});

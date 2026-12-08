import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dateRangeDays, filterVideosByDateRange, isValidDateRange, presetDateRange, previousDateRange, shiftDate, summarizeVideos } from "../src/lib/date-range";
import { demoVideos } from "../src/lib/demo-data";

describe("date-range", () => {
  it("сдвигает дату через границу месяца и года", () => {
    assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
    assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
  });

  it("считает дни включительно", () => {
    assert.equal(dateRangeDays({ from: "2026-10-01", to: "2026-10-01" }), 1);
    assert.equal(dateRangeDays({ from: "2026-10-01", to: "2026-10-30" }), 30);
  });

  it("быстрый период заканчивается последней датой выборки и имеет нужную длину", () => {
    const range = presetDateRange(7);
    assert.equal(dateRangeDays(range), 7);
    assert.equal(range.to, demoVideos.map((video) => video.date).sort().at(-1));
  });

  it("предыдущий период той же длины и стыкуется с текущим", () => {
    const range = { from: "2026-10-11", to: "2026-10-20" };
    const previous = previousDateRange(range);
    assert.deepEqual(previous, { from: "2026-10-01", to: "2026-10-10" });
  });

  it("отклоняет некорректные диапазоны", () => {
    assert.equal(isValidDateRange({ from: "2026-02-30", to: "2026-03-01" }), false);
    assert.equal(isValidDateRange({ from: "2026-03-02", to: "2026-03-01" }), false);
    assert.equal(isValidDateRange(null), false);
    assert.equal(isValidDateRange({ from: "2026-03-01", to: "2026-03-01" }), true);
  });

  it("фильтр включает обе границы", () => {
    const date = demoVideos[0].date;
    const found = filterVideosByDateRange({ from: date, to: date });
    assert.ok(found.length > 0);
    assert.ok(found.every((video) => video.date === date));
  });

  it("ER = взаимодействия / просмотры × 100, пустая выборка не делит на ноль", () => {
    assert.equal(summarizeVideos([]).er, 0);
    const video = { ...demoVideos[0], views: 1000, likes: 50, comments: 10, shares: 5, saves: 5 };
    assert.ok(Math.abs(summarizeVideos([video]).er - 7) < 1e-9);
  });
});

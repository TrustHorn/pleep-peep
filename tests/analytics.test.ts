import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accountStats, commentSummary, dateRangeDays, durationBuckets, engagementRate, growth, inRange, interactions, presetDateRange, previousDateRange, shiftDate, summarize, tagStats, topicStats, trendBuckets } from "../src/lib/analytics";
import { cleanAccounts, cleanComments, cleanPosts, type Account, type Comment, type Post } from "../src/lib/data";
import { parseSceneTime, sceneTimeline } from "../src/lib/video-draft";

const post = (patch: Partial<Post>): Post => ({ id: "p", accountId: "a", url: "", title: "Ролик", date: "2026-11-10", views: 1000, likes: 80, comments: 10, shares: 5, saves: 5, duration: 20, tags: [], topic: "", source: "manual", addedAt: "", ...patch });
const account: Account = { id: "a", name: "A", handle: "a", platform: "TikTok", followers: 4000, category: "", projectId: null, own: true, addedAt: "" };

describe("dates", () => {
  it("сдвигает даты и считает дни включительно", () => {
    assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
    assert.equal(dateRangeDays({ from: "2026-10-01", to: "2026-10-30" }), 30);
    assert.deepEqual(previousDateRange({ from: "2026-11-01", to: "2026-11-10" }), { from: "2026-10-22", to: "2026-10-31" });
  });

  it("быстрый период заканчивается сегодня", () => {
    assert.deepEqual(presetDateRange(7, "2026-12-10"), { from: "2026-12-04", to: "2026-12-10" });
  });
});

describe("engagement rate", () => {
  it("считает по просмотрам и по подписчикам", () => {
    assert.equal(interactions(post({})), 100);
    assert.equal(engagementRate(post({}), "views"), 10);
    assert.equal(engagementRate(post({}), "followers", 4000), 2.5);
  });

  it("не подставляет недоступные данные", () => {
    assert.equal(engagementRate(post({ saves: null }), "views"), 9.5);
    assert.equal(engagementRate(post({ views: null }), "views"), null);
    assert.equal(engagementRate(post({}), "followers", null), null);
  });
});

describe("summaries", () => {
  const posts = [post({ id: "1", date: "2026-11-01", views: 1000, topic: "Советы", tags: ["#кофе", "#утро"], duration: 15 }), post({ id: "2", date: "2026-11-05", views: null, topic: "Советы", tags: ["#кофе"], duration: 60 }), post({ id: "3", date: "2026-10-20", views: 500, likes: 10, comments: 0, shares: 0, saves: null, topic: "Закулисье" })];

  it("ER периода считается только по публикациям с просмотрами", () => {
    const summary = summarize(inRange(posts, { from: "2026-11-01", to: "2026-11-30" }));
    assert.equal(summary.posts, 2);
    assert.equal(summary.postsWithViews, 1);
    assert.equal(summary.er, 10);
  });

  it("динамика к прошлому периоду", () => {
    assert.equal(growth(150, 100), 50);
    assert.equal(growth(10, 0), null);
    const stats = accountStats(account, posts, { from: "2026-11-01", to: "2026-11-30" });
    assert.equal(stats.total, 3);
    assert.equal(stats.posts, 2);
  });

  it("хештеги, темы и длительность", () => {
    const tags = tagStats(posts);
    assert.equal(tags[0].tag, "#кофе");
    assert.equal(tags[0].posts, 2);
    assert.deepEqual(tags[0].related, ["#утро"]);
    assert.equal(topicStats(posts)[0].topic, "Советы");
    assert.deepEqual(durationBuckets(posts).map((bucket) => bucket.posts), [2, 0, 1]);
  });

  it("корзины графика покрывают период без пропусков", () => {
    const buckets = trendBuckets(posts, { from: "2026-11-01", to: "2026-11-30" });
    assert.equal(buckets[0].from, "2026-11-01");
    assert.equal(buckets.at(-1)!.to, "2026-11-30");
    assert.equal(buckets.reduce((sum, bucket) => sum + bucket.views, 0), 1000);
  });

  it("сводка комментариев и порог надёжности", () => {
    const comments: Comment[] = [
      { id: "c1", postId: "1", author: "", text: "?", addedAt: "", analysis: { sentiment: "neutral", category: "Вопросы о цене", isQuestion: true, lang: "ru", analyzedAt: "" } },
      { id: "c2", postId: "1", author: "", text: "!", addedAt: "", analysis: null },
    ];
    const summary = commentSummary(comments);
    assert.equal(summary.analyzed, 1);
    assert.equal(summary.questions, 1);
    assert.equal(summary.reliable, false);
  });
});

describe("clean stored data", () => {
  it("отбрасывает битые записи и приводит поля", () => {
    assert.equal(cleanAccounts([{ id: "1", handle: "x", platform: "VK" }, null, { id: "2", handle: "y", platform: "TikTok" }]).length, 1);
    const [clean] = cleanPosts([{ id: "1", accountId: "a", date: "2026-11-01", likes: -5, views: "10" }]);
    assert.equal(clean.likes, 0);
    assert.equal(clean.views, null);
    assert.equal(cleanComments([{ id: "1", postId: "p", text: "t", analysis: { sentiment: "angry", category: "x" } }])[0].analysis, null);
  });
});

describe("video draft timeline", () => {
  it("разбирает тайминг сцены и строит шкалу", () => {
    assert.deepEqual(parseSceneTime("5–20 с"), { start: 5, end: 20 });
    assert.equal(parseSceneTime("финал"), null);
    assert.deepEqual(sceneTimeline(["0–5 с", "5–6 с", "непонятно"]), [{ start: 0, end: 5 }, { start: 5, end: 7 }, { start: 7, end: 12 }]);
  });
});

import { expect, test } from "vitest";
import { leaderboardUrl } from "./leaderboard";

test("전체 악기는 instrument를 보내지 않는다", () => {
  expect(leaderboardUrl({ difficulty: "normal", instrument: null, page: 1, size: 10 })).toBe("/api/leaderboard?difficulty=normal&page=1&size=10");
});

test("악기를 고르면 함께 보낸다", () => {
  expect(leaderboardUrl({ difficulty: "hard", instrument: "timpani", page: 2, size: 10 })).toBe("/api/leaderboard?difficulty=hard&page=2&size=10&instrument=timpani");
});

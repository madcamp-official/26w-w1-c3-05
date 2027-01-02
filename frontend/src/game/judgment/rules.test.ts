import { describe, expect, it } from "vitest";
import { gradeOf, type Grade } from "./rules";

describe("100,000점 기준 등급", () => {
  const boundaries: [number, Grade][] = [
    [100000, "S"], [95000, "S"], [94999, "A"], [90000, "A"],
    [89999, "B"], [80000, "B"], [79999, "C"], [70000, "C"],
    [69999, "D"], [60000, "D"], [59999, "F"], [0, "F"],
  ];
  it.each(boundaries)("%i점 → %s", (score, grade) => {
    expect(gradeOf(score)).toBe(grade);
  });
});

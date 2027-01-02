import { describe, expect, it } from "vitest";
import { APPLAUSE, RESULT_DELAY, bowTiming, starersOf } from "./curtain";
import { OTHER_SEATS, violinSeats } from "./scene/layout";

const seats = [...violinSeats(6), ...OTHER_SEATS];

describe("커튼콜", () => {
  it("인내심이 낮을수록 나를 돌아보는 단원이 많다", () => {
    const counts = [90, 70, 50, 30, 10].map((g) => starersOf(g, seats).size);
    expect(counts[0]).toBe(0);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts[4]).toBeLessThan(seats.length);
    expect(starersOf(10, seats).has("conductor")).toBe(false);
  });

  it("결과 창이 뜨기 전에 허리를 숙였다가 편다", () => {
    expect(bowTiming(0)).toEqual({ rise: 0, lean: 0 });
    expect(bowTiming(1.8)).toEqual({ rise: 1, lean: 1 });
    expect(bowTiming(RESULT_DELAY + 0.3).lean).toBe(0);
  });

  it("등급이 낮을수록 객석 반응과 소리가 줄어든다", () => {
    const grades = ["S", "A", "B", "C", "D", "F"] as const;
    const loud = grades.map((g) => (APPLAUSE[g].rate === 0 ? 0 : APPLAUSE[g].sounds.reduce((s, x) => s + x.gain, 0)));
    expect(loud).toEqual([...loud].sort((a, b) => b - a));
    const standing = grades.map((g) => APPLAUSE[g].stand);
    expect(standing).toEqual([...standing].sort((a, b) => b - a));
    expect(APPLAUSE.F.clap).toBeLessThan(APPLAUSE.D.clap);
    expect(APPLAUSE.F.sounds.reduce((sum, sound) => sum + sound.gain, 0)).toBeLessThan(APPLAUSE.D.sounds.reduce((sum, sound) => sum + sound.gain, 0));
  });
});

import { describe, expect, it } from "vitest";
import { fluteOffset } from "../audio/fluteSamples";
import { Judge } from "../judgment/judge";
import { type Difficulty, RULES } from "../judgment/rules";
import { CHART_LENGTH } from "./canonInC";
import { FLUTE_KEYS, fluteCharts } from "./canonFlute";
import { keyNoteOf } from "./keys";
import { laneRect } from "./lanes";

describe.each([
  ["easy", 85],
  ["normal", 137],
  ["hard", 209],
] as [Difficulty, number][])("플루트 악보 %s", (level, count) => {
  const chart = fluteCharts[level];

  it(`음표가 ${count}개이고 곡 길이만큼 빈틈없이 이어진다`, () => {
    expect(chart).toHaveLength(count);
    let at = 0;
    for (const n of chart) {
      expect(n.startTime).toBeCloseTo(at);
      at += n.duration;
    }
    expect(at).toBeCloseTo(CHART_LENGTH);
  });

  it("모든 음에 키와 녹음이 있다", () => {
    for (const n of chart) {
      expect(FLUTE_KEYS.find((k) => k.key === n.key)?.pitch).toBe(n.pitch);
      expect(fluteOffset(n.pitch)).not.toBeNull();
    }
  });

  it("제때 치면 모두 PERFECT이고 만점이다", () => {
    const judge = new Judge(chart, RULES[level]);
    for (const n of chart) expect(judge.press(n.key!, n.startTime)).toMatchObject({ judgment: "PERFECT" });
    expect(judge.score).toBe(100000);
  });
});

describe("플루트 키", () => {
  it("S D F J K L만 받는다", () => {
    expect(["KeyS", "KeyD", "KeyF", "KeyJ", "KeyK", "KeyL"].map((c) => keyNoteOf(c, FLUTE_KEYS)?.name)).toEqual(["솔", "라", "시", "도", "레", "미"]);
    expect(keyNoteOf("KeyA", FLUTE_KEYS)).toBeNull();
    expect(keyNoteOf("Semicolon", FLUTE_KEYS)).toBeNull();
  });

  it("레인 6개가 세 개씩 두 손으로 나뉘어 폭을 채운다", () => {
    const lanes = FLUTE_KEYS.map((k) => laneRect(k.key, 720, FLUTE_KEYS));
    expect(lanes[2].x).toBeCloseTo(lanes[1].x + lanes[1].width);
    expect(lanes[3].x - (lanes[2].x + lanes[2].width)).toBeGreaterThan(lanes[0].width);
    expect(lanes[5].x + lanes[5].width).toBeCloseTo(720);
  });
});

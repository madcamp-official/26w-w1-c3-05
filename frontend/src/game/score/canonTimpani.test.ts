import { describe, expect, it } from "vitest";
import { timpaniOffset } from "../audio/timpaniSamples";
import { Judge } from "../judgment/judge";
import { type Difficulty, RULES } from "../judgment/rules";
import { BEAT, CHART_LENGTH } from "./canonInC";
import { HARMONY, TIMPANI_KEYS, timpaniCharts } from "./canonTimpani";
import { keyNoteOf } from "./keys";
import { laneRect } from "./lanes";

describe.each([
  ["easy", 102],
  ["normal", 148],
  ["hard", 186],
] as [Difficulty, number][])("팀파니 악보 %s", (level, count) => {
  const chart = timpaniCharts[level];

  it(`음표가 ${count}개이고 곡 길이만큼 빈틈없이 이어진다`, () => {
    expect(chart).toHaveLength(count);
    let at = 0;
    for (const n of chart) {
      expect(n.startTime).toBeCloseTo(at);
      at += n.duration;
    }
    expect(at).toBeCloseTo(CHART_LENGTH);
  });

  it("모든 음이 그 순간의 화음에 들고, 칠 북과 녹음이 있다", () => {
    for (const n of chart) {
      const chord = Math.floor(n.startTime / BEAT / 2 + 1e-6);
      if (n.measure <= 32) expect(HARMONY[chord % 8].chord, `${n.measure}마디`).toContain(n.pitch[0]);
      expect(TIMPANI_KEYS.find((k) => k.key === n.key)?.pitch).toBe(n.pitch);
      expect(timpaniOffset(n.pitch, n.roll !== undefined)).not.toBeNull();
    }
  });

  it("제때 치면 모두 PERFECT이고 만점이다", () => {
    const judge = new Judge(chart, RULES[level]);
    for (const n of chart) expect(judge.press(n.key!, n.startTime)).toMatchObject({ judgment: "PERFECT" });
    expect(judge.score).toBe(100000);
  });
});

describe("팀파니 키", () => {
  it("D F J K만 받는다", () => {
    expect(["KeyD", "KeyF", "KeyJ", "KeyK"].map((c) => keyNoteOf(c, TIMPANI_KEYS)?.name)).toEqual(["솔", "라", "도", "파"]);
    expect(keyNoteOf("KeyA", TIMPANI_KEYS)).toBeNull();
  });

  it("레인 4개가 두 손으로 나뉘어 폭을 채운다", () => {
    const lanes = TIMPANI_KEYS.map((k) => laneRect(k.key, 520, TIMPANI_KEYS));
    expect(lanes[1].x).toBeCloseTo(lanes[0].x + lanes[0].width);
    expect(lanes[2].x - (lanes[1].x + lanes[1].width)).toBeGreaterThan(lanes[0].width);
    expect(lanes[3].x + lanes[3].width).toBeCloseTo(520);
  });
});

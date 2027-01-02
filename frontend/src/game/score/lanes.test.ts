import { describe, expect, it } from "vitest";
import { KEY_NOTES } from "./keys";
import { APPROACH, BAND_LINE, laneRect, noteX, noteY } from "./lanes";

describe("떨어지는 노트 위치", () => {
  it("칠 시각에 판정선에 닿고, 그 전에는 위에 있다", () => {
    expect(noteY(5, 5, 300)).toBe(300);
    expect(noteY(5, 5 - APPROACH, 300)).toBe(0);
    expect(noteY(5, 5 - APPROACH / 2, 300)).toBe(150);
  });

  it("가로 레인은 오른쪽 끝에서 나타나 칠 시각에 판정선에 닿는다", () => {
    expect(noteX(5, 5, 900)).toBe(BAND_LINE);
    expect(noteX(5, 5 - APPROACH, 900)).toBe(900);
    expect(noteX(5, 6, 900)).toBeLessThan(BAND_LINE);
  });

  it("레인 8개가 겹치지 않고 폭 안에 놓이며, 두 손 사이는 벌어진다", () => {
    const lanes = KEY_NOTES.map((k) => laneRect(k.key, 730));
    lanes.slice(1).forEach((lane, i) => expect(lane.x).toBeGreaterThanOrEqual(lanes[i].x + lanes[i].width - 1e-6));
    expect(lanes[7].x + lanes[7].width).toBeCloseTo(730);
    expect(lanes[4].x - (lanes[3].x + lanes[3].width)).toBeGreaterThan(lanes[0].width);
  });
});

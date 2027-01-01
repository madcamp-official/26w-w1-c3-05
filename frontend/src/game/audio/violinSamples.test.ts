import { describe, expect, it } from "vitest";
import { chart } from "../score/canonInC";
import { KEY_NOTES } from "../score/keys";
import { SLOT, SOUNDS, type Sound, sampleOf } from "./violinSamples";

describe.each(Object.keys(SOUNDS) as Sound[])("바이올린 음원 %s", (sound) => {
  it("악보의 모든 음은 음원에 있는 높이 그대로 낸다", () => {
    for (const n of chart) {
      expect(sampleOf(sound, n.pitch), n.pitch).toEqual({ offset: SOUNDS[sound].pitches.indexOf(n.pitch) * SLOT, rate: 1 });
    }
  });

  it("자유 연주 음은 가까운 음을 한 음 안에서 옮긴다", () => {
    for (const k of KEY_NOTES) expect(Math.abs(Math.log2(sampleOf(sound, k.pitch).rate))).toBeLessThanOrEqual(2 / 12 + 1e-9);
  });

  it("2분음표와 마지막 온음표가 음원 한 칸보다 짧다", () => {
    expect(Math.max(...chart.map((n) => n.duration))).toBeLessThan(SLOT - 0.6);
  });
});

import { describe, expect, it } from "vitest";
import { percussionOffset } from "../audio/percussionSamples";
import { BAR_COUNT, BEAT } from "./canonInC";
import { PERCUSSION_KEYS, percussionCharts } from "./canonPercussion";

const LEVELS = ["easy", "normal", "hard"] as const;

describe("큰북·심벌즈 악보", () => {
  it("난이도가 높을수록 많이 친다", () => {
    const [easy, normal, hard] = LEVELS.map((level) => percussionCharts[level].length);
    expect(easy).toBeLessThan(normal);
    expect(normal).toBeLessThan(hard);
  });

  it.each(LEVELS)("%s: 두 키의 소리만 쓰고, 곡 안에서 시간순으로 친다", (level) => {
    const chart = percussionCharts[level];
    chart.forEach((note, i) => {
      expect(note.noteId).toBe(i);
      expect(PERCUSSION_KEYS.find((k) => k.key === note.key)!.pitch).toBe(note.pitch);
      expect(percussionOffset(note.pitch)).not.toBeNull();
      expect(note.duration).toBeGreaterThan(0);
      if (i) expect(note.startTime).toBeGreaterThanOrEqual(chart[i - 1].startTime);
    });
    expect(chart.at(-1)!.measure).toBe(BAR_COUNT);
  });

  it.each(LEVELS)("%s: 같은 순간에 같은 키를 두 번 치지 않고, 두 번 사이는 16분음표보다 짧지 않다", (level) => {
    for (const key of PERCUSSION_KEYS) {
      const times = percussionCharts[level].filter((n) => n.key === key.key).map((n) => n.startTime);
      times.slice(1).forEach((t, i) => expect(t - times[i]).toBeGreaterThanOrEqual(BEAT / 4 - 1e-9));
    }
  });
});

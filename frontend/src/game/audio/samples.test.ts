import { describe, expect, it } from "vitest";
import { CHARTS } from "../score/canon";
import { KEY_NOTES } from "../score/keys";
import { pickSource, stretch, subtract } from "./samples";

describe("바이올린 음 고르기", () => {
  it("합주에서 나머지를 빼면 바이올린만 남는다", () => {
    expect([...subtract(new Float32Array([0.5, 0.25]), new Float32Array([0.25, 0.25]))]).toEqual([0.25, 0]);
  });

  it("모든 난이도의 음과 자유 연주 음을 녹음에서 찾을 수 있다", () => {
    const pitches = [...Object.values(CHARTS).flat().map((n) => n.pitch), ...KEY_NOTES.map((k) => k.pitch)];
    for (const pitch of pitches) expect(pickSource(CHARTS.hard, pitch, 0.5), pitch).not.toBeNull();
  });

  it("어려움은 악보의 음을 녹음의 같은 자리에서 가져온다", () => {
    for (const n of CHARTS.hard) expect(pickSource(CHARTS.hard, n.pitch, n.duration, n.startTime)).toBe(n);
  });

  it("긴 음이 필요하면 가까운 짧은 음보다 긴 음을 고른다", () => {
    const at = CHARTS.easy.find((n) => n.measure === 7)!; // 4분음표 레. 녹음의 이 자리는 8분음표다
    const picked = pickSource(CHARTS.hard, at.pitch, at.duration, at.startTime)!;
    expect(picked.duration).toBeGreaterThanOrEqual(at.duration);
  });

  it("짧은 녹음을 늘여도 소리가 끊기거나 커지지 않는다", () => {
    const rate = 8000;
    const wave = Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * 441 * i) / rate));
    const long = stretch(wave, 0, rate * 0.4, rate, rate);
    const window = rate / 100;
    for (let from = 0; from + window <= long.length; from += window) {
      const peak = Math.max(...long.subarray(from, from + window).map(Math.abs));
      expect(peak, `${from}`).toBeGreaterThan(0.9);
      expect(peak).toBeLessThan(1.05);
    }
  });

  it("녹음이 충분히 길면 그대로 잘라 쓴다", () => {
    const wave = new Float32Array([1, 2, 3, 4, 5]);
    expect([...stretch(wave, 1, 4, 3, 1000)]).toEqual([2, 3, 4]);
  });
});

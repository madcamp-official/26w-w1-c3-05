import { describe, expect, it } from "vitest";
import { BEAT } from "./canonInC";
import { directionAt } from "./directions";

const bar = (n: number) => (n - 1) * 4 * BEAT;

describe("directionAt", () => {
  it("시작 전에는 첫 셈여림을 보여 준다", () => {
    expect(directionAt(null)).toEqual({ dynamic: "pp", hairpin: null });
    expect(directionAt(-1)).toEqual({ dynamic: "pp", hairpin: null });
  });

  it("셈여림은 다음 표시가 나올 때까지 이어진다", () => {
    expect(directionAt(bar(9) - 0.01).dynamic).toBe("pp");
    expect(directionAt(bar(9)).dynamic).toBe("p");
    expect(directionAt(bar(13)).dynamic).toBe("mf");
    expect(directionAt(bar(33)).dynamic).toBe("ppp");
  });

  it("헤어핀은 걸친 마디 동안 0에서 1로 자란다", () => {
    expect(directionAt(bar(11) - 0.01).hairpin).toBeNull();
    expect(directionAt(bar(11)).hairpin).toEqual({ type: "cresc", progress: 0 });
    expect(directionAt(bar(12)).hairpin?.progress).toBeCloseTo(0.5);
    expect(directionAt(bar(13)).hairpin).toBeNull();
    expect(directionAt(bar(23)).hairpin?.type).toBe("dim");
  });
});

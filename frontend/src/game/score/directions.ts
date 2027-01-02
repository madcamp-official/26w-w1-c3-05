import { BEAT, DYNAMICS, HAIRPINS } from "./canonInC";

/** 4/4 한 마디의 길이(초) */
const BAR = 4 * BEAT;

export type Direction = {
  /** 지금 지켜야 할 셈여림 */
  dynamic: string;
  /** 지금 걸쳐 있는 크레셴도·디미누엔도. progress는 0~1 */
  hairpin: { type: "cresc" | "dim"; progress: number } | null;
};

/** 바이올린 악보에서 시각 time(초)에 해당하는 연주 지시. 시작 전(null, 음수)은 첫 마디로 본다 */
export function directionAt(time: number | null): Direction {
  const t = Math.max(0, time ?? 0);
  const bar = Math.floor(t / BAR) + 1;
  const since = Math.max(...Object.keys(DYNAMICS).map(Number).filter((from) => from <= bar));
  const h = HAIRPINS.find((x) => bar >= x.from && bar <= x.to);
  return {
    dynamic: DYNAMICS[since],
    hairpin: h ? { type: h.type, progress: (t - (h.from - 1) * BAR) / ((h.to - h.from + 1) * BAR) } : null,
  };
}

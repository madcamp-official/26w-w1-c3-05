import type { Backing } from "../audio/violinSynth";
import { BEAT } from "./canonInC";

/** 시작 전에 세어 주는 박 수 */
export const COUNT_IN = 4;

/** 쉬는 마디에서 박을 세어 주는 소리. 시각은 시작 지점이 0이다. 다른 악기는 녹음(ViolinSynth)이 낸다. */
export const countIn: Backing[] = Array.from({ length: COUNT_IN }, (_, i) => ({
  pitch: "C6",
  time: (i - COUNT_IN) * BEAT,
  duration: 0.05,
  gain: 0.5,
  type: "sine",
}));

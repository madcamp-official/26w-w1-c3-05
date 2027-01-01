import type { Backing } from "../audio/violinSynth";
import { BAR_COUNT, BEAT } from "./canonInC";

/** 캐논의 반복 화음 진행(C G Am Em F C F G)의 근음. 2박에 하나씩 */
const GROUND = ["C3", "G3", "A3", "E3", "F3", "C3", "F3", "G3"];

/** 시작 전에 세어 주는 박 수 */
export const COUNT_IN = 4;

/** 박자를 잡아 주는 임시 반주. 다른 악기 파트가 생기면 바꾼다. */
export const backing: Backing[] = (() => {
  const events: Backing[] = [];
  const tick = (time: number, gain: number) => events.push({ pitch: "C6", time, duration: 0.05, gain, type: "sine" });
  for (let i = COUNT_IN; i > 0; i--) tick(-i * BEAT, 0.5);
  const beats = (BAR_COUNT - 1) * 4;
  for (let beat = 0; beat < beats; beat++) {
    tick(beat * BEAT, 0.07);
    if (beat % 2 === 0) events.push({ pitch: GROUND[(beat / 2) % GROUND.length], time: beat * BEAT, duration: 2 * BEAT, gain: 0.45, type: "triangle" });
  }
  events.push({ pitch: "C3", time: beats * BEAT, duration: 4 * BEAT, gain: 0.5, type: "triangle" });
  return events;
})();

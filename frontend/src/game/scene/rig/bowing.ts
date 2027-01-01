import { MathUtils } from "three";
import type { Note } from "../../score/types";

export type Fingering = { string: 0 | 1 | 2 | 3; finger: 0 | 1 | 2 | 3 | 4 };

/** 바이올린 1포지션 운지. string 0=G, 1=D, 2=A, 3=E / finger 0=개방현 */
const FINGERING: Record<string, Fingering> = {
  G3: { string: 0, finger: 0 }, A3: { string: 0, finger: 1 }, B3: { string: 0, finger: 2 }, "C#4": { string: 0, finger: 3 },
  C4: { string: 0, finger: 3 }, D4: { string: 1, finger: 0 }, E4: { string: 1, finger: 1 }, F4: { string: 1, finger: 2 }, "F#4": { string: 1, finger: 2 }, G4: { string: 1, finger: 3 },
  A4: { string: 2, finger: 0 }, B4: { string: 2, finger: 1 }, C5: { string: 2, finger: 2 }, "C#5": { string: 2, finger: 2 }, D5: { string: 2, finger: 3 },
  E5: { string: 3, finger: 0 }, F5: { string: 3, finger: 1 }, "F#5": { string: 3, finger: 1 }, G5: { string: 3, finger: 2 }, A5: { string: 3, finger: 3 }, B5: { string: 3, finger: 4 },
  // 1포지션보다 높은 음은 새끼손가락 모양으로 보여준다
  "C#6": { string: 3, finger: 4 }, D6: { string: 3, finger: 4 },
};

export const fingeringOf = (pitch: string): Fingering => FINGERING[pitch] ?? { string: 2, finger: 0 };

/** 활털이 줄에 닿는 지점. 0은 손잡이 쪽, 1은 활 끝이다. 팔 길이 때문에 끝까지 쓰지 않는다. */
export const BOW_MIN = 0.1;
export const BOW_MAX = 0.6;

export type BowStroke = { start: number; end: number; from: number; to: number; note: Note };

/** 음표마다 활 방향을 바꾸고, 긴 음일수록 활을 길게 쓰도록 미리 계산한다. */
export function planBowing(score: Note[]): BowStroke[] {
  let at = BOW_MIN + 0.05;
  let direction = 1;
  return score
    .filter((n) => !n.isRest)
    .map((note) => {
      const length = MathUtils.clamp(0.16 + note.duration * 0.24, 0.16, BOW_MAX - BOW_MIN);
      const from = at;
      let to = from + direction * length;
      if (to > BOW_MAX || to < BOW_MIN) to = MathUtils.clamp(to, BOW_MIN, BOW_MAX);
      direction *= -1;
      at = to;
      return { start: note.startTime, end: note.startTime + note.duration, from, to, note };
    });
}

/** 현재 시각에 걸친 활 동작을 이진 탐색으로 찾는다. */
export function strokeAt(strokes: BowStroke[], time: number): BowStroke | null {
  let lo = 0;
  let hi = strokes.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = strokes[mid];
    if (time < s.start) hi = mid - 1;
    else if (time >= s.end) lo = mid + 1;
    else return s;
  }
  return null;
}

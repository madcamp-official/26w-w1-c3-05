import { CYMBAL, DRUM } from "../audio/percussionSamples";
import type { Difficulty } from "../judgment/rules";
import { BAR_COUNT, BEAT, type ChartNote, type NoteValue } from "./canonInC";
import type { KeyNote } from "./keys";

/** 왼손은 큰북, 오른손은 심벌 */
export const PERCUSSION_KEYS: KeyNote[] = [
  { key: "F", name: "쿵", pitch: DRUM },
  { key: "J", name: "챙", pitch: CYMBAL },
];

/**
 * 큰북·심벌즈 악보. 원곡에는 타악기가 없어 캐논의 빠르기와 셈여림에 맞춰 새로 썼다.
 * 한 마디를 같은 길이의 칸으로 나눠 적는다. D는 큰북, C는 심벌, X는 둘 다, 점은 쉼이다.
 * 8칸이면 한 칸이 8분음표, 16칸이면 16분음표다.
 */
type Bars = Record<Difficulty, string[]>;
type Section = { bars: number; level: number; rhythm: Bars };

/** rhythm의 마디들을 차례로 되풀이한다 */
const SECTIONS: Section[] = [
  // 1~4마디: 여리게 시작한다
  { bars: 4, level: 0.6, rhythm: { easy: ["D......."], normal: ["D...D..."], hard: ["D...D..."] } },
  // 5~8
  { bars: 4, level: 0.7, rhythm: { easy: ["D...C..."], normal: ["D...C..."], hard: ["D...C...", "D...C.C."] } },
  // 9~12
  { bars: 4, level: 0.85, rhythm: { easy: ["D...C..."], normal: ["D.D.C...", "D...C.C."], hard: ["D.DDC...", "D.D.C.CC"] } },
  // 13~20: 절정. 첫 박은 둘을 함께 친다
  {
    bars: 8,
    level: 1,
    rhythm: {
      easy: ["X...C...", "D...C...", "D.D.C...", "D...C..."],
      normal: ["X.D.C.D.", "D.C.DDC.", "D.D.C.D.", "DDC.D.C."],
      hard: ["X.DDC.D.", "D.C.D.DDC...C.C.", "D.DDC.D.", "DDC.DDC.D.D.CCCC"],
    },
  },
  // 21~24
  { bars: 4, level: 0.85, rhythm: { easy: ["X...C...", "D...C...", "D...C...", "D...C..."], normal: ["X...C...", "D.D.C...", "D...C...", "D.D.C..."], hard: ["X.D.C...", "D.D.C.C.", "D.D.C...", "D.D.C.CC"] } },
  // 25~28
  { bars: 4, level: 0.7, rhythm: { easy: ["D......."], normal: ["D...C..."], hard: ["D...C...", "D...C.C."] } },
  // 29~32: 잦아든다
  { bars: 4, level: 0.6, rhythm: { easy: ["D......."], normal: ["D......."], hard: ["D...C..."] } },
  // 33: 마지막 한 번
  { bars: 1, level: 0.9, rhythm: { easy: ["X......."], normal: ["X......."], hard: ["X......."] } },
];

const VALUES: [number, NoteValue][] = [[4, "w"], [2, "h"], [1, "4"], [0.5, "8"], [0, "16"]];

function build(level: Difficulty): ChartNote[] {
  const strikes: { beat: number; key: KeyNote; level: number }[] = [];
  let bar = 0;
  for (const section of SECTIONS) {
    const rhythms = section.rhythm[level];
    for (let i = 0; i < section.bars; i++, bar++) {
      const cells = rhythms[i % rhythms.length];
      [...cells].forEach((cell, at) => {
        if (cell === ".") return;
        const beat = bar * 4 + (at * 4) / cells.length;
        for (const key of PERCUSSION_KEYS) {
          const hit = cell === "X" || cell === (key.pitch === DRUM ? "D" : "C");
          if (hit) strikes.push({ beat, key, level: section.level });
        }
      });
    }
  }
  return strikes.map(({ beat, key, level }, noteId) => {
    // 길이는 다음에 칠 때까지다
    const beats = (strikes.find((s) => s.beat > beat)?.beat ?? BAR_COUNT * 4) - beat;
    return {
      noteId,
      key: key.key,
      pitch: key.pitch,
      sounds: [{ pitch: key.pitch, offset: 0, duration: beats * BEAT }],
      startTime: beat * BEAT,
      duration: beats * BEAT,
      measure: Math.floor(beat / 4) + 1,
      isRest: false,
      value: VALUES.find(([min]) => beats >= min)![1],
      beat: beat % 4,
      level,
    };
  });
}

export const percussionCharts: Record<Difficulty, ChartNote[]> = { easy: build("easy"), normal: build("normal"), hard: build("hard") };

import type { Difficulty } from "../judgment/rules";
import { keyOfPitch } from "./keys";
import type { Note } from "./types";

/**
 * 파헬벨 캐논 V1 Grand Hall의 바이올린 악보(D장조, 17마디, ♩=72).
 * data/canon 악보.pdf를 옮긴 것이고 public/audio/canon-v1의 녹음과 마디가 맞는다.
 * 한 칸이 한 마디이고, w=온음표 q=4분음표 8=8분음표다. 빈 칸은 바이올린이 쉬는 마디다.
 */
const INTRO = ["", ""];
const THEME = ["F#5q E5q D5q C#5q", "B4q A4q B4q C#5q", "D5q C#5q B4q A4q", "G4q F#4q G4q E4q"];

const BARS: Record<Difficulty, string[]> = {
  easy: [
    ...INTRO,
    ...THEME,
    "D5q A5q F#5q F#5q",
    "D5q D5q G5q A5q",
    "F#5q E5q D5q A5q",
    "G5q F#5q E5q E5q",
    "F#5q C#6q B5q A5q",
    "G5q D6q B5q A5q",
    "D6q C#6q B5q C#6q",
    "B5q A5q G5q C#6q",
    "D6q A5q F#5q C#5q",
    "B4q F#5q G5q C#5q",
    "D5w",
  ],
  normal: [
    ...INTRO,
    ...THEME,
    "D5q A5:8 G5:8 F#5q F#5:8 E5:8",
    "D5q D5:8 A5:8 G5q A5:8 G5:8",
    "F#5q E5:8 C#5:8 D5q A5:8 F#5:8",
    "G5q F#5:8 D5:8 E5q E5:8 C#5:8",
    "F#5q C#6:8 A5:8 B5q A5:8 F#5:8",
    "G5q D6:8 A5:8 B5q A5:8 C#6:8",
    "D6q C#6:8 A5:8 B5q C#6:8 A5:8",
    "B5q A5:8 F#5:8 G5q C#6:8 A5:8",
    "D6q A5:8 E5:8 F#5q C#5:8 A4:8",
    "B4q F#5:8 A5:8 G5q C#5:8 E5:8",
    "D5w",
  ],
  // 녹음 속 바이올린이 연주하는 음과 같다
  hard: [
    ...INTRO,
    ...THEME,
    "D5:8 F#5:8 A5:8 G5:8 F#5:8 D5:8 F#5:8 E5:8",
    "D5:8 B4:8 D5:8 A5:8 G5:8 B5:8 A5:8 G5:8",
    "F#5:8 D5:8 E5:8 C#5:8 D5:8 F#5:8 A5:8 F#5:8",
    "G5:8 D5:8 F#5:8 D5:8 E5:8 D5:8 E5:8 C#5:8",
    "F#5:8 A5:8 C#6:8 A5:8 B5:8 F#5:8 A5:8 F#5:8",
    "G5:8 B5:8 D6:8 A5:8 B5:8 G5:8 A5:8 C#6:8",
    "D6:8 A5:8 C#6:8 A5:8 B5:8 D6:8 C#6:8 A5:8",
    "B5:8 G5:8 A5:8 F#5:8 G5:8 B5:8 C#6:8 A5:8",
    "D6:8 C#6:8 A5:8 E5:8 F#5:8 D5:8 C#5:8 A4:8",
    "B4:8 D5:8 F#5:8 A5:8 G5:8 E5:8 C#5:8 E5:8",
    "D5w",
  ],
};

const BEATS = { w: 4, q: 1, "8": 0.5 } as const;
export type NoteValue = keyof typeof BEATS;
export type ChartNote = Note & { value: NoteValue; beat: number };

export const BPM = 72;
export const BEAT = 60 / BPM;
export const BAR = 4 * BEAT;
export const BAR_COUNT = BARS.hard.length;
/** 악보의 줄 나눔. [첫 마디, 끝 마디] */
export const LINES: [number, number][] = [[1, 4], [5, 8], [9, 12], [13, 17]];
export const CHART_LENGTH = BAR_COUNT * BAR;

function parse(bars: string[]) {
  const notes: ChartNote[] = [];
  bars.forEach((bar, i) => {
    let beat = 0;
    for (const token of bar.split(" ").filter(Boolean)) {
      const [, pitch, value] = /^([A-G]#?\d):?(w|q|8)$/.exec(token)! as unknown as [string, string, NoteValue];
      const duration = BEATS[value] * BEAT;
      notes.push({
        noteId: notes.length,
        key: keyOfPitch(pitch),
        pitch,
        sounds: [{ pitch, offset: 0, duration }],
        startTime: i * BAR + beat * BEAT,
        duration,
        measure: i + 1,
        isRest: false,
        value,
        beat,
      });
      beat += BEATS[value];
    }
  });
  return notes;
}

export const CHARTS: Record<Difficulty, ChartNote[]> = { easy: parse(BARS.easy), normal: parse(BARS.normal), hard: parse(BARS.hard) };

/** 바이올린이 처음 들어오는 시각. 그 전 네 박을 세어 준다 */
export const ENTRY = CHARTS.hard[0].startTime;
export const COUNT_IN = 4;

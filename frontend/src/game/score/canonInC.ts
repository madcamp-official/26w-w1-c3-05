import { keyOfPitch } from "./keys";
import type { Note } from "./types";

/**
 * 파헬벨 캐논 바이올린 선율(조표 없는 C장조). 팀에서 정한 악보를 음표 데이터로 옮긴 것이다.
 * 악보 이미지는 저장소에 넣지 않고 화면에서 이 데이터로 다시 그린다.
 * 한 칸이 한 마디이고, w=온음표 h=2분음표 8=8분음표 16=16분음표다.
 */
const BARS = [
  "C5h B4h", "A4h G4h", "F4h E4h", "F4h G4h", "C5h B4h", "A4h G4h", "F4h E4h",
  "F4h G4h",
  "C5:8 B4:8 C5:8 E4:8 G4:8 D4:8 G4:8 F4:8",
  "E4:8 C5:8 B4:8 A4:8 B4:8 E5:8 G5:8 A5:8",
  "F5:8 E5:8 D5:8 F5:8 E5:8 D5:8 C5:8 B4:8",
  "A4:8 G4:8 F4:8 E4:8 D4:8 G4:8 B4:8 D5:8",
  "G5:8 E5:16 F5:16 G5:8 E5:16 F5:16 G5:16 G4:16 A4:16 B4:16 C5:16 D5:16 E5:16 F5:16",
  "E5:8 C5:16 D5:16 E5:8 E4:16 F4:16 G4:16 A4:16 G4:16 F4:16 G4:16 A4:16 B4:16 C5:16",
  "A4:8 C5:16 B4:16 C5:8 G4:16 F4:16 E4:16 G4:16 A4:16 B4:16 C5:16 B4:16 A4:16 G4:16",
  "F4:8 A4:16 G4:16 F4:8 G4:16 A4:16 B4:16 G4:16 A4:16 B4:16 C5:16 D5:16 E5:16 F5:16",
  "G5:8 E5:16 F5:16 G5:8 E5:16 F5:16 G5:16 G4:16 A4:16 B4:16 C5:16 D5:16 E5:16 F5:16",
  "E5:8 C5:16 D5:16 E5:8 E4:16 F4:16 G4:16 A4:16 G4:16 F4:16 G4:16 C5:16 B4:16 C5:16",
  "A4:8 C5:16 B4:16 A4:8 G4:16 F4:16 G4:16 F4:16 E4:16 F4:16 G4:16 A4:16 B4:16 C5:16",
  "A4:8 C5:16 B4:16 C5:8 B4:16 C5:16 B4:16 G4:16 A4:16 B4:16 C5:16 D5:16 E5:16 D5:16",
  "C5:8 B4:8 C5:8 E4:8 G4:8 D4:8 G4:8 F4:8",
  "E4:8 C5:8 B4:8 A4:8 B4:8 E5:8 G5:8 A5:8",
  "F5:8 E5:8 D5:8 F5:8 E5:8 D5:8 C5:8 B4:8",
  "A4:8 G4:8 F4:8 E4:8 D4:8 G4:8 B4:8 D5:8",
  "E5h D5h",
  "C5h B4h", "A4h G4h", "A4h B4h", "E5h D5h",
  "C5h B4h", "A4h G4h", "A4h B4h", "C5w",
];

const BEATS = { w: 4, h: 2, "8": 0.5, "16": 0.25 } as const;
export type NoteValue = keyof typeof BEATS;
export type ChartNote = Note & { value: NoteValue; beat: number };

export const CHART_ID = "canon-hard-v1";
export const BPM = 66;
export const BEAT = 60 / BPM;

export const BAR_COUNT = BARS.length;
/** 원본 악보의 줄 나눔. [첫 마디, 끝 마디] */
export const LINES: [number, number][] = [[1, 7], [8, 11], [12, 14], [15, 17], [18, 20], [21, 25], [26, 29], [30, 33]];
export const DOUBLE_BAR_AFTER = [12, 20];
export const DYNAMICS: Record<number, string> = { 1: "pp", 9: "p", 13: "mf", 21: "p", 25: "pp", 33: "ppp" };
/** 셈여림 기호. from 마디 첫 음부터 to 마디 끝 음까지 */
export const HAIRPINS: { from: number; to: number; type: "cresc" | "dim" }[] = [
  { from: 11, to: 12, type: "cresc" },
  { from: 20, to: 20, type: "dim" },
  { from: 23, to: 24, type: "dim" },
];

export const chart: ChartNote[] = (() => {
  const notes: ChartNote[] = [];
  let at = 0;
  BARS.forEach((bar, i) => {
    let beat = 0;
    for (const token of bar.split(" ")) {
      const [, pitch, value] = /^([A-G]\d):?(w|h|8|16)$/.exec(token)! as unknown as [string, string, NoteValue];
      const duration = BEATS[value] * BEAT;
      notes.push({
        noteId: notes.length,
        key: keyOfPitch(pitch),
        pitch,
        sounds: [{ pitch, offset: 0, duration }],
        startTime: at * BEAT,
        duration,
        measure: i + 1,
        isRest: false,
        value,
        beat,
      });
      at += BEATS[value];
      beat += BEATS[value];
    }
  });
  return notes;
})();

export const CHART_LENGTH = chart.reduce((end, n) => Math.max(end, n.startTime + n.duration), 0);

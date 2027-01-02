import type { Difficulty } from "../judgment/rules";
import { keyOfPitch } from "./keys";
import type { Note } from "./types";

/**
 * 파헬벨 캐논 바이올린 선율(조표 없는 C장조). 팀에서 정한 악보를 음표 데이터로 옮긴 것이다.
 * 악보 이미지는 저장소에 넣지 않고 화면에서 이 데이터로 다시 그린다.
 * 쉬움과 보통은 치는 음을 줄이고 나머지를 자동으로 연주해 준다(easyChart, chart).
 * 한 칸이 한 마디이고, w=온음표 h=2분음표 8=8분음표 16=16분음표다. 4분음표는 쉬움 악보에만 있다.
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

const BEATS = { w: 4, h: 2, "4": 1, "8": 0.5, "16": 0.25 } as const;
export type NoteValue = keyof typeof BEATS;
export type ChartNote = Note & {
  value: NoteValue;
  beat: number;
  /** 팀파니 롤. 한 번 눌러 음 길이만큼 굴리고, 점점 세게 또는 여리게 친다 */
  roll?: "cresc" | "dim";
  /** 팀파니를 치는 세기. 0~1이고 없으면 1 */
  level?: number;
};

export const BPM = 66;
export const BEAT = 60 / BPM;

export const BAR_COUNT = BARS.length;
/** 원본 악보의 줄 나눔. [첫 마디, 끝 마디] */
export const LINES: [number, number][] = [[1, 7], [8, 11], [12, 14], [15, 17], [18, 20], [21, 25], [26, 29], [30, 33]];
/** 곡 첫머리의 빠르기말 */
export const TEMPO = "Maestoso";
export const DOUBLE_BAR_AFTER = [12, 20];
export const DYNAMICS: Record<number, string> = { 1: "pp", 9: "p", 13: "mf", 21: "p", 25: "pp", 33: "ppp" };
/** 셈여림 기호. from 마디 첫 음부터 to 마디 끝 음까지 */
export const HAIRPINS: { from: number; to: number; type: "cresc" | "dim" }[] = [
  { from: 11, to: 12, type: "cresc" },
  { from: 20, to: 20, type: "dim" },
  { from: 23, to: 24, type: "dim" },
];

function build(bars: string[]): ChartNote[] {
  const notes: ChartNote[] = [];
  let at = 0;
  bars.forEach((bar, i) => {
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
}

export const originalChart = build(BARS);

const onEighth = (n: ChartNote) => Number.isInteger(n.beat * 2);
/**
 * 보통이 치는 악보. 8분음표 자리의 음만 치므로 16분음표 쌍은 앞 음을 치고,
 * 소리는 16분음표 길이로 내서 뒤 음(autoNotes)이 이어지게 한다.
 */
export const chart: ChartNote[] = originalChart
  .filter(onEighth)
  .map((n, noteId) => (n.value === "16" ? { ...n, noteId, value: "8", duration: BEATS["8"] * BEAT } : { ...n, noteId }));
/** 보통에서 대신 연주해 주는 16분음표 쌍의 뒤 음 */
export const autoNotes = originalChart.filter((n) => !onEighth(n));

/** 첫째·셋째 박. 쉬움은 이 박만 8분음표 두 개로 치고, 둘째·넷째 박은 4분음표 하나로 친다 */
const onStrongBeat = (n: ChartNote) => Math.floor(n.beat) % 2 === 0;
const inEasy = (n: ChartNote) => Number.isInteger(n.beat) || (onEighth(n) && onStrongBeat(n));
/**
 * 쉬움이 치는 악보. 보통의 8분음표 가운데 절반쯤을 4분음표로 묶었다.
 * 소리는 원본 길이로 내서 나머지 음(easyAutoNotes)이 이어지게 한다.
 */
export const easyChart: ChartNote[] = originalChart.filter(inEasy).map((n, noteId) => {
  if (n.value !== "8" && n.value !== "16") return { ...n, noteId };
  const value = onStrongBeat(n) ? "8" : "4";
  return { ...n, noteId, value, duration: BEATS[value] * BEAT };
});
/** 쉬움에서 대신 연주해 주는 음 */
export const easyAutoNotes = originalChart.filter((n) => !inEasy(n));

export const chartOf = (level: Difficulty) => ({ easy: easyChart, normal: chart, hard: originalChart })[level];
export const autoNotesOf = (level: Difficulty) => ({ easy: easyAutoNotes, normal: autoNotes, hard: [] })[level];

export const CHART_LENGTH = chart.reduce((end, n) => Math.max(end, n.startTime + n.duration), 0);

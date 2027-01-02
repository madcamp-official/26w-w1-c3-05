import type { Difficulty } from "../judgment/rules";
import { BEAT, type ChartNote, type NoteValue } from "./canonInC";
import type { KeyNote } from "./keys";

/** 북 네 개. 낮은 북이 왼쪽이다 */
export const TIMPANI_KEYS: KeyNote[] = [
  { key: "D", name: "솔", pitch: "G2" },
  { key: "F", name: "라", pitch: "A2" },
  { key: "J", name: "도", pitch: "C3" },
  { key: "K", name: "파", pitch: "F3" },
];

/**
 * 팀파니 악보. 편곡 악보를 옮긴 것이 아니라 캐논의 저음 진행으로 새로 썼다.
 * 화음은 두 박마다 바뀌고 네 마디에 한 바퀴 돈다. root는 저음, other는 같은 화음 안의 다른 북이다.
 * 미(E)에 맞춘 북이 없어서 Em 자리의 저음은 같은 화음의 솔로 친다.
 */
export const HARMONY = [
  { chord: "CEG", root: "C3", other: "G2" },
  { chord: "GBD", root: "G2", other: "G2" },
  { chord: "ACE", root: "A2", other: "C3" },
  { chord: "EGB", root: "G2", other: "G2" },
  { chord: "FAC", root: "F3", other: "C3" },
  { chord: "CEG", root: "C3", other: "G2" },
  { chord: "FAC", root: "F3", other: "A2" },
  { chord: "GBD", root: "G2", other: "G2" },
];
const CHORDS = 64;

/** 두 박 동안의 리듬. "R4"는 root를 4분음표로, "O8"은 other를 8분음표로 친다. 롤은 한 번 눌러 끝까지 굴린다 */
const ROLL = "R~";
const VALUES: Record<string, { value: NoteValue; beats: number }> = {
  "2": { value: "h", beats: 2 },
  "4": { value: "4", beats: 1 },
  "8": { value: "8", beats: 0.5 },
  "16": { value: "16", beats: 0.25 },
  "~": { value: "h", beats: 2 },
};

type Section = { from: number; level: number; rhythm: Record<Difficulty, [string, string]> };
const same = (rhythm: string): [string, string] => [rhythm, rhythm];
/** 마디 구간마다 치는 세기(악보의 셈여림을 따른다)와 [마디의 앞 두 박, 뒤 두 박]의 리듬 */
const SECTIONS: Section[] = [
  { from: 1, level: 0.75, rhythm: { easy: same("R2"), normal: same("R2"), hard: same("R2") } },
  { from: 5, level: 0.75, rhythm: { easy: same("R2"), normal: same("R4 O4"), hard: same("R4 O4") } },
  { from: 9, level: 0.85, rhythm: { easy: same("R4 O4"), normal: same("R4 R8 O8"), hard: same("R8 R8 O8 O8") } },
  {
    from: 13,
    level: 1,
    rhythm: { easy: ["R4 O4", "R4 O8 O8"], normal: ["R8 R8 O4", "R8 R8 O8 O8"], hard: ["R8 R16 R16 O8 O8", "R8 R8 O16 O16 O8"] },
  },
  { from: 21, level: 0.85, rhythm: { easy: same("R4 O4"), normal: same("R4 R8 O8"), hard: same("R4 R8 O8") } },
  { from: 25, level: 0.75, rhythm: { easy: same("R2"), normal: same("R4 O4"), hard: same("R4 O4") } },
  { from: 29, level: 0.7, rhythm: { easy: same("R2"), normal: same("R2"), hard: same("R4 O4") } },
];
/** 뒤 두 박을 롤로 채워 다음 구간으로 넘기는 마디 */
const ROLL_BARS = [12, 20];

function build(level: Difficulty): ChartNote[] {
  const notes: ChartNote[] = [];
  const add = (beat: number, pitch: string, value: NoteValue, beats: number, level: number, roll?: ChartNote["roll"]) =>
    notes.push({
      noteId: notes.length,
      key: TIMPANI_KEYS.find((k) => k.pitch === pitch)!.key,
      pitch,
      sounds: [{ pitch, offset: 0, duration: beats * BEAT }],
      startTime: beat * BEAT,
      duration: beats * BEAT,
      measure: Math.floor(beat / 4) + 1,
      isRest: false,
      value,
      beat: beat % 4,
      level,
      roll,
    });
  for (let i = 0; i < CHORDS; i++) {
    const { root, other } = HARMONY[i % HARMONY.length];
    const bar = Math.floor(i / 2) + 1;
    const section = SECTIONS.filter((s) => s.from <= bar).at(-1)!;
    const rhythm = ROLL_BARS.includes(bar) && i % 2 === 1 ? ROLL : section.rhythm[level][i % 2];
    let beat = i * 2;
    for (const token of rhythm.split(" ")) {
      const { value, beats } = VALUES[token.slice(1)];
      add(beat, token[0] === "R" ? root : other, value, beats, section.level, token === ROLL ? "cresc" : undefined);
      beat += beats;
    }
  }
  add(CHORDS * 2, "C3", "w", 4, 0.7, "dim");
  return notes;
}

export const timpaniCharts: Record<Difficulty, ChartNote[]> = { easy: build("easy"), normal: build("normal"), hard: build("hard") };

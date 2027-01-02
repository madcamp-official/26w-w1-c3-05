import type { Difficulty } from "../judgment/rules";
import { BEAT, type ChartNote, type NoteValue } from "./canonInC";
import type { KeyNote } from "./keys";

/** 키 여섯 개. 낮은 음이 왼쪽이다. 캐논 플루트 선율에는 파가 없다 */
export const FLUTE_KEYS: KeyNote[] = [
  { key: "S", name: "솔", pitch: "G4" },
  { key: "D", name: "라", pitch: "A4" },
  { key: "F", name: "시", pitch: "B4" },
  { key: "J", name: "도", pitch: "C5" },
  { key: "K", name: "레", pitch: "D5" },
  { key: "L", name: "미", pitch: "E5" },
];

/**
 * 플루트 악보. 바이올린 선율 위에서 "미 레 도 시 라 솔 라 시" 주제를 불고, 그 주제를 잘게 나눠 변주한다.
 * 화음 여덟 개(C G Am Em F C F G)가 두 박씩 네 마디에 돌고, 아래 배열의 한 칸이 화음 하나(두 박)다.
 * 앞의 C5는 도, :4는 4분음표이고 :h :8 :16도 같은 뜻이다.
 */
const PHRASES = {
  /** 주제 */
  theme: ["E5:h", "D5:h", "C5:h", "B4:h", "A4:h", "G4:h", "A4:h", "B4:h"],
  /** 주제 음과 같은 화음의 음 하나 */
  quarter: ["E5:4 C5:4", "D5:4 B4:4", "C5:4 A4:4", "B4:4 G4:4", "A4:4 C5:4", "G4:4 C5:4", "A4:4 C5:4", "B4:4 D5:4"],
  eighth: [
    "E5:8 D5:8 C5:8 D5:8",
    "D5:8 C5:8 B4:8 C5:8",
    "C5:8 B4:8 A4:8 B4:8",
    "B4:8 A4:8 G4:8 B4:8",
    "A4:8 B4:8 C5:8 A4:8",
    "G4:8 A4:8 C5:8 B4:8",
    "A4:8 B4:8 C5:8 D5:8",
    "B4:8 C5:8 D5:8 B4:8",
  ],
  sixteenth: [
    "E5:8 C5:16 D5:16 E5:8 D5:16 C5:16",
    "D5:8 B4:16 C5:16 D5:8 C5:16 B4:16",
    "C5:8 A4:16 B4:16 C5:8 B4:16 A4:16",
    "B4:8 G4:16 A4:16 B4:8 A4:16 G4:16",
    "A4:8 B4:16 C5:16 A4:8 B4:16 C5:16",
    "G4:8 A4:16 B4:16 C5:8 B4:16 C5:16",
    "A4:8 B4:16 C5:16 A4:8 C5:16 D5:16",
    "D5:8 C5:16 B4:16 D5:8 B4:16 D5:16",
  ],
};
type Phrase = keyof typeof PHRASES;

const BEATS: Record<string, number> = { h: 2, "4": 1, "8": 0.5, "16": 0.25 };
const CHORDS = 64;

type Section = { from: number; rhythm: Record<Difficulty, [Phrase, Phrase]> };
const same = (phrase: Phrase): [Phrase, Phrase] => [phrase, phrase];
/** 마디 구간마다 [마디의 앞 두 박, 뒤 두 박]의 변주 */
const SECTIONS: Section[] = [
  { from: 1, rhythm: { easy: same("theme"), normal: same("theme"), hard: same("theme") } },
  { from: 5, rhythm: { easy: same("theme"), normal: same("quarter"), hard: same("quarter") } },
  { from: 9, rhythm: { easy: ["quarter", "theme"], normal: ["eighth", "quarter"], hard: same("eighth") } },
  { from: 13, rhythm: { easy: same("quarter"), normal: ["eighth", "quarter"], hard: ["sixteenth", "eighth"] } },
  { from: 21, rhythm: { easy: same("theme"), normal: same("quarter"), hard: same("eighth") } },
  { from: 25, rhythm: { easy: same("theme"), normal: same("quarter"), hard: ["eighth", "quarter"] } },
  { from: 29, rhythm: { easy: same("theme"), normal: same("theme"), hard: same("quarter") } },
];

function build(level: Difficulty): ChartNote[] {
  const notes: ChartNote[] = [];
  const add = (beat: number, pitch: string, value: NoteValue, beats: number) =>
    notes.push({
      noteId: notes.length,
      key: FLUTE_KEYS.find((k) => k.pitch === pitch)!.key,
      pitch,
      sounds: [{ pitch, offset: 0, duration: beats * BEAT }],
      startTime: beat * BEAT,
      duration: beats * BEAT,
      measure: Math.floor(beat / 4) + 1,
      isRest: false,
      value,
      beat: beat % 4,
    });
  for (let i = 0; i < CHORDS; i++) {
    const bar = Math.floor(i / 2) + 1;
    const section = SECTIONS.filter((s) => s.from <= bar).at(-1)!;
    let beat = i * 2;
    for (const token of PHRASES[section.rhythm[level][i % 2]][i % 8].split(" ")) {
      const [pitch, value] = token.split(":") as [string, NoteValue];
      add(beat, pitch, value, BEATS[value]);
      beat += BEATS[value];
    }
  }
  add(CHORDS * 2, "E5", "w", 4);
  return notes;
}

export const fluteCharts: Record<Difficulty, ChartNote[]> = { easy: build("easy"), normal: build("normal"), hard: build("hard") };

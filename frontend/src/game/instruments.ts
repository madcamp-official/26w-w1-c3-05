import type { Difficulty } from "./judgment/rules";
import { type ChartNote, autoNotesOf, chartOf, originalChart } from "./score/canonInC";
import { FLUTE_KEYS, fluteCharts } from "./score/canonFlute";
import { PERCUSSION_KEYS, percussionCharts } from "./score/canonPercussion";
import { TIMPANI_KEYS, timpaniCharts } from "./score/canonTimpani";
import { KEY_NOTES, type KeyNote } from "./score/keys";

export type Instrument = "violin" | "flute" | "timpani" | "percussion";

/** 내가 연주할 수 있는 악기마다의 키, 악보, 대신 연주해 주는 바이올린 음 */
export const INSTRUMENTS: Record<
  Instrument,
  { label: string; clef: "treble" | "bass"; keys: KeyNote[]; chartOf: (level: Difficulty) => ChartNote[]; autoNotesOf: (level: Difficulty) => ChartNote[] }
> = {
  violin: { label: "바이올린", clef: "treble", keys: KEY_NOTES, chartOf, autoNotesOf },
  // 바이올린이 아닌 악기를 연주할 때는 바이올린 선율 전체를 대신 연주한다
  flute: { label: "플루트", clef: "treble", keys: FLUTE_KEYS, chartOf: (level) => fluteCharts[level], autoNotesOf: () => originalChart },
  timpani: { label: "팀파니", clef: "bass", keys: TIMPANI_KEYS, chartOf: (level) => timpaniCharts[level], autoNotesOf: () => originalChart },
  percussion: { label: "큰북·심벌즈", clef: "bass", keys: PERCUSSION_KEYS, chartOf: (level) => percussionCharts[level], autoNotesOf: () => originalChart },
};

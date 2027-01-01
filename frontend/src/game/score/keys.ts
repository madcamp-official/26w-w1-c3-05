import type { Fingering } from "../scene/rig/bowing";
import type { NoteKey } from "./types";

export type KeyNote = { key: NoteKey; name: string; pitch: string; fingering: Fingering };

/**
 * 키를 직접 눌렀을 때 내는 음. 캐논에 맞춰 D장조 한 옥타브다.
 * 솔은 개방현으로도 낼 수 있지만, 일곱 키의 손 모양이 모두 달라 보이도록 새끼손가락으로 짚는다.
 */
export const KEY_NOTES: KeyNote[] = [
  { key: "A", name: "도", pitch: "D4", fingering: { string: 1, finger: 0 } },
  { key: "S", name: "레", pitch: "E4", fingering: { string: 1, finger: 1 } },
  { key: "D", name: "미", pitch: "F#4", fingering: { string: 1, finger: 2 } },
  { key: "F", name: "파", pitch: "G4", fingering: { string: 1, finger: 3 } },
  { key: "J", name: "솔", pitch: "A4", fingering: { string: 1, finger: 4 } },
  { key: "K", name: "라", pitch: "B4", fingering: { string: 2, finger: 1 } },
  { key: "L", name: "시", pitch: "C#5", fingering: { string: 2, finger: 2 } },
];

/** 악보 없이 자유롭게 칠 때의 음 길이(초). 실전에서는 음표의 duration을 쓴다 */
export const FREE_DURATION = 0.5;

export const keyNoteOf = (key: string) => KEY_NOTES.find((n) => n.key === key.toUpperCase()) ?? null;

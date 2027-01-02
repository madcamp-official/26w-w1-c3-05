import type { Fingering } from "../scene/rig/bowing";
import type { NoteKey } from "./types";

/** 키 하나가 내는 음. fingering은 바이올린에만 있다 */
export type KeyNote = { key: NoteKey; name: string; pitch: string; fingering?: Fingering };

/**
 * 악보 없이 키를 눌렀을 때 내는 음. 악보에 맞춰 C장조 도부터 높은 도까지다.
 * 연주 중에는 이 음이 아니라 악보에 적힌 옥타브의 음이 난다.
 * 라는 개방현으로도 낼 수 있지만, 키마다 손 모양이 모두 달라 보이도록 새끼손가락으로 짚는다.
 */
export const KEY_NOTES: (KeyNote & { fingering: Fingering })[] = [
  { key: "A", name: "도", pitch: "C4", fingering: { string: 0, finger: 3 } },
  { key: "S", name: "레", pitch: "D4", fingering: { string: 1, finger: 0 } },
  { key: "D", name: "미", pitch: "E4", fingering: { string: 1, finger: 1 } },
  { key: "F", name: "파", pitch: "F4", fingering: { string: 1, finger: 2 } },
  { key: "J", name: "솔", pitch: "G4", fingering: { string: 1, finger: 3 } },
  { key: "K", name: "라", pitch: "A4", fingering: { string: 1, finger: 4 } },
  { key: "L", name: "시", pitch: "B4", fingering: { string: 2, finger: 1 } },
  { key: ";", name: "도", pitch: "C5", fingering: { string: 2, finger: 2 } },
];

/** 악보 없이 자유롭게 칠 때의 음 길이(초). 연주 중에는 음표의 duration을 쓴다 */
export const FREE_DURATION = 0.5;

/**
 * 계이름으로 키를 정한다. 높은 미와 낮은 미는 같은 D 키다.
 * 도만 옥타브를 나눠서, 낮은 도(C4)는 A이고 높은 도(C5부터)는 ; 다.
 */
export const keyOfPitch = (pitch: string): NoteKey | null => {
  if (pitch[0] === "C" && Number(pitch.slice(1)) >= 5) return ";";
  return KEY_NOTES.find((n) => n.pitch[0] === pitch[0])?.key ?? null;
};

/** 키에 해당하는 KeyboardEvent.code */
export const codeOf = (key: string) => (key === ";" ? "Semicolon" : `Key${key}`);

/** KeyboardEvent.code로 찾는다. 한글 입력 상태에서도 같은 키로 인식해야 한다. */
export const keyNoteOf = (code: string, keys: KeyNote[] = KEY_NOTES) => keys.find((n) => code === codeOf(n.key)) ?? null;

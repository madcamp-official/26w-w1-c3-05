import type { Fingering } from "../scene/rig/bowing";
import type { NoteKey } from "./types";

export type KeyNote = { key: NoteKey; name: string; pitch: string; fingering: Fingering };

/**
 * 악보 없이 키를 눌렀을 때 내는 음. 악보에 맞춰 D장조(파와 도에 샵)이고, 녹음에 있는 높이를 쓴다.
 * 연주 중에는 이 음이 아니라 악보에 적힌 옥타브의 음이 난다.
 * 라는 개방현으로도 낼 수 있지만, 일곱 키의 손 모양이 모두 달라 보이도록 새끼손가락으로 짚는다.
 */
export const KEY_NOTES: KeyNote[] = [
  { key: "A", name: "도♯", pitch: "C#5", fingering: { string: 2, finger: 2 } },
  { key: "S", name: "레", pitch: "D5", fingering: { string: 2, finger: 3 } },
  { key: "D", name: "미", pitch: "E4", fingering: { string: 1, finger: 1 } },
  { key: "F", name: "파♯", pitch: "F#4", fingering: { string: 1, finger: 2 } },
  { key: "J", name: "솔", pitch: "G4", fingering: { string: 1, finger: 3 } },
  { key: "K", name: "라", pitch: "A4", fingering: { string: 1, finger: 4 } },
  { key: "L", name: "시", pitch: "B4", fingering: { string: 2, finger: 1 } },
];

/** 악보 없이 자유롭게 칠 때의 음 길이(초). 연주 중에는 음표의 duration을 쓴다 */
export const FREE_DURATION = 0.5;

/** 옥타브는 따지지 않고 계이름만으로 키를 정한다. 높은 미와 낮은 미는 같은 D 키다. */
export const keyOfPitch = (pitch: string) => KEY_NOTES.find((n) => n.pitch[0] === pitch[0])?.key ?? null;

/** KeyboardEvent.code로 찾는다. 한글 입력 상태에서도 같은 키로 인식해야 한다. */
export const keyNoteOf = (code: string) => KEY_NOTES.find((n) => code === `Key${n.key}`) ?? null;

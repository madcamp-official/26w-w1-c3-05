import { KEY_NOTES } from "./keys";
import type { NoteKey } from "./types";

/** 노트가 화면 위에 나타나서 판정선에 닿기까지 걸리는 시간(초) */
export const APPROACH = 2;
/** 왼손(ASDF)과 오른손(JKL;) 레인 사이의 틈. 레인 하나 폭에 대한 비율 */
export const HAND_GAP = 1.2;

export function laneRect(key: NoteKey, width: number) {
  const index = KEY_NOTES.findIndex((n) => n.key === key);
  const unit = width / (KEY_NOTES.length + HAND_GAP);
  return { x: (index + (index >= 4 ? HAND_GAP : 0)) * unit, width: unit };
}

/** 지금 시각 t에 start에 칠 노트가 놓이는 높이. 판정선이 line이다 */
export const noteY = (start: number, t: number, line: number) => line * (1 - (start - t) / APPROACH);

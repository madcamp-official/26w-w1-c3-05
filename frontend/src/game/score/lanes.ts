import { KEY_NOTES, type KeyNote } from "./keys";
import type { NoteKey } from "./types";

/** 노트가 화면 위에 나타나서 판정선에 닿기까지 걸리는 시간(초) */
export const APPROACH = 2;
/** 왼손과 오른손 레인 사이의 틈. 레인 하나 폭에 대한 비율 */
export const HAND_GAP = 1.2;

/** keys는 악기의 키를 왼쪽부터 늘어놓은 것. 앞 절반이 왼손이다 */
export function laneRect(key: NoteKey, width: number, keys: KeyNote[] = KEY_NOTES) {
  const index = keys.findIndex((n) => n.key === key);
  const unit = width / (keys.length + HAND_GAP);
  return { x: (index + (index >= keys.length / 2 ? HAND_GAP : 0)) * unit, width: unit };
}

/** 타악기의 가로 레인에서 판정선의 가로 위치(px) */
export const BAND_LINE = 112;
/** 지금 시각 t에 start에 칠 노트의 가로 위치. 폭 width의 오른쪽 끝에서 나타난다 */
export const noteX = (start: number, t: number, width: number) => BAND_LINE + (width - BAND_LINE) * ((start - t) / APPROACH);

/** 지금 시각 t에 start에 칠 노트가 놓이는 높이. 판정선이 line이다 */
export const noteY = (start: number, t: number, line: number) => line * (1 - (start - t) / APPROACH);

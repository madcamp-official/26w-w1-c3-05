/** 큰북·심벌즈 녹음(CC0). 한 파일에 소리가 SLOT초 간격으로 들어 있고, 순서는 scripts/make_percussion.py와 같아야 한다 */
export const PERCUSSION_URL = "/audio/percussion/cc0.mp3";
const SLOT = 5;
/** 큰북, 심벌. 음높이가 없는 악기라 악보에는 자리를 나누는 이름으로만 적는다 */
export const DRUM = "C2";
export const CYMBAL = "C6";
const SLOTS = [DRUM, CYMBAL];

/** 소리가 음원에서 시작하는 위치(초). 없는 이름이면 null */
export function percussionOffset(pitch: string) {
  const slot = SLOTS.indexOf(pitch);
  return slot < 0 ? null : slot * SLOT;
}

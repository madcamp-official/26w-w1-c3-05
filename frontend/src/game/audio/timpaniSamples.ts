/** 팀파니 녹음(CC0). 한 파일에 소리가 SLOT초 간격으로 들어 있고, 순서는 scripts/make_timpani.py와 같아야 한다 */
export const TIMPANI_URL = "/audio/timpani/cc0.mp3";
const SLOT = 5;
const SLOTS = ["G2", "A2", "C3", "F3", "G2 roll", "C3 roll"];

/** 음 하나가 음원에서 시작하는 위치(초). 없는 음이면 null */
export function timpaniOffset(pitch: string, roll = false) {
  const slot = SLOTS.indexOf(roll ? `${pitch} roll` : pitch);
  return slot < 0 ? null : slot * SLOT;
}

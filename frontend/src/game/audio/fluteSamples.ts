import { SLOT } from "./violinSamples";

/** 플루트 녹음(CC0). 한 파일에 음이 SLOT초 간격으로 들어 있고, 순서는 scripts/make_flute.py와 같아야 한다 */
export const FLUTE_URL = "/audio/flute/cc0.mp3";
const PITCHES = "G4 A4 B4 C5 D5 E5".split(" ");
/** master를 거친 한 음의 크기 */
export const FLUTE_GAIN = 4.5;

/** 음 하나가 음원에서 시작하는 위치(초). 없는 음이면 null */
export function fluteOffset(pitch: string) {
  const slot = PITCHES.indexOf(pitch);
  return slot < 0 ? null : slot * SLOT;
}

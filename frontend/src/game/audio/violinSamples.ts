import { pitchToHz } from "./pitch";

/** public/audio/canon/violin.mp3에 SLOT초 간격으로 들어 있는 음. scripts/make_backing.py의 NOTES와 순서가 같다 */
export const SAMPLE_PITCHES = ["D4", "E4", "F4", "G4", "A4", "B4", "C5", "D5", "E5", "F5", "G5", "A5"];
export const SLOT = 5;

/** 이 높이를 내려면 어느 위치의 음을 몇 배속으로 틀지. 녹음에 없는 음은 가장 가까운 음을 옮긴다 */
export function sampleOf(pitch: string) {
  const hz = pitchToHz(pitch);
  const distance = (p: string) => Math.abs(Math.log2(hz / pitchToHz(p)));
  const nearest = SAMPLE_PITCHES.reduce((best, p) => (distance(p) < distance(best) ? p : best));
  return { offset: SAMPLE_PITCHES.indexOf(nearest) * SLOT, rate: hz / pitchToHz(nearest) };
}

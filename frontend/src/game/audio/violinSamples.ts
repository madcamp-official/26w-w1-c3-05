import { pitchToHz } from "./pitch";

/** 음원 한 파일에 음이 SLOT초 간격으로 들어 있다 */
export const SLOT = 5;

/**
 * 바이올린 소리 세 가지. pitches의 순서는 음원을 만든 스크립트와 같아야 한다.
 * gain은 master를 거친 한 음의 크기, vibrato는 재생할 때 비브라토를 더할지(녹음에 없을 때만)
 */
export const SOUNDS = {
  /** 여리게 켠 녹음(CC0)을 음마다 고르게 다듬은 것. scripts/make_violin_soft.py */
  soft: { label: "부드러운 녹음", url: "/audio/violin/soft.mp3", pitches: "C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5".split(" "), gain: 4.5, vibrato: false },
  /** 세게 켠 녹음(CC0). scripts/make_violin_cc0.py */
  cc0: { label: "센 녹음", url: "/audio/violin/cc0.mp3", pitches: "C4 D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5".split(" "), gain: 3.2, vibrato: false },
  /** 연우 녹음에서 뽑은 음. scripts/make_backing.py */
  team: { label: "팀 녹음", url: "/audio/canon/violin.mp3", pitches: "D4 E4 F4 G4 A4 B4 C5 D5 E5 F5 G5 A5".split(" "), gain: 2.2, vibrato: true },
};
export type Sound = keyof typeof SOUNDS;

/** 이 높이를 내려면 어느 위치의 음을 몇 배속으로 틀지. 음원에 없는 음은 가장 가까운 음을 옮긴다 */
export function sampleOf(sound: Sound, pitch: string) {
  const { pitches } = SOUNDS[sound];
  const hz = pitchToHz(pitch);
  const distance = (p: string) => Math.abs(Math.log2(hz / pitchToHz(p)));
  const nearest = pitches.reduce((best, p) => (distance(p) < distance(best) ? p : best));
  return { offset: pitches.indexOf(nearest) * SLOT, rate: hz / pitchToHz(nearest) };
}

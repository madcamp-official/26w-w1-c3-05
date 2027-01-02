/** 연주가 끝난 뒤의 커튼콜: 등급에 따른 객석 반응과, 단원이 일어나 인사하는 시간표. */
import { type Mood, moodOf } from "./scene/rig/gaze";

import type { Grade } from "./judgment/rules";
export type { Grade } from "./judgment/rules";

export type Applause = {
  /** 일어서는 관객과 박수 치는 관객의 비율 */
  stand: number;
  clap: number;
  /** 팔을 들고 환호하는 관객의 비율 */
  cheer: number;
  /** 초당 박수 횟수. 0이면 CLAP_TIMES에 맞춰 다 같이 드문드문 친다 */
  rate: number;
  /** 겹쳐 틀 소리와 음량 */
  sounds: { name: "big" | "small" | "cheer" | "clap"; gain: number; at: number }[];
};

/** 가장 낮은 등급의 박수가 나는 시각(초). 짝 … 짝 … 짝 */
export const CLAP_TIMES = [0.8, 2.3, 3.8, 5.3];

export const APPLAUSE: Record<Grade, Applause> = {
  S: {
    stand: 1, clap: 1, cheer: 0.18, rate: 3.6,
    sounds: [{ name: "big", gain: 1, at: 0.2 }, { name: "big", gain: 0.6, at: 0.75 }, { name: "cheer", gain: 0.9, at: 0.4 }],
  },
  A: {
    stand: 1, clap: 1, cheer: 0.07, rate: 3.3,
    sounds: [{ name: "big", gain: 0.85, at: 0.2 }, { name: "cheer", gain: 0.4, at: 0.7 }],
  },
  B: { stand: 0.6, clap: 0.9, cheer: 0, rate: 3, sounds: [{ name: "big", gain: 0.5, at: 0.3 }] },
  C: { stand: 0.15, clap: 0.45, cheer: 0, rate: 2.5, sounds: [{ name: "small", gain: 0.5, at: 0.4 }] },
  D: { stand: 0.012, clap: 0.035, cheer: 0, rate: 0, sounds: CLAP_TIMES.map((at) => ({ name: "clap" as const, gain: 1, at })) },
  F: { stand: 0, clap: 0.012, cheer: 0, rate: 0, sounds: CLAP_TIMES.map((at) => ({ name: "clap" as const, gain: 0.4, at })) },
};

/** 마지막 음 뒤, 박수가 나오기 전에 fin.을 보여 주는 시간(초) */
export const FIN_SECONDS = 1.8;
/** 연주할 때는 마지막 음이 다 끝나기 이만큼 전(초)부터 fin.을 띄운다 */
export const FIN_LEAD = 0.7;

/** 박수가 시작되고 결과 창이 다시 뜨기까지(초) */
export const RESULT_DELAY = 2.6;

const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** 단원의 인사 시간표. rise는 일어서는 정도, lean은 허리를 숙인 정도(둘 다 0~1) */
export const bowTiming = (t: number) => ({
  rise: ease((t - 0.1) / 0.8),
  lean: ease((t - 0.95) / 0.55) * (1 - ease((t - 2.15) / 0.65)),
});

/** 인내심 구간별로 인사하면서 나를 돌아보는 단원의 비율 */
const STARERS: Record<Mood, number> = { immersed: 0, calm: 0.2, suspicious: 0.4, annoyed: 0.65, limit: 0.85, over: 1 };

/** 나를 쳐다볼 단원. 지휘자는 늘 관객에게 인사한다. phase가 작은 순서라 매번 같은 단원이 고른다 */
export function starersOf(gauge: number, seats: { id: string; role: string; phase: number }[]): Set<string> {
  const players = seats.filter((s) => s.role !== "conductor").sort((a, b) => a.phase - b.phase || a.id.localeCompare(b.id));
  const count = Math.round(players.length * STARERS[moodOf(gauge)]);
  return new Set(players.slice(0, count).map((s) => s.id));
}

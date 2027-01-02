import type { Look } from "./rig/appearance";
import type { StandInRole } from "./rig/StandInPlayer";

export type Role = "violin" | StandInRole;
export type Seat = {
  id: string;
  role: Role;
  position: [x: number, y: number, z: number];
  /** 몸이 향하는 방향(도). 0이면 지휘자 쪽(+Z) */
  yaw: number;
  look: Look;
  /** 단원마다 다른 0~1 값. 시선과 몸 움직임이 겹치지 않게 한다 */
  phase: number;
};

/**
 * 좌표계: 나는 원점 근처에서 +Z(지휘자와 객석)를 본다. 화면 왼쪽이 +X다.
 * 지휘자가 봤을 때 왼쪽인 제1바이올린은 내 화면에서 오른쪽(-X)에 온다.
 */
export const MY_EYE: [number, number, number] = [0, 1.86, -0.75];
/**
 * 내 몸과 바이올린. 실제 눈 위치에 두면 오른팔이 시야를 막고 악기는 화면 밖으로 나간다.
 * 그래서 몸을 눈보다 낮고 앞쪽 왼편에 두고, 악기를 세워 왼손과 활이 화면 왼쪽에 들어오게 했다.
 */
export const MY_BODY: [number, number, number] = [MY_EYE[0] + 0.24, MY_EYE[1] - 1.78, MY_EYE[2] + 0.36];
export const MY_LOOK: Look = { body: "man", hair: "#1d1512", bowTie: "#101014" };
export const MY_HOLD = { x: 0.1, y: 0.1, z: -0.06, yaw: 8, pitch: 40, roll: 28 };
/** 팀파니를 칠 때의 내 몸. 팔이 화면 아래에서 들어오도록 눈보다 많이 낮고 앞쪽에 둔다 */
export const MY_TIMPANI_BODY: [number, number, number] = [MY_EYE[0], MY_EYE[1] - 1.9, MY_EYE[2] + 0.42];
/** 플루트를 불 때의 내 몸. 팔이 짧아서, 악기가 놓이는 화면 오른쪽으로 몸을 옮겨 둔다 */
export const MY_FLUTE_BODY: [number, number, number] = [MY_EYE[0] - 0.25, MY_EYE[1] - 1.75, MY_EYE[2] + 0.28];
export const CONDUCTOR: [number, number, number] = [0, 0.34, 4.75];
/** 내가 앉는 단의 높이. 앞사람에 안 가리게 살짝 올린다 */
export const RISER = 0.35;
/** 모서리가 둥근 무대의 반폭과 앞쪽 끝 */
export const STAGE = { x: 7.3, z: 6.8 };

const facing = (x: number, z: number) => (Math.atan2(CONDUCTOR[0] - x, CONDUCTOR[2] - z) * 180) / Math.PI;

/** 바이올린 단원. 자리 순서대로 한 명씩 쓴다. */
const VIOLIN_LOOKS: Look[] = [
  { body: "woman", hair: "#1b1413", skin: "#e3b694", hairStyle: "bun", face: [0.97, 1.02, 1] },
  { body: "man", hair: "#4a2c17", skin: "#d9a985", beard: "full", bowTie: "#101014", face: [1.06, 0.98, 1] },
  { body: "man", hair: "#15100d", skin: "#8d5b3c", hairStyle: "buzz", glasses: "round", bowTie: "#101014", face: [0.95, 1.05, 1] },
  { body: "woman", hair: "#7d3519", skin: "#ecc3a6", hairStyle: "long", face: [0.95, 1.03, 1], height: 0.97 },
  { body: "woman", hair: "#2a1a12", skin: "#a8714c", glasses: "square", height: 0.96 },
  { body: "man", hair: "#a7a29b", skin: "#dcae8d", hairStyle: "balding", glasses: "square", beard: "mustache", bowTie: "#101014", face: [1.09, 0.97, 1.03], height: 0.97 },
  { body: "man", hair: "#16110f", skin: "#dcb08a", hairStyle: "slick", bowTie: "#101014", face: [0.94, 1.06, 1] },
  { body: "woman", hair: "#b98f4e", skin: "#edc9ad", hairStyle: "bun", glasses: "round" },
  { body: "woman", hair: "#0f0c0c", skin: "#6f4630", hairStyle: "curly", face: [1.02, 0.98, 1] },
  { body: "man", hair: "#6e3b1c", skin: "#e6bd9d", beard: "goatee", bowTie: "#101014", face: [1, 1.04, 1] },
];

/** 한쪽 바이올린 자리. 반대쪽은 좌우를 뒤집는다. 앞의 3개가 기본 편성이다. */
const VIOLIN_DESKS: [x: number, z: number][] = [
  [1.2, 3.1],
  [1.6, 4.25],
  [2.4, 3.45],
  [2.75, 4.5],
  [3.35, 3.0],
];

export function violinSeats(total: number): Seat[] {
  const perSide = Math.round(total / 2);
  return [1, -1].flatMap((side, s) =>
    VIOLIN_DESKS.slice(0, perSide).map(([x, z], i) => ({
      id: `violin-${s}-${i}`,
      role: "violin" as const,
      position: [x * side, 0, z] as [number, number, number],
      yaw: facing(x * side, z),
      look: VIOLIN_LOOKS[i * 2 + s],
      phase: ((i * 2 + s) * 0.37) % 1,
    })),
  );
}

export const OTHER_SEATS: Seat[] = [
  { id: "flute-0", role: "flute", position: [0.5, 0, 2.3], yaw: -10, look: { body: "woman", hair: "#c79a52", skin: "#efcbb0", face: [0.98, 1, 1] }, phase: 0.15 },
  { id: "flute-1", role: "flute", position: [-0.5, 0, 2.3], yaw: 10, look: { body: "man", hair: "#2b1a11", skin: "#c48f69", hairStyle: "curly", glasses: "round", bowTie: "#101014", face: [0.97, 1, 1] }, phase: 0.45 },
  { id: "piano", role: "piano", position: [3.3, 0, 5.05], yaw: 78, look: { body: "woman", hair: "#8b8782", skin: "#e0b596", hairStyle: "bun", glasses: "round", face: [1.04, 0.98, 1] }, phase: 0.7 },
  { id: "timpani", role: "timpani", position: [1.95, 0, 1.75], yaw: 8, look: { body: "man", hair: "#4f4b48", skin: "#d8a884", hairStyle: "slick", beard: "full", bowTie: "#101014", face: [1.1, 1, 1.02], height: 1.03 }, phase: 0.3 },
  { id: "marimba", role: "marimba", position: [-1.95, 0, 1.75], yaw: 4, look: { body: "woman", hair: "#0f0c0c", skin: "#77492f", hairStyle: "curly", height: 1.01 }, phase: 0.6 },
  { id: "conductor", role: "conductor", position: CONDUCTOR, yaw: 180, look: { body: "man", hair: "#d6d1ca", skin: "#deb393", beard: "mustache", bowTie: "#f2efe8", face: [0.96, 1.07, 1], height: 1.03 }, phase: 0 },
];

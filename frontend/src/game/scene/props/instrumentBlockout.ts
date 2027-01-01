import { BoxGeometry, type BufferGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape, SphereGeometry } from "three";
import { shared } from "./mergeStatic";

/** 배치를 보기 위한 임시 악기. 크기는 실물에 맞췄고 세부는 악기별 작업에서 채운다. */
const mat = (color: string, roughness = 0.5, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const lacquer = mat("#0d0c0e", 0.22);
const ivory = mat("#efe8d8", 0.5);
const gold = mat("#b98a3a", 0.35, 0.6);
const rosewood = mat("#5a2c1c", 0.5);
const copper = mat("#b57a45", 0.32, 0.55);
const skin = mat("#e6dcc6", 0.75);
const steel = mat("#c9ccd1", 0.28, 0.75);
const black = mat("#161417", 0.5);
const felt = mat("#d9cdb4", 0.95);
const wood = mat("#8a5a34", 0.6);

const add = (g: Group, geo: BufferGeometry, m: MeshStandardMaterial, x = 0, y = 0, z = 0) => {
  const o = new Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  g.add(o);
  return o;
};

/** 원점은 연주자 바닥, +Z가 악기 쪽. 건반은 z=0.42에서 시작한다. */
function buildPiano() {
  const g = new Group();
  const s = new Shape();
  // 위에서 본 윤곽. 연주자 왼쪽(+X)이 길고 오른쪽이 굽어 들어간다
  s.moveTo(0.75, 0);
  s.lineTo(0.75, 1.55);
  s.bezierCurveTo(0.74, 1.95, 0.25, 1.95, 0.15, 1.5);
  s.bezierCurveTo(0.05, 1.1, -0.72, 1.15, -0.75, 0.62);
  s.lineTo(-0.75, 0);
  const slab = (depth: number) => {
    const e = new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
    e.rotateX(Math.PI / 2);
    return e;
  };
  add(g, slab(0.28), lacquer, 0, 1.0, 0.62);
  const lid = new Group();
  lid.position.set(0.75, 1.01, 0.62);
  const top = add(lid, slab(0.02), lacquer, -0.75, 0.02, 0);
  top.castShadow = true;
  lid.rotation.z = -0.62;
  g.add(lid);
  add(g, new CylinderGeometry(0.008, 0.008, 0.72, 6), gold, -0.28, 1.34, 1.1).rotation.z = 0.25;
  add(g, new BoxGeometry(1.5, 0.12, 0.24), lacquer, 0, 0.66, 0.52);
  add(g, new BoxGeometry(1.24, 0.025, 0.15), ivory, 0, 0.735, 0.5);
  for (let i = 0; i < 36; i++) if (![2, 6].includes(i % 7)) add(g, new BoxGeometry(0.016, 0.02, 0.09), black, -0.6 + i * 0.0343, 0.755, 0.54);
  add(g, new BoxGeometry(0.7, 0.24, 0.015), lacquer, 0, 1.13, 0.75).rotation.x = 0.25;
  for (const [x, z] of [[0.66, 0.72], [-0.66, 0.72], [0.45, 2.15]]) add(g, new CylinderGeometry(0.045, 0.03, 0.72, 10), lacquer, x, 0.36, z);
  add(g, new BoxGeometry(0.62, 0.07, 0.34), black, 0, 0.45, -0.03);
  for (const x of [-0.27, 0.27]) for (const z of [-0.15, 0.1]) add(g, new CylinderGeometry(0.018, 0.018, 0.42, 8), black, x, 0.21, z);
  return g;
}

/** 저음(연주자 왼쪽 +X)이 길다. 화면을 덜 가리도록 실물보다 조금 좁게 만든다. */
function buildMarimba() {
  const g = new Group();
  g.scale.x = 0.82;
  const n = 29;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = 0.98 - t * 1.96;
    const len = 0.42 - t * 0.2;
    add(g, new BoxGeometry(0.056, 0.02, len), rosewood, x, 0.88, 0.52);
    add(g, new CylinderGeometry(0.023, 0.023, 0.62 - t * 0.45, 10), gold, x, 0.84 - (0.62 - t * 0.45) / 2, 0.52);
    if (![2, 6].includes(i % 7) && i < n - 1) add(g, new BoxGeometry(0.05, 0.02, len * 0.85), rosewood, x - 0.035, 0.915, 0.52 + len * 0.85);
  }
  for (const z of [0.33, 0.95]) add(g, new BoxGeometry(2.1, 0.05, 0.03), wood, 0, 0.84, z);
  for (const x of [-1.05, 1.05]) {
    add(g, new BoxGeometry(0.05, 0.84, 0.05), black, x, 0.42, 0.36);
    add(g, new BoxGeometry(0.05, 0.84, 0.05), black, x, 0.42, 0.92);
    add(g, new BoxGeometry(0.06, 0.05, 0.66), wood, x, 0.84, 0.64);
  }
  return g;
}

/** 북 네 개를 연주자 둘레에 부채꼴로 놓는다. */
function buildTimpani() {
  const g = new Group();
  const drums = [[72, 0.4], [26, 0.36], [-22, 0.33], [-66, 0.3]] as const;
  for (const [angle, r] of drums) {
    const a = (angle * Math.PI) / 180;
    const d = new Group();
    d.position.set(Math.sin(a) * 0.86, 0, Math.cos(a) * 0.86);
    const bowl = add(d, new SphereGeometry(r, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), copper, 0, 0.84, 0);
    bowl.scale.y = 1.25;
    add(d, new CylinderGeometry(r, r, 0.012, 32), skin, 0, 0.85, 0);
    add(d, new CylinderGeometry(r + 0.018, r + 0.018, 0.035, 32, 1, true), steel, 0, 0.84, 0);
    for (let i = 0; i < 6; i++) {
      const b = (i / 6) * Math.PI * 2;
      add(d, new CylinderGeometry(0.009, 0.009, 0.14, 6), steel, Math.cos(b) * (r + 0.02), 0.79, Math.sin(b) * (r + 0.02));
    }
    for (let i = 0; i < 3; i++) {
      const b = (i / 3) * Math.PI * 2 + 0.5;
      add(d, new CylinderGeometry(0.016, 0.016, 0.74, 8), black, Math.cos(b) * r * 0.85, 0.37, Math.sin(b) * r * 0.85);
    }
    g.add(d);
  }
  return g;
}

/** +Z가 머리 쪽, 원점은 쥐는 곳 */
function buildMallet(kind: "marimba" | "timpani") {
  const g = new Group();
  add(g, new CylinderGeometry(0.0055, 0.0055, 0.4, 8), wood, 0, 0, 0.13).rotation.x = Math.PI / 2;
  add(g, new SphereGeometry(kind === "timpani" ? 0.026 : 0.019, 14, 10), kind === "timpani" ? felt : mat("#37506b", 0.9), 0, 0, 0.34);
  return g;
}

function buildBaton() {
  const g = new Group();
  add(g, new CylinderGeometry(0.0022, 0.004, 0.38, 8), ivory, 0, 0, 0.2).rotation.x = Math.PI / 2;
  const grip = add(g, new SphereGeometry(0.013, 12, 8), wood, 0, 0, -0.005);
  grip.scale.z = 1.8;
  return g;
}

/** 원점은 머리관 끝, +Z는 발관 쪽 */
function buildFlute() {
  const g = new Group();
  add(g, new CylinderGeometry(0.0095, 0.0095, 0.66, 14), steel, 0, 0, 0.33).rotation.x = Math.PI / 2;
  add(g, new SphereGeometry(0.014, 12, 8), steel, 0, 0.005, 0.085).scale.set(1, 0.5, 1.3);
  for (let i = 0; i < 13; i++) add(g, new CylinderGeometry(0.0085, 0.0085, 0.006, 12), steel, 0, 0.011, 0.24 + i * 0.03);
  return g;
}

export const createPiano = shared(buildPiano);
export const createMarimba = shared(buildMarimba);
export const createTimpani = shared(buildTimpani);
export const createBaton = shared(buildBaton);
export const createFlute = shared(buildFlute);
const mallet = { marimba: shared(() => buildMallet("marimba")), timpani: shared(() => buildMallet("timpani")) };
export const createMallet = (kind: "marimba" | "timpani") => mallet[kind]();

import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3 } from "three";
import { mergeStatic } from "./mergeStatic";

/**
 * 내 자리에서 가까이 보이는 팀파니와 채.
 * 북의 원점은 가죽 한가운데, +Y가 위, -Z가 연주자 쪽(페달이 있는 쪽)이다.
 */
export const MALLET = { length: 0.36, head: 0.021 };

const mat = (color: string, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const copper = mat("#a8622f", 0.34, 0.6);
const copperDark = mat("#7c4521", 0.42, 0.6);
const steel = mat("#a9adb3", 0.3, 0.75);
const iron = mat("#1b1a1d", 0.5, 0.3);
const maple = mat("#a8743f", 0.5);
const cork = mat("#5b3a24", 0.8);
const felt = mat("#d8ccb4", 0.95);
const stitch = mat("#9c2f2a", 0.9);
const RODS = 8;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

function add(g: Group, geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

/** 두 점을 잇는 둥근 막대 */
function rod(g: Group, a: Vector3, b: Vector3, radius: number, material: MeshStandardMaterial) {
  const mesh = add(g, new CylinderGeometry(radius, radius, a.distanceTo(b), 10), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
}

/** 반지름 r인 팀파니. head는 칠 때 떨리므로 몸통과 따로 둔다. floor는 가죽에서 바닥까지의 거리 */
export function createKettledrum(r: number, floor: number) {
  const g = new Group();
  const depth = r * 1.15;
  // 아래로 갈수록 모이는 솥 모양. 옆구리는 곧게 내려오다가 바닥에서 둥글게 닫힌다
  const profile = Array.from({ length: 19 }, (_, i) => {
    const a = (i / 18) * (Math.PI / 2);
    return new Vector2(Math.max(0.0001, r * 0.985 * Math.sin(a) ** 0.82), -0.012 - depth * Math.cos(a) ** 0.95);
  });
  add(g, new LatheGeometry(profile, 48), copper);
  for (const y of [-0.035, -0.05]) add(g, new TorusGeometry(r * 0.99, 0.003, 6, 48), copperDark, 0, y).rotation.x = Math.PI / 2;
  // 가죽을 누르는 테와 그 아래 테두리
  add(g, new TorusGeometry(r + 0.01, 0.0085, 10, 64), steel, 0, 0.001).rotation.x = Math.PI / 2;
  add(g, new CylinderGeometry(r + 0.014, r + 0.014, 0.022, 64, 1, true), steel, 0, -0.013);
  // 가죽을 조이는 나사. 위에 T자 손잡이가 있다
  for (let i = 0; i < RODS; i++) {
    const a = ((i + 0.5) / RODS) * Math.PI * 2;
    const out = V(Math.sin(a), 0, Math.cos(a));
    const at = out.clone().multiplyScalar(r + 0.026);
    add(g, new BoxGeometry(0.02, 0.012, 0.03), steel, at.x, -0.006, at.z).rotation.y = a;
    rod(g, at.clone().setY(0.022), at.clone().setY(-0.13), 0.0042, steel);
    const side = V(out.z, 0, -out.x).multiplyScalar(0.016);
    rod(g, at.clone().setY(0.022).add(side), at.clone().setY(0.022).sub(side), 0.0045, steel);
    add(g, new SphereGeometry(0.013, 12, 8), steel, at.x * 0.985, -0.13, at.z * 0.985).scale.set(1, 1.5, 1);
  }
  // 솥을 받치는 다리와 바퀴
  const ring = r * 0.72;
  add(g, new TorusGeometry(ring, 0.014, 8, 40), iron, 0, -floor + 0.09).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2;
    const at = (radius: number, y: number) => V(Math.sin(a) * radius, y, Math.cos(a) * radius);
    rod(g, at(r + 0.012, -0.05), at(r + 0.012, -depth * 0.55), 0.012, iron);
    rod(g, at(r + 0.012, -depth * 0.55), at(ring, -floor + 0.09), 0.012, iron);
    add(g, new SphereGeometry(0.032, 12, 10), iron, at(ring, 0).x, -floor + 0.032, at(ring, 0).z);
  }
  // 음을 바꾸는 페달과, 지금 음을 알려 주는 눈금판
  add(g, new BoxGeometry(0.1, 0.02, 0.24), steel, 0, -floor + 0.1, -ring - 0.06).rotation.x = -0.3;
  const body = mergeStatic(g);

  const head = new Mesh(new CylinderGeometry(r, r, 0.004, 64), mat("#cdbf9f", 0.7));
  // 가장자리는 솥의 테에 걸려 조금 어둡다
  const collar = new Mesh(new TorusGeometry(r * 0.955, 0.0022, 6, 64), mat("#a89a7c", 0.8));
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.0015;
  head.add(collar);
  head.receiveShadow = true;
  return { object: new Group().add(body, head), head };
}

/** 원점은 손이 쥐는 곳, +Z 쪽 MALLET.length 떨어진 곳이 머리의 중심이다 */
export function createTimpaniMallet() {
  const g = new Group();
  const shaft = add(g, new CylinderGeometry(0.0042, 0.0062, MALLET.length + 0.1, 10), maple, 0, 0, MALLET.length / 2 - 0.05);
  shaft.rotation.x = Math.PI / 2;
  add(g, new CylinderGeometry(0.0078, 0.0078, 0.13, 10), cork, 0, 0, -0.03).rotation.x = Math.PI / 2;
  // 펠트를 감싼 둥글납작한 머리
  const { head, length } = MALLET;
  add(g, new SphereGeometry(head, 20, 14), felt, 0, 0, length).scale.set(1, 1, 0.9);
  for (const side of [-1, 1]) add(g, new CylinderGeometry(0.0085, 0.0085, 0.005, 14), stitch, 0, 0, length + side * head * 0.86).rotation.x = Math.PI / 2;
  return mergeStatic(g);
}

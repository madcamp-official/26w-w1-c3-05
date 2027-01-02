import {
  BoxGeometry, type BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry,
  Vector2, Vector3,
} from "three";
import { mergeStatic } from "./mergeStatic";

/** 내 자리에서 가까이 보이는 큰북, 받침대에 세운 심벌, 두 채. 길이는 쥐는 곳에서 머리 중심까지(m) */
export const BEATER = { length: 0.34, head: 0.04 };
export const YARN = { length: 0.36, head: 0.019 };

const mat = (color: string, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const shell = mat("#6d2617", 0.3);
const hoop = mat("#2b1510", 0.35);
const skin = mat("#cdbf9f", 0.75);
const inlay = mat("#c9a055", 0.35, 0.5);
const steel = mat("#b4b8be", 0.3, 0.7);
const iron = mat("#1b1a1d", 0.5, 0.3);
const maple = mat("#a8743f", 0.5);
const grip = mat("#3b2519", 0.8);
const fleece = mat("#e6dcc6", 1);
const yarn = mat("#2f4a86", 0.95);
const felt = mat("#8f2b28", 0.95);
const CLAWS = 10;
/** 떨리는 가죽에 얹는 동심원 물결의 크기(부푼 높이에 대한 비율) */
const WAVE = 0.3;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

function add(g: Group, geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

/** 두 점을 잇는 둥근 막대 */
function rod(g: Group, a: Vector3, b: Vector3, radius: number, material: MeshStandardMaterial) {
  const mesh = add(g, new CylinderGeometry(radius, radius, a.distanceTo(b), 12), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
}

/**
 * 큰북. 원점은 치는 가죽의 한가운데, -Z가 연주자 쪽이고 가죽은 연주자 쪽으로 tilt(라디안)만큼 기운다.
 * 치는 가죽은 떨리므로 몸통과 따로 두고, swell로 모양을 바꾼다.
 */
export function createBassDrum(r: number, depth: number, tilt: number, floor: number) {
  const drum = new Group();
  add(drum, new CylinderGeometry(r, r, depth, 72, 1, true), shell, 0, -depth / 2);
  for (const end of [0, -depth]) {
    const inside = end === 0 ? -1 : 1;
    // 가죽을 누르는 나무 테. 가운데에 금색 줄이 있다
    const rim = [[-0.004, 0.006], [0.014, 0.006], [0.014, -0.038], [-0.004, -0.038], [-0.004, 0.006]].map(([x, y]) => new Vector2(r + x, y * -inside + end));
    add(drum, new LatheGeometry(inside < 0 ? rim : rim.reverse(), 72), hoop);
    add(drum, new TorusGeometry(r + 0.0145, 0.0022, 6, 72), inlay, 0, end + inside * 0.016).rotation.x = Math.PI / 2;
  }
  // 반대쪽 가죽
  add(drum, new CylinderGeometry(r * 0.992, r * 0.992, 0.004, 64), skin, 0, -depth);
  // 양쪽 테를 당기는 갈고리와 나사
  for (let i = 0; i < CLAWS; i++) {
    const a = ((i + 0.5) / CLAWS) * Math.PI * 2;
    const at = (radius: number, y: number) => V(Math.sin(a) * radius, y, Math.cos(a) * radius);
    rod(drum, at(r + 0.027, 0), at(r + 0.027, -depth), 0.0042, steel);
    for (const [end, s] of [[0, 1], [-depth, -1]] as const) {
      const top = at(r + 0.012, end + s * 0.008);
      add(drum, new BoxGeometry(0.02, 0.007, 0.04), steel, top.x, top.y, top.z).rotation.y = a;
      const side = at(r + 0.027, end - s * 0.018);
      add(drum, new BoxGeometry(0.02, 0.046, 0.013), steel, side.x, side.y, side.z).rotation.y = a;
      // 손으로 돌리는 T자 손잡이
      const turn = V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(0.017);
      const key = at(r + 0.031, end + s * 0.018);
      rod(drum, key.clone().setY(end), key, 0.004, steel);
      rod(drum, key.clone().add(turn), key.clone().sub(turn), 0.0045, steel);
    }
    const lug = at(r + 0.01, -depth / 2);
    add(drum, new BoxGeometry(0.024, 0.07, 0.024), steel, lug.x, lug.y, lug.z).rotation.y = a;
  }
  drum.rotation.x = -tilt;
  const g = new Group();
  g.add(drum);

  // 북을 양옆에서 붙잡는 받침대와 바퀴
  const middle = V(0, -depth / 2, 0).applyAxisAngle(V(1, 0, 0), -tilt);
  for (const x of [-1, 1]) {
    const pivot = V(x * (r + 0.06), middle.y, middle.z);
    rod(g, V(x * r, middle.y, middle.z), pivot.clone().add(V(x * 0.03, 0, 0)), 0.016, steel);
    add(g, new SphereGeometry(0.03, 16, 12), iron, pivot.x + x * 0.03, pivot.y, pivot.z).scale.set(0.6, 1, 1);
    rod(g, pivot, pivot.clone().setY(-floor + 0.1), 0.016, iron);
    for (const z of [-0.3, 0.3]) {
      rod(g, pivot.clone().setY(-floor + 0.3), V(pivot.x, -floor + 0.07, pivot.z + z), 0.014, iron);
      add(g, new SphereGeometry(0.035, 12, 10), iron, pivot.x, -floor + 0.035, pivot.z + z);
    }
  }
  rod(g, V(-r - 0.06, -floor + 0.14, middle.z), V(r + 0.06, -floor + 0.14, middle.z), 0.014, iron);
  const body = mergeStatic(g);

  const inner = r * 0.992;
  // 가운데에서 가장자리까지 여러 겹의 고리로 나눠야 가죽이 둥글게 부푼다
  const rings = Array.from({ length: 41 }, (_, i) => new Vector2(inner * (1 - i / 40), 0));
  const head = new Mesh(new LatheGeometry(rings, 64), mat("#a79574", 0.7));
  paint(head, (x, z) => {
    // 가운데는 많이 쳐서 조금 바랬고, 테 가까이는 그늘져 어둡다
    const t = Math.hypot(x, z) / r;
    return 1 - 0.1 * Math.exp(-((t / 0.3) ** 2)) - 0.28 * Math.max(0, (t - 0.9) / 0.1) ** 2;
  });
  head.receiveShadow = true;
  const face = new Group().add(head);
  face.rotation.x = -tilt;
  const { position, normal, color } = head.geometry.attributes;
  const still = color.array.slice();
  /** 가죽 한가운데를 height(m)만큼 부풀린다. 음수면 꺼진다. 테에 물린 가장자리는 그대로다 */
  const swell = (height: number) => {
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const d = Math.hypot(x, z);
      const angle = ((d / inner) * Math.PI) / 2;
      // 크게 한 번 부푼 모양에, 눈에 띄도록 동심원 물결을 조금 얹는다
      position.setY(i, height * Math.cos(angle) ** 2 * (1 + WAVE * Math.cos(8 * angle)));
      // 무대 조명이 밝아 기울기만으로는 물결이 안 보인다. 골은 어둡게, 마루는 밝게 칠한다
      const light = still[i * 3] * (1 + height * 32 * Math.cos(angle) ** 2 * Math.cos(8 * angle));
      color.setXYZ(i, light, light, light);
      const perAngle = -Math.sin(2 * angle) * (1 + WAVE * Math.cos(8 * angle)) - Math.cos(angle) ** 2 * WAVE * 8 * Math.sin(8 * angle);
      const slope = d > 1e-6 ? (-height * perAngle * Math.PI) / (2 * inner * d) : 0;
      const size = Math.hypot(x * slope, 1, z * slope);
      normal.setXYZ(i, (x * slope) / size, 1 / size, (z * slope) / size);
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
    color.needsUpdate = true;
  };
  swell(0);
  return { object: new Group().add(body, face), head, face, swell };
}

/**
 * 받침대에 세운 심벌 한 장. 원점은 심벌이 걸린 축, -Z가 연주자 쪽이다.
 * plate를 돌리면 심벌만 흔들린다. plate 안에서 +Y가 심벌의 위쪽이다.
 */
export function createSuspendedCymbal(r: number, tilt: number, floor: number) {
  const g = new Group();
  const neck = V(0, 1, 0).applyAxisAngle(V(1, 0, 0), -tilt);
  const joint = neck.clone().multiplyScalar(-0.11);
  rod(g, neck.clone().multiplyScalar(0.05), joint, 0.0045, steel);
  add(g, new SphereGeometry(0.017, 16, 12), iron, joint.x, joint.y, joint.z);
  rod(g, joint, V(0, -0.55, joint.z), 0.0095, steel);
  add(g, new CylinderGeometry(0.017, 0.017, 0.05, 16), iron, 0, -0.55, joint.z);
  rod(g, V(0, -0.55, joint.z), V(0, -floor + 0.12, joint.z), 0.0135, steel);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI;
    const foot = V(Math.sin(a) * 0.3, -floor + 0.014, joint.z + Math.cos(a) * 0.3);
    rod(g, V(0, -floor + 0.38, joint.z), foot, 0.008, steel);
    add(g, new SphereGeometry(0.016, 10, 8), iron, foot.x, foot.y, foot.z);
  }
  // 심벌을 위아래에서 받치는 펠트와 나비 나사
  const cap = new Group();
  cap.rotation.x = -tilt;
  add(cap, new CylinderGeometry(0.018, 0.018, 0.012, 20), felt, 0, 0.011);
  add(cap, new CylinderGeometry(0.016, 0.018, 0.014, 20), felt, 0, -0.014);
  add(cap, new CylinderGeometry(0.008, 0.01, 0.014, 14), steel, 0, 0.024);
  for (const x of [-1, 1]) add(cap, new BoxGeometry(0.02, 0.011, 0.004), steel, x * 0.014, 0.03).rotation.z = x * 0.5;
  g.add(cap);

  const bell = r * 0.24;
  const surface = (d: number) => {
    // 가운데 종 모양에서 바깥으로 갈수록 완만하게 처진다
    const dome = d < bell ? 0.024 * (Math.cos((d / bell) * Math.PI) * 0.5 + 0.5) : 0;
    const groove = d > bell * 1.1 && d < r * 0.97 ? 0.00014 * Math.sin((d / r) * 190) : 0;
    return dome - 0.02 * (d / r) ** 1.7 - 0.024 + groove;
  };
  const top = Array.from({ length: 150 }, (_, i) => r * (1 - i / 149)).map((d) => new Vector2(d, surface(d)));
  const under = [...top].reverse().map((p) => new Vector2(p.x, p.y - 0.0016));
  const metal = new MeshStandardMaterial({ color: "#cf9a3d", roughness: 0.3, metalness: 0.55, emissive: "#ffb54a", emissiveIntensity: 0 });
  const plate = new Mesh(new LatheGeometry([...under, ...top], 96), metal);
  // 선반으로 깎은 금속은 빛이 부채꼴로 맺힌다. 조명만으로는 안 나와서 밝기를 칠해 둔다
  paint(plate, (x, z) => {
    const d = Math.hypot(x, z);
    const a = Math.atan2(x, z);
    const fan = Math.max(0, Math.cos(2 * (a - 0.5))) ** 6 + 0.5 * Math.max(0, Math.cos(2 * (a + 0.45))) ** 16;
    const ring = 0.05 * Math.sin((d / r) * 47) + 0.04 * Math.sin((d / r) * 83 + 1);
    return 0.72 + ring + 0.36 * fan * (d < bell ? 0.5 : 1);
  });
  plate.castShadow = true;
  plate.receiveShadow = true;
  const axis = new Group().add(plate);
  axis.rotation.x = -tilt;
  return { object: new Group().add(mergeStatic(g), axis), plate, axis, metal, surface };
}

/** 꼭짓점마다 밝기를 정한다 */
function paint(mesh: Mesh, shade: (x: number, z: number) => number) {
  const { position } = mesh.geometry.attributes;
  const color = new Color();
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) colors.push(...color.setScalar(Math.max(0, shade(position.getX(i), position.getZ(i)))).toArray());
  mesh.geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  (mesh.material as MeshStandardMaterial).vertexColors = true;
}

/** 원점은 손이 쥐는 곳, +Z 쪽 length 떨어진 곳이 머리의 중심이다 */
function stick(length: number, thickness: number) {
  const g = new Group();
  add(g, new CylinderGeometry(thickness * 0.75, thickness, length + 0.1, 12), maple, 0, 0, length / 2 - 0.05).rotation.x = Math.PI / 2;
  add(g, new CylinderGeometry(thickness * 1.3, thickness * 1.3, 0.14, 12), grip, 0, 0, -0.035).rotation.x = Math.PI / 2;
  return g;
}

/** 큰북 채. 양털을 감싼 크고 둥근 머리 */
export function createBeater() {
  const { length, head } = BEATER;
  const g = stick(length, 0.0085);
  add(g, new SphereGeometry(head, 24, 18), fleece, 0, 0, length).scale.set(1, 1, 1.12);
  add(g, new CylinderGeometry(0.014, 0.011, 0.018, 16), hoop, 0, 0, length - head * 1.12).rotation.x = Math.PI / 2;
  return mergeStatic(g);
}

/** 심벌 채. 털실을 감은 작은 머리 */
export function createYarnMallet() {
  const { length, head } = YARN;
  const g = stick(length, 0.0058);
  add(g, new SphereGeometry(head, 20, 14), yarn, 0, 0, length).scale.set(1, 1, 1.25);
  // 감긴 실의 결
  for (let i = 0; i < 4; i++) add(g, new TorusGeometry(head * 0.99, 0.0016, 6, 28), yarn, 0, 0, length).rotation.y = (i / 4) * Math.PI;
  return mergeStatic(g);
}

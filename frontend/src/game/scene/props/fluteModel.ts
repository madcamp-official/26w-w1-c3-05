import { type BufferGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3 } from "three";
import { mergeStatic } from "./mergeStatic";

/**
 * 내 자리에서 가까이 보이는 플루트.
 * 원점은 입 쪽 끝(크라운)이고 +Z가 발끝, +Y가 키가 달린 윗면, +X가 연주자 반대편이다.
 */
export const FLUTE = { length: 0.66, radius: 0.0095, lip: 0.078, cup: 0.0145 };

/** 손가락이 누르는 키. 왼손 엄지, 왼손 검지~새끼, 오른손 검지~새끼 순서. drop은 다른 키보다 낮게 달린 만큼 */
export const KEY_SPOTS: readonly { z: number; x: number; drop?: number }[] = [
  { z: 0.302, x: 0 },
  { z: 0.284, x: 0 },
  { z: 0.315, x: 0 },
  { z: 0.342, x: 0.003 },
  { z: 0.361, x: 0.013 },
  { z: 0.424, x: 0 },
  { z: 0.452, x: 0 },
  { z: 0.479, x: 0 },
  { z: 0.501, x: -0.014, drop: 0.008 },
];
/** 누르면 덮개가 내려가는 거리(m) */
const TRAVEL = 0.0032;

const mat = (color: string, roughness: number, metalness: number) => new MeshStandardMaterial({ color, roughness, metalness });
const tube = mat("#a7acb4", 0.3, 0.55);
const bright = mat("#c3c7cd", 0.26, 0.5);
const shade = mat("#70757e", 0.4, 0.55);
const gold = mat("#b58a45", 0.34, 0.55);
const dark = mat("#17161a", 0.8, 0);
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

function add(g: Group, geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

/** 두 점을 잇는 둥근 막대 */
function rod(g: Group, a: Vector3, b: Vector3, radius: number, material: MeshStandardMaterial, end = radius) {
  const mesh = add(g, new CylinderGeometry(end, radius, a.distanceTo(b), 20), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
}

/** 키 덮개 하나. 축을 중심으로 접히지 않고 그대로 내려간다. 움직임이 작아 차이가 보이지 않는다 */
function cup(radius: number) {
  const g = new Group();
  add(g, new CylinderGeometry(radius, radius, 0.0026, 28), bright);
  add(g, new TorusGeometry(radius * 0.94, 0.0009, 8, 28), shade, 0, 0.0013).rotation.x = Math.PI / 2;
  add(g, new SphereGeometry(radius * 0.62, 20, 8), tube, 0, 0.0012).scale.set(1, 0.16, 1);
  return g;
}

/** 새끼손가락이 누르는 길쭉한 레버 */
function lever() {
  const g = new Group();
  add(g, new SphereGeometry(0.0058, 20, 10), bright).scale.set(1, 0.35, 1.7);
  return g;
}

export function createMyFlute() {
  const g = new Group();
  const { length, radius: r, lip } = FLUTE;
  const ring = (z: number, width: number, extra: number, material = bright) => rod(g, V(0, 0, z - width / 2), V(0, 0, z + width / 2), r + extra, material);

  // 머리관은 입 쪽으로 갈수록 조금 가늘다
  rod(g, V(0, 0, 0.012), V(0, 0, 0.215), r * 0.9, tube, r);
  rod(g, V(0, 0, 0.215), V(0, 0, length), r, tube);
  add(g, new SphereGeometry(r * 0.92, 20, 12), bright, 0, 0, 0.012).scale.z = 0.8;
  ring(0.017, 0.004, 0.0008, gold);
  ring(0.216, 0.034, 0.0014);
  for (const z of [0.2, 0.232]) ring(z, 0.003, 0.0026, gold);
  ring(0.545, 0.018, 0.0013);
  for (const z of [0.537, 0.553]) ring(z, 0.0025, 0.0024, gold);
  ring(length - 0.002, 0.004, 0.0014, gold);

  // 입술을 대는 판과 취구
  add(g, new SphereGeometry(1, 28, 16), bright, 0, r * 0.62, lip).scale.set(0.0135, 0.0062, 0.0215);
  add(g, new CylinderGeometry(0.0048, 0.0048, 0.002, 20), dark, 0, r * 0.62 + 0.0057, lip).scale.z = 1.25;

  // 키를 잇는 축과 그것을 받치는 기둥. 연주자 쪽 옆면을 따라간다
  const side = -r - 0.0015;
  const high = r * 0.62;
  for (const [a, b] of [[0.262, 0.385], [0.398, 0.53], [0.566, 0.645]]) {
    rod(g, V(side, high, a), V(side, high, b), 0.0019, shade);
    for (const z of [a, (a + b) / 2, b]) {
      add(g, new SphereGeometry(0.0031, 12, 8), bright, side, high, z);
      rod(g, V(side, high, z), V(-r * 0.7, 0, z), 0.0016, shade);
    }
  }
  rod(g, V(-side, high, 0.29), V(-side, high, 0.41), 0.0016, shade);

  // 음 구멍의 굴뚝. 덮개가 떠 있을 때 그 밑으로 보인다
  const chimney = (x: number, z: number, radius: number) => rod(g, V(x * 0.6, r * 0.7, z), V(x, r + 0.0016, z), radius, shade);
  const arm = (x: number, z: number) => rod(g, V(side, high, z), V(x, r + 0.0042, z), 0.0016, shade);

  // 손가락이 직접 누르지 않는 덮개. 곁의 키를 따라 움직인다
  const extras = [
    { z: 0.262, radius: 0.0062, key: -1 },
    { z: 0.385, radius: 0.0082, key: 4 },
    { z: 0.404, radius: 0.0078, key: 5 },
    { z: 0.527, radius: 0.0084, key: 8 },
    { z: 0.578, radius: 0.0086, key: -1 },
    { z: 0.602, radius: 0.0086, key: -1 },
    { z: 0.627, radius: 0.0086, key: -1 },
  ];
  const moving: { part: Group; rest: number; key: number; way: 1 | -1 }[] = [];
  const attach = (part: Group, x: number, y: number, z: number, key: number, way: 1 | -1) => {
    const merged = mergeStatic(part);
    merged.position.set(x, y, z);
    object.add(merged);
    if (key >= 0) moving.push({ part: merged, rest: y, key, way });
  };

  const top = FLUTE.cup;
  KEY_SPOTS.forEach(({ x, z }, i) => {
    if (i === 0 || i === 4 || i === 8) return;
    chimney(x, z, 0.0066);
    arm(x, z);
  });
  for (const { z, radius } of extras) {
    chimney(0, z, radius * 0.85);
    arm(0, z);
  }
  const object = new Group();
  object.add(mergeStatic(g));
  KEY_SPOTS.forEach(({ x, z, drop = 0 }, i) => {
    if (i === 0) attach(cup(0.0074), 0, -top, z, 0, -1);
    else if (i === 4 || i === 8) attach(lever(), x, top - 0.0005 - drop, z, i, 1);
    else attach(cup(i === 1 ? 0.0066 : 0.0084), x, top, z, i, 1);
  });
  // 새끼손가락 레버는 누르면 반대쪽 덮개가 열린다
  for (const { z, radius, key } of extras) attach(cup(radius), 0, key === 4 || key === 8 ? top - TRAVEL : top, z, key, key === 4 || key === 8 ? -1 : 1);

  return {
    object,
    /** 키마다 눌린 정도(0~1) */
    press(amounts: readonly number[]) {
      for (const { part, rest, key, way } of moving) part.position.y = rest - way * amounts[key] * TRAVEL;
    },
  };
}

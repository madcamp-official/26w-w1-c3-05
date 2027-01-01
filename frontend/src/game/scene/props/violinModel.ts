import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, Shape, SphereGeometry, TorusGeometry, Vector3,
} from "three";
import { shared } from "./mergeStatic";

/**
 * 코드로 만든 바이올린. 원점은 몸통 끝(턱 쪽), +Z는 스크롤, +Y는 줄이 있는 윗면이다.
 * 나중에 GLB 모델로 바꿔도 이 좌표계와 치수만 맞추면 연주 동작은 그대로 쓴다.
 */
export const VIOLIN = {
  body: 0.355,
  bridge: 0.16,
  contact: 0.195,
  nut: 0.485,
  stringHeight: 0.047,
  hairLength: 0.64,
  stickGap: 0.024,
} as const;

const RIB = 0.03;
const varnish = new MeshStandardMaterial({ color: "#6b3a17", roughness: 0.55 });
const sides = new MeshStandardMaterial({ color: "#4a2510", roughness: 0.6 });
const ebony = new MeshStandardMaterial({ color: "#1a1513", roughness: 0.85 });
const maple = new MeshStandardMaterial({ color: "#8a5228", roughness: 0.5 });
const steel = new MeshStandardMaterial({ color: "#d8d4c8", roughness: 0.3, metalness: 0.6 });
const hair = new MeshStandardMaterial({ color: "#f2ead8", roughness: 0.8 });
const stickWood = new MeshStandardMaterial({ color: "#5c2412", roughness: 0.4 });

const mesh = (g: BufferGeometry, m: MeshStandardMaterial, x = 0, y = 0, z = 0) => {
  const o = new Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
};

/** 두 점을 잇는 막대 */
function rod(a: Vector3, b: Vector3, r1: number, r2: number, m: MeshStandardMaterial, sides = 6) {
  const d = b.clone().sub(a);
  const o = mesh(new CylinderGeometry(r2, r1, d.length(), sides), m);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
  return o;
}

function bodyOutline() {
  const s = new Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.06, -0.004, 0.103, 0.03, 0.103, 0.082);
  s.bezierCurveTo(0.103, 0.115, 0.09, 0.128, 0.082, 0.137);
  s.bezierCurveTo(0.05, 0.145, 0.05, 0.2, 0.072, 0.218);
  s.bezierCurveTo(0.08, 0.226, 0.084, 0.25, 0.083, 0.272);
  s.bezierCurveTo(0.08, 0.325, 0.045, 0.352, 0, 0.355);
  s.bezierCurveTo(-0.045, 0.352, -0.08, 0.325, -0.083, 0.272);
  s.bezierCurveTo(-0.084, 0.25, -0.08, 0.226, -0.072, 0.218);
  s.bezierCurveTo(-0.05, 0.2, -0.05, 0.145, -0.082, 0.137);
  s.bezierCurveTo(-0.09, 0.128, -0.103, 0.115, -0.103, 0.082);
  s.bezierCurveTo(-0.103, 0.03, -0.06, -0.004, 0, 0);
  return s;
}

function plate(depth: number, scale: number, m: MeshStandardMaterial, y: number, bevel: number) {
  const g = new ExtrudeGeometry(bodyOutline(), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 });
  g.scale(scale, 1, 1);
  g.rotateX(Math.PI / 2); // 윤곽의 +Y를 악기의 +Z로
  return mesh(g, m, 0, y, 0);
}

function buildViolin() {
  const v = new Group();
  v.add(plate(RIB, 0.96, sides, RIB / 2, 0));
  v.add(plate(0.002, 1, varnish, RIB / 2 + 0.005, 0.004));
  v.add(plate(0.002, 1, varnish, -RIB / 2, 0.004));
  const top = RIB / 2 + 0.009;

  for (const s of [1, -1]) {
    // f홀
    const f = new Path();
    f.moveTo(0.012, -0.03);
    f.bezierCurveTo(-0.006, -0.036, 0.004, -0.006, 0, 0);
    f.bezierCurveTo(-0.004, 0.006, 0.006, 0.036, -0.012, 0.03);
    const pts = f.getPoints(10);
    for (let i = 1; i < pts.length; i++) {
      const at = (p: { x: number; y: number }) => new Vector3(s * (0.042 + p.x * 0.8), top, VIOLIN.bridge + 0.004 + p.y);
      v.add(rod(at(pts[i - 1]), at(pts[i]), 0.0022, 0.0022, ebony, 5));
    }
  }

  // 지판, 넥, 줄받침, 줄걸이판, 턱받침
  const board = mesh(new BoxGeometry(0.034, 0.006, 0.27), ebony, 0, 0.041, 0.35);
  board.rotation.x = 0.03;
  v.add(board);
  const neck = mesh(new CylinderGeometry(0.0115, 0.014, 0.15, 10), maple, 0, 0.027, 0.42);
  neck.rotation.x = Math.PI / 2;
  neck.scale.z = 0.95;
  v.add(neck);
  v.add(mesh(new BoxGeometry(0.03, 0.03, 0.025), maple, 0, 0.02, 0.352));
  v.add(mesh(new BoxGeometry(0.04, VIOLIN.stringHeight - top, 0.004), maple, 0, (VIOLIN.stringHeight + top) / 2, VIOLIN.bridge));
  const tail = mesh(new CylinderGeometry(0.02, 0.009, 0.1, 4, 1), ebony, 0, top + 0.011, 0.062);
  tail.rotation.set(Math.PI / 2, 0, 0);
  tail.scale.z = 0.3;
  v.add(tail);
  const chin = mesh(new SphereGeometry(0.04, 16, 10), ebony, 0.055, top + 0.008, 0.035);
  chin.scale.set(1, 0.3, 0.8);
  v.add(chin);

  // 줄 네 개. 연주자 왼쪽(+X)이 가장 낮은 G현
  for (let i = 0; i < 4; i++) {
    const k = 1.5 - i;
    const r = 0.0011 - i * 0.00015;
    v.add(rod(new Vector3(k * 0.011, VIOLIN.stringHeight, VIOLIN.bridge), new Vector3(k * 0.0055, 0.047, VIOLIN.nut), r, r, steel, 5));
    v.add(rod(new Vector3(k * 0.007, top + 0.014, 0.11), new Vector3(k * 0.011, VIOLIN.stringHeight, VIOLIN.bridge), r, r, steel, 5));
  }

  // 줄감개집과 스크롤
  const box = mesh(new BoxGeometry(0.022, 0.022, 0.075), maple, 0, 0.026, 0.522);
  box.rotation.x = 0.2;
  v.add(box);
  for (const [r, t] of [[0.013, 0.0065], [0.006, 0.0055]]) {
    const ring = mesh(new TorusGeometry(r, t, 8, 18), maple, 0, 0.012, 0.572);
    ring.rotation.y = Math.PI / 2;
    ring.scale.z = 1.7;
    v.add(ring);
  }
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1;
    const z = 0.497 + i * 0.016;
    const y = 0.03 - i * 0.003;
    v.add(rod(new Vector3(-s * 0.014, y, z), new Vector3(s * 0.034, y, z), 0.003, 0.0035, ebony));
    const head = mesh(new SphereGeometry(0.008, 10, 8), ebony, s * 0.038, y, z);
    head.scale.set(1, 1, 0.45);
    v.add(head);
  }
  return v;
}

function buildBow() {
  const b = new Group();
  const len = VIOLIN.hairLength;
  b.add(mesh(new BoxGeometry(0.009, 0.0012, len), hair, 0, 0, len / 2));
  const steps = 8;
  const point = (t: number) => new Vector3(0, VIOLIN.stickGap - Math.sin(t * Math.PI) * 0.01, -0.05 + t * (len + 0.055));
  for (let i = 0; i < steps; i++) b.add(rod(point(i / steps), point((i + 1) / steps), 0.0045, 0.0042, stickWood, 8));
  b.add(mesh(new BoxGeometry(0.011, VIOLIN.stickGap, 0.035), ebony, 0, VIOLIN.stickGap / 2, 0));
  b.add(mesh(new BoxGeometry(0.008, VIOLIN.stickGap, 0.012), ebony, 0, VIOLIN.stickGap / 2, len));
  b.add(mesh(new CylinderGeometry(0.0055, 0.0055, 0.014, 8), steel, 0, VIOLIN.stickGap, -0.055).rotateX(Math.PI / 2));
  return b;
}

export const createViolin = shared(buildViolin);
/** 원점은 손잡이 쪽 활털, +Z는 활 끝, +Y는 활대 쪽이다. */
export const createBow = shared(buildBow);

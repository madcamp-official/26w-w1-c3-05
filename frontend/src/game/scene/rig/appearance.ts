import {
  type Bone, BufferAttribute, BufferGeometry, Color, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, type Object3D, type SkinnedMesh, TorusGeometry, BoxGeometry, CylinderGeometry, Vector3,
} from "three";
import { mergeStatic } from "../props/mergeStatic";

export type HairStyle = "own" | "buzz" | "balding" | "slick" | "curly" | "bun" | "long";
export type Look = {
  body: "man" | "woman";
  skin?: string;
  hair?: string;
  hairStyle?: HairStyle;
  beard?: "full" | "goatee" | "mustache";
  glasses?: "round" | "square";
  /** 나비넥타이 색. 없으면 모델의 넥타이를 그대로 쓴다 */
  bowTie?: string;
  /** 얼굴형. 가로, 세로, 앞뒤 배율 */
  face?: [x: number, y: number, z: number];
  /** 키 배율 */
  height?: number;
};

/** 모델의 재질 이름이 남녀마다 달라서 부위로 묶는다. */
const PART: Record<string, "skin" | "hair" | "brow" | "eye" | "tie"> = {
  Skin: "skin", Hair: "hair", Hair_Blond: "hair", Eyebrows: "brow", Hair_Brown: "brow", Eye: "eye", Brown: "eye", Tie: "tie",
};
const isHead = (mesh: Object3D) => /^Suit_Head/.test(mesh.name);

export function applyLook(root: Object3D, look: Look) {
  const head = root.getObjectByName("Head") as Bone;
  const hair = new MeshStandardMaterial({ color: look.hair ?? "#412914", roughness: 0.6, flatShading: true });
  const face: Record<string, SkinnedMesh[]> = {};

  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const mat = (mesh.material as MeshStandardMaterial).clone();
    const part = PART[mat.name];
    mat.metalness = 0;
    mat.roughness = part === "hair" ? 0.6 : 0.8;
    if (part === "skin" && look.skin) mat.color = new Color(look.skin);
    if (look.hair && part === "hair") mat.color = new Color(look.hair);
    // 눈썹은 머리색보다 조금 어둡게
    if (look.hair && part === "brow") mat.color = new Color(look.hair).multiplyScalar(0.6);
    if (!part && look.body === "woman" && mat.name === "Black") mat.color = new Color("#1f1e24");
    mesh.material = mat;
    if (part && (isHead(mesh) || part === "tie")) (face[part] ??= []).push(mesh);
  });

  const extra = new Group();
  extra.scale.setScalar(0.01); // 뼈대 배율이 100이라 미터 단위로 되돌린다
  const scalp = face.skin?.length ? toBoneSpace(face.skin[0], head) : null;
  const style = look.hairStyle ?? "own";
  if (style !== "own") {
    face.hair?.forEach((m) => (m.visible = false));
    for (const g of hairGeometry(style, scalp, look.body)) extra.add(solid(g, hair));
  }
  if (look.beard && scalp) for (const g of beardGeometry(look.beard, scalp)) extra.add(solid(g, hair));
  if (look.glasses) extra.add(glasses(look.glasses));
  head.add(mergeStatic(extra)); // 머릿결처럼 조각이 많은 것을 재질별로 합친다
  if (look.face) head.scale.set(...look.face);

  if (look.bowTie && look.body === "man") {
    // 넥타이를 숨기면 옷에 구멍이 나서, 셔츠 색으로 칠해 셔츠 앞섶처럼 보이게 한다
    face.tie?.forEach((m) => (m.material as MeshStandardMaterial).color.set("#a3a3a3"));
    const tie = bowTie(look.bowTie);
    tie.scale.setScalar(0.01);
    (root.getObjectByName("Neck") as Bone).add(mergeStatic(tie));
  }
  root.scale.setScalar(look.height ?? 1);
}

const solid = (g: BufferGeometry, m: MeshStandardMaterial) => {
  const mesh = new Mesh(g, m);
  mesh.castShadow = true;
  return mesh;
};

/** T포즈의 스킨 메시를 머리뼈 기준 미터 좌표의 삼각형 목록으로 푼다. */
function toBoneSpace(mesh: SkinnedMesh, bone: Bone) {
  const inverse = bone.matrixWorld.clone().invert();
  const index = mesh.geometry.index;
  const count = index ? index.count : mesh.geometry.attributes.position.count;
  return Array.from({ length: count }, (_, i) => {
    const v = new Vector3();
    mesh.getVertexPosition(index ? index.getX(i) : i, v);
    return mesh.localToWorld(v).applyMatrix4(inverse).multiplyScalar(100);
  });
}

function fromTriangles(points: Vector3[]) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(points.flatMap((p) => [p.x, p.y, p.z])), 3));
  g.computeVertexNormals();
  return g;
}

/** 삼각형 중 keep을 만족하는 것만 남기고, 중심에서 바깥으로 thickness만큼 띄운다. */
function shell(points: Vector3[], keep: (c: Vector3) => boolean, center: Vector3, thickness: number) {
  const out: Vector3[] = [];
  for (let i = 0; i + 2 < points.length; i += 3) {
    const tri = [points[i], points[i + 1], points[i + 2]];
    const c = tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3);
    if (keep(c)) for (const p of tri) out.push(p.clone().add(p.clone().sub(center).normalize().multiplyScalar(thickness)));
  }
  return fromTriangles(out);
}

const SKULL = new Vector3(0, 0.12, 0.0);

/** 이마와 얼굴을 뺀 머리카락 영역. line은 이마 선 높이 */
const hairZone = (line: number) => (c: Vector3) => {
  if (c.z > 0.055) return c.y > line;
  if (c.z > 0.0) return c.y > 0.125 + (c.z / 0.055) * (line - 0.125);
  return c.y > 0.03 - Math.min(0, c.z) * 0.1;
};

/** 두피가 없는 여자 모델에도 씌울 수 있는 둥근 머리 덮개 */
function cap(radius: [number, number, number], line: number, rough = 0) {
  const g = new IcosahedronGeometry(1, 4);
  const p = g.attributes.position;
  const pts = Array.from({ length: p.count }, (_, i) => {
    const v = new Vector3().fromBufferAttribute(p, i);
    const bump = 1 + rough * Math.sin(v.x * 13) * Math.cos(v.y * 11 + v.z * 9);
    return v.multiplyScalar(bump).multiply(new Vector3(...radius)).add(new Vector3(0, 0.122, -0.008));
  });
  const nape = (v: Vector3) => 0.03 - v.z * 0.1;
  const zone = hairZone(line);
  // 목덜미는 삼각형을 통째로 버리면 톱니가 생겨서, 경계까지 끌어올려 매끈하게 자른다
  for (const v of pts) if (v.z < 0 && v.y < nape(v) && v.y > nape(v) - 0.03) v.y = nape(v) + 0.0005;
  return shell(pts, zone, SKULL, 0);
}

function hairGeometry(style: HairStyle, scalp: Vector3[] | null, body: Look["body"]): BufferGeometry[] {
  const fitted = (keep: (c: Vector3) => boolean, t: number) => (scalp ? [shell(scalp, keep, SKULL, t)] : []);
  const round: [number, number, number] = body === "man" ? [0.117, 0.138, 0.128] : [0.108, 0.132, 0.126];
  switch (style) {
    case "buzz":
      return body === "man" ? fitted(hairZone(0.19), 0.005) : [cap(round, 0.19)];
    case "balding":
      return fitted((c) => hairZone(0.19)(c) && c.y < 0.165 && c.z < 0.04, 0.014);
    case "slick": {
      return [cap([round[0], round[1] * 1.05, round[2] * 1.06], 0.196, 0.02)];
    }
    case "curly": {
      const base = new IcosahedronGeometry(1, 2);
      const seen = new Set<string>();
      const curls: BufferGeometry[] = [cap(round, 0.19)];
      const p = base.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const v = new Vector3().fromBufferAttribute(p, i);
        const id = v.toArray().map((n) => n.toFixed(2)).join();
        if (seen.has(id)) continue;
        seen.add(id);
        const at = v.multiply(new Vector3(...round)).add(new Vector3(0, 0.13, -0.008));
        if (!hairZone(0.2)(at)) continue;
        const wobble = (n: number) => Math.sin(i * n + n);
        const r = 0.034 + 0.009 * wobble(2.4);
        at.addScaledVector(at.clone().sub(SKULL).normalize(), -0.012 + 0.006 * wobble(3.7));
        curls.push(
          new IcosahedronGeometry(r, 1)
            .scale(1, 0.82 + 0.15 * wobble(1.3), 1)
            .rotateX(wobble(5.1) * 2)
            .rotateZ(wobble(4.3) * 2)
            .translate(at.x + 0.006 * wobble(7.9), at.y, at.z),
        );
      }
      return curls;
    }
    case "bun":
      return [cap(round, 0.188, 0.012), new IcosahedronGeometry(0.052, 2).scale(1, 0.9, 0.9).translate(0, 0.205, -0.145)];
    case "long": {
      // 뒤통수를 따라 길이가 조금씩 다른 머릿결을 늘어뜨린다
      const strands = Array.from({ length: 13 }, (_, i) => {
        const a = ((i / 12) * 2 - 1) * 1.75;
        const length = 0.27 + 0.025 * Math.sin(i * 2.3);
        return new CylinderGeometry(0.036, 0.016, length, 5)
          .scale(1, 1, 0.55)
          .rotateX(0.07)
          .rotateY(a + Math.PI)
          .translate(Math.sin(a) * 0.088, 0.135 - length / 2, -0.022 - Math.cos(a) * 0.088);
      });
      return [cap(round, 0.188, 0.012), ...strands];
    }
    case "own":
      return [];
  }
}

function beardGeometry(kind: NonNullable<Look["beard"]>, skin: Vector3[]): BufferGeometry[] {
  const chin = new Vector3(0, 0.05, 0.02);
  const mustache = [1, -1].map((s) =>
    new IcosahedronGeometry(1, 1).scale(0.024, 0.0085, 0.012).rotateZ(-0.28 * s).translate(0.019 * s, 0.05, 0.119),
  );
  if (kind === "mustache") return mustache;
  const jaw = (c: Vector3) => c.y > -0.03 && c.y < 0.052 && c.z > 0.005 + (c.y < 0 ? 0.03 : 0);
  if (kind === "goatee") return [shell(skin, (c) => jaw(c) && c.y < 0.035 && Math.abs(c.x) < 0.036 && c.z > 0.05, chin, 0.012), ...mustache];
  const sideburn = (c: Vector3) => c.y >= 0.05 && c.y < 0.1 && Math.abs(c.x) > 0.075 && c.z < 0.045 && c.z > -0.02;
  return [shell(skin, (c) => jaw(c) || sideburn(c), chin, 0.011), ...mustache];
}

const frame = new MeshStandardMaterial({ color: "#17141a", roughness: 0.4 });

function glasses(kind: NonNullable<Look["glasses"]>) {
  const g = new Group();
  const y = 0.108;
  const z = 0.131;
  for (const s of [1, -1]) {
    const rim = kind === "round" ? new TorusGeometry(0.027, 0.0032, 8, 22) : new TorusGeometry(0.034, 0.0036, 6, 4).rotateZ(Math.PI / 4).scale(1.12, 0.82, 1);
    g.add(solid(rim.translate(0.041 * s, y, z), frame));
    const arm = solid(new BoxGeometry(0.0035, 0.0055, 0.135), frame);
    arm.position.set(0.096 * s, y + 0.006, 0.062);
    arm.rotation.y = 0.17 * s;
    g.add(arm);
    const hinge = solid(new BoxGeometry(0.03, 0.0055, 0.004), frame);
    hinge.position.set(0.08 * s, y + 0.006, z - 0.002);
    g.add(hinge);
  }
  const bridge = solid(new CylinderGeometry(0.0028, 0.0028, 0.028, 6), frame);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, y + 0.006, z + 0.002);
  g.add(bridge);
  return g;
}

/** 목뼈 기준 위치에 나비넥타이를 단다. */
function bowTie(color: string) {
  const m = new MeshStandardMaterial({ color, roughness: 0.7, flatShading: true });
  const g = new Group();
  for (const s of [1, -1]) {
    const wing = solid(new CylinderGeometry(0.024, 0.009, 0.048, 4), m);
    wing.rotation.z = (-Math.PI / 2) * s;
    wing.scale.z = 0.5;
    wing.position.x = 0.03 * s;
    g.add(wing);
  }
  g.add(solid(new BoxGeometry(0.016, 0.02, 0.018), m));
  const holder = new Group();
  g.position.set(0, -0.008, 0.082);
  holder.add(g);
  return holder;
}

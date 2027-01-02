import { type Bone, type BufferGeometry, type Mesh, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { applyLook, type Look } from "./appearance";
import { type Limb, setWorldPos, setWorldQuat, solveTwoBone, hingeBasis, rotateWorld, worldPos } from "./boneMath";

export type Side = "L" | "R";
export type Finger = "Index" | "Middle" | "Ring" | "Pinky";
export const FINGERS: Finger[] = ["Index", "Middle", "Ring", "Pinky"];

/** 앉았을 때 엉덩이 관절 높이(m). 의자 높이에 맞춘 값 */
const SEATED_HIP = 0.564;

const X = new Vector3(1, 0, 0);

/** Quaternius 정장 캐릭터(뼈 62개, 남녀 공통)를 다루는 리그. 악기별 연주 동작은 이 위에 얹는다. */
export class MusicianRig {
  readonly root: Object3D;
  readonly arms: Record<Side, Limb>;
  private readonly legs: Record<Side, Limb>;
  private restoreBody: (() => void)[] = [];
  private readonly hipHeight: number;
  private readonly bones = new Map<string, Bone>();
  private readonly rest = new Map<Bone, { p: Vector3; q: Quaternion }>();

  constructor(source: Object3D, look: Look = { body: "man" }) {
    this.root = clone(source);
    this.root.traverse((o) => {
      if ((o as Bone).isBone) this.bones.set(o.name, o as Bone);
    });
    this.root.updateMatrixWorld(true);
    this.root.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (mesh.isSkinnedMesh) {
        mesh.skeleton.pose(); // 파일의 기본 자세가 걷는 중이라 T포즈로 되돌린다
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    this.root.updateMatrixWorld(true);
    applyLook(this.root, look);
    this.root.updateMatrixWorld(true);
    this.bones.forEach((b) => this.rest.set(b, { p: b.position.clone(), q: b.quaternion.clone() }));

    const length = (from: string, to: string) => worldPos(this.bone(from)).distanceTo(worldPos(this.bone(to)));
    const arm = (s: Side): Limb => ({
      upper: this.bone(`UpperArm${s}`),
      lower: this.bone(`LowerArm${s}`),
      upperLength: length(`UpperArm${s}`, `LowerArm${s}`),
      lowerLength: length(`LowerArm${s}`, `Wrist${s}`),
      upperAxis: ["z", s === "L" ? -1 : 1],
      lowerAxis: ["z", s === "L" ? -1 : 1],
    });
    const leg = (s: Side): Limb => ({
      upper: this.bone(`UpperLeg${s}`),
      lower: this.bone(`LowerLeg${s}`),
      upperLength: length(`UpperLeg${s}`, `LowerLeg${s}`),
      lowerLength: length(`LowerLeg${s}`, `Foot${s}`),
      // 남녀 모델의 허벅지 뼈 축이 달라서, T포즈에서 몸의 오른쪽-왼쪽 방향과 나란한 축을 찾는다
      upperAxis: this.sideAxis(this.bone(`UpperLeg${s}`)),
      lowerAxis: ["x", 1],
    });
    this.arms = { L: arm("L"), R: arm("R") };
    this.legs = { L: leg("L"), R: leg("R") };
    this.hipHeight = this.root.worldToLocal(worldPos(this.bone("UpperLegL"))).y * this.root.scale.y;
  }

  bone(name: string) {
    const b = this.bones.get(name);
    if (!b) throw new Error(`뼈를 찾을 수 없음: ${name}`);
    return b;
  }

  /** 매 프레임 기본 자세에서 다시 계산한다. 오차가 쌓이지 않는다. */
  reset() {
    this.rest.forEach(({ p, q }, b) => {
      b.position.copy(p);
      b.quaternion.copy(q);
    });
  }

  /** 지금 자세를 적어 둔다. blendFrom과 함께 두 자세를 섞을 때 쓴다 */
  snapshot() {
    return [...this.rest.keys()].map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone() }));
  }

  /** 적어 둔 자세에서 지금 자세로 k(0~1)만큼만 간다. */
  blendFrom(from: ReturnType<MusicianRig["snapshot"]>, k: number) {
    if (k >= 1) return;
    for (const { b, p, q } of from) {
      b.position.lerpVectors(p, b.position.clone(), k);
      b.quaternion.copy(q.slerp(b.quaternion, k));
    }
  }

  /** 1인칭에서는 팔과 손만 그린다. 머리와 몸통은 카메라 바로 앞이라 시야를 가린다. */
  setArmsOnly(on: boolean) {
    if (!on) {
      this.restoreBody.forEach((undo) => undo());
      this.restoreBody = [];
      return;
    }
    if (this.restoreBody.length) return;
    this.root.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (!(o as Mesh).isMesh) return;
      if (!mesh.isSkinnedMesh || !/^Suit_Body/.test(mesh.name)) {
        const shown = mesh.visible;
        mesh.visible = false;
        this.restoreBody.push(() => (mesh.visible = shown));
        return;
      }
      const full = mesh.geometry;
      mesh.geometry = armTriangles(mesh);
      this.restoreBody.push(() => {
        mesh.geometry.dispose();
        mesh.geometry = full;
      });
    });
  }

  /** 의자에 앉힌다. */
  sit() {
    this.plant(this.hipHeight - SEATED_HIP, { L: 0.44, R: 0.36 }, 0.17);
  }

  /** 세운다. 무릎이 완전히 펴지지 않게 아주 조금만 낮춘다. */
  stand() {
    this.plant(0.015, { L: 0.1, R: 0.03 }, 0.14);
  }

  /** 발을 바닥에 고정하고, 몸이 흔들리면 무릎이 따라가게 한다. */
  private plant(drop: number, heelZ: Record<Side, number>, heelX: number) {
    const body = this.bone("Body");
    body.position.addScaledVector(this.localUp(body), -drop);
    const q = this.root.getWorldQuaternion(new Quaternion());
    const toWorld = (v: Vector3) => this.root.localToWorld(v.divideScalar(this.root.scale.x));
    const hinge = X.clone().applyQuaternion(q);
    for (const s of ["L", "R"] as const) {
      const x = s === "L" ? 1 : -1;
      const foot = this.bone(`Foot${s}`);
      const heel = toWorld(new Vector3(heelX * x, 0.023, heelZ[s]));
      const toe = new Vector3(0.22 * x, 0, 1).applyQuaternion(q);
      setWorldPos(foot, heel);
      setWorldQuat(foot, hingeBasis(toe, hinge, "x", 1));
      const pole = new Vector3(0.12 * x, 0.6, 1).applyQuaternion(q);
      solveTwoBone(this.legs[s], heel.clone().add(new Vector3(0, 0.03, 0)), pole);
    }
  }

  /** 팔이 모자란 만큼만 어깨(쇄골)를 목표 쪽으로 내민다. */
  reachShoulder(side: Side, target: Vector3, maxAngle: number) {
    const arm = this.arms[side];
    const length = (arm.upperLength + arm.lowerLength) * 0.985;
    const clavicle = this.bone(`Shoulder${side}`);
    const pivot = worldPos(clavicle);
    const tip = worldPos(arm.upper).sub(pivot);
    const full = new Quaternion().setFromUnitVectors(tip.clone().normalize(), target.clone().sub(pivot).normalize());
    const angle = 2 * Math.acos(Math.min(1, Math.abs(full.w)));
    const limit = angle > 0 ? Math.min(1, maxAngle / angle) : 0;
    const gap = (k: number) => {
      const q = new Quaternion().slerp(full, k);
      return { q, short: pivot.clone().add(tip.clone().applyQuaternion(q)).distanceTo(target) - length };
    };
    if (gap(0).short <= 0) return;
    let lo = 0;
    let hi = limit;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      if (gap(mid).short > 0) lo = mid;
      else hi = mid;
    }
    rotateWorld(clavicle, gap(hi).q);
  }

  /** 손가락 마디 세 개를 굽힌다. 값은 라디안이고 클수록 많이 굽는다. */
  curl(side: Side, finger: Finger, joints: [number, number, number], spread = 0) {
    joints.forEach((angle, i) => {
      const b = this.bone(`${finger}${i + 2}${side}`);
      b.quaternion.multiply(new Quaternion().setFromAxisAngle(X, -angle));
      if (i === 0 && spread) b.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), spread));
    });
  }

  /** 손가락 끝을 target에 댄다. 지금 굽힌 모양에서 출발해 끝마디부터 조금씩 돌린다(CCD). */
  touch(side: Side, finger: Finger, target: Vector3, iterations = 4) {
    const tip = this.fingertip(side, finger);
    for (let n = 0; n < iterations; n++) {
      for (const i of [4, 3, 2]) {
        const b = this.bone(`${finger}${i}${side}`);
        const pivot = worldPos(b);
        const from = worldPos(tip).sub(pivot).normalize();
        const to = target.clone().sub(pivot).normalize();
        rotateWorld(b, new Quaternion().setFromUnitVectors(from, to));
      }
    }
    return worldPos(tip).distanceTo(target);
  }

  /**
   * 손가락을 아치 모양으로 세워 끝을 target에 댄다. press는 끝마디가 향하는 방향, arch는 마디가 솟는 방향이다.
   * touch와 달리 끝마디 각도를 정할 수 있어, 가까이서 봐도 손끝으로 누르는 모양이 나온다.
   */
  pressFinger(side: Side, finger: Finger, target: Vector3, press: Vector3, arch: Vector3) {
    const [base, middle, last] = [2, 3, 4].map((i) => this.bone(`${finger}${i}${side}`));
    const tip = this.fingertip(side, finger);
    const length = (a: Object3D, b: Object3D) => worldPos(a).distanceTo(worldPos(b));
    const dir = press.clone().normalize();
    const joint = target.clone().addScaledVector(dir, -length(last, tip));
    const limb: Limb = {
      upper: base, lower: middle, upperLength: length(base, middle), lowerLength: length(middle, last), upperAxis: ["x", -1], lowerAxis: ["x", -1],
    };
    solveTwoBone(limb, joint, arch);
    const hinge = X.clone().negate().applyQuaternion(middle.getWorldQuaternion(new Quaternion()));
    setWorldQuat(last, hingeBasis(dir, hinge, "x", -1));
    return worldPos(tip).distanceTo(target);
  }

  /** 손목에서 손가락 뿌리 관절까지의 벡터. 손목 기준 좌표라 손목 회전을 곱해서 쓴다. */
  knuckleOffset(side: Side, finger: Finger) {
    const wrist = this.bone(`Wrist${side}`);
    const q = wrist.getWorldQuaternion(new Quaternion()).invert();
    return worldPos(this.bone(`${finger}2${side}`)).sub(worldPos(wrist)).applyQuaternion(q);
  }

  /** 손가락을 가늘게 만든다. 길이는 그대로다. 원본은 멀리서 보는 용도라 지판 옆에 두면 너무 굵다. */
  slimFingers(amount: number) {
    this.root.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (mesh.isSkinnedMesh) mesh.geometry = slimmed(mesh, amount);
    });
  }

  fingertip(side: Side, finger: Finger) {
    const tip = this.bone(`${finger}4${side}`).children[0];
    if (!tip) throw new Error(`손가락 끝을 찾을 수 없음: ${finger}${side}`);
    return tip;
  }

  /** 엄지는 악기마다 대는 위치가 달라서, 마디별 월드 방향을 직접 지정한다. */
  aimThumb(side: Side, directions: [Vector3, Vector3, Vector3]) {
    directions.forEach((dir, i) => {
      const b = this.bone(`Thumb${i + 1}${side}`);
      const now = new Vector3(0, 1, 0).applyQuaternion(b.getWorldQuaternion(new Quaternion()));
      rotateWorld(b, new Quaternion().setFromUnitVectors(now, dir.clone().normalize()));
    });
  }

  /** 엄지 마디마다 지나갈 점을 정해서 넥처럼 둥근 것을 감싸게 한다. */
  pointThumb(side: Side, points: [Vector3, Vector3, Vector3]) {
    points.forEach((point, i) => {
      const b = this.bone(`Thumb${i + 1}${side}`);
      const now = new Vector3(0, 1, 0).applyQuaternion(b.getWorldQuaternion(new Quaternion()));
      rotateWorld(b, new Quaternion().setFromUnitVectors(now, point.clone().sub(worldPos(b)).normalize()));
    });
  }

  private localUp(b: Bone) {
    // 부모 뼈대의 배율이 100이라 월드 1m가 로컬 0.01이다
    const parent = b.parent!;
    parent.updateWorldMatrix(true, false);
    const o = parent.worldToLocal(new Vector3(0, 0, 0));
    return parent.worldToLocal(new Vector3(0, 1, 0)).sub(o);
  }

  private sideAxis(b: Bone): ["x" | "z", 1 | -1] {
    const q = b.getWorldQuaternion(new Quaternion());
    const x = X.clone().applyQuaternion(q).x;
    if (Math.abs(x) > 0.7) return ["x", x > 0 ? 1 : -1];
    return ["z", new Vector3(0, 0, 1).applyQuaternion(q).x > 0 ? 1 : -1];
  }
}

/** 손가락 마디마다 단면의 중심을 기준으로 굵기만 줄인 형상 */
function slimmed(mesh: SkinnedMesh, amount: number): BufferGeometry {
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
  const { bones, boneInverses } = mesh.skeleton;
  const isFinger = bones.map((b) => /^(Index|Middle|Ring|Pinky)[234]|^Thumb[23]/.test(b.name));
  const toBone = boneInverses.map((inverse) => inverse.clone().multiply(mesh.bindMatrix));
  const fromBone = toBone.map((matrix) => matrix.clone().invert());
  const influences = (v: number) =>
    [0, 1, 2, 3].map((k) => ({ bone: skinIndex.getComponent(v, k), weight: skinWeight.getComponent(v, k) })).filter((i) => i.weight > 0);

  const centers = bones.map(() => ({ sum: new Vector3(), weight: 0 }));
  const at = new Vector3();
  for (let v = 0; v < position.count; v++) {
    for (const { bone, weight } of influences(v)) {
      if (!isFinger[bone]) continue;
      centers[bone].sum.addScaledVector(at.fromBufferAttribute(position, v).applyMatrix4(toBone[bone]), weight);
      centers[bone].weight += weight;
    }
  }
  centers.forEach((c) => c.weight && c.sum.divideScalar(c.weight));

  const g = mesh.geometry.clone();
  const moved = new Vector3();
  for (let v = 0; v < position.count; v++) {
    const on = influences(v);
    if (!on.some((i) => isFinger[i.bone])) continue;
    moved.set(0, 0, 0);
    for (const { bone, weight } of on) {
      at.fromBufferAttribute(position, v);
      if (isFinger[bone]) {
        const { sum } = centers[bone];
        at.applyMatrix4(toBone[bone]);
        at.set(sum.x + (at.x - sum.x) * amount, at.y, sum.z + (at.z - sum.z) * amount).applyMatrix4(fromBone[bone]);
      }
      moved.addScaledVector(at, weight);
    }
    g.attributes.position.setXYZ(v, moved.x, moved.y, moved.z);
  }
  return g;
}

/** 팔과 손 뼈에 붙은 삼각형만 남긴 형상.  */
function armTriangles(mesh: SkinnedMesh): BufferGeometry {
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
  const isArm = mesh.skeleton.bones.map((b) => /^(UpperArm|LowerArm|Wrist|Index|Middle|Ring|Pinky|Thumb)/.test(b.name));
  const onArm = (v: number) => {
    let weight = 0;
    for (let k = 0; k < 4; k++) if (isArm[skinIndex.getComponent(v, k)]) weight += skinWeight.getComponent(v, k);
    return weight > 0.6;
  };
  const source = mesh.geometry.index;
  const count = source ? source.count : position.count;
  const kept: number[] = [];
  for (let i = 0; i < count; i += 3) {
    const tri = [0, 1, 2].map((k) => (source ? source.getX(i + k) : i + k));
    if (tri.every(onArm)) kept.push(...tri);
  }
  const g = mesh.geometry.clone();
  g.setIndex(kept);
  return g;
}

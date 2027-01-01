import { type Bone, MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from "three";

const m = new Matrix4();
const pq = new Quaternion();
const qa = new Quaternion();
const vx = new Vector3();
const vy = new Vector3();
const vz = new Vector3();

export const worldPos = (o: Object3D, out = new Vector3()) => o.getWorldPosition(out);
export const worldQuat = (o: Object3D, out = new Quaternion()) => o.getWorldQuaternion(out);

/** 월드 기준 회전을 뼈의 로컬 회전으로 바꿔 넣는다. */
export function setWorldQuat(bone: Bone, q: Quaternion) {
  bone.parent!.getWorldQuaternion(pq);
  bone.quaternion.copy(pq.invert().multiply(q));
}

/** 지금 자세에 월드 기준 회전을 덧붙인다. */
export function rotateWorld(bone: Bone, q: Quaternion) {
  bone.getWorldQuaternion(qa).premultiply(q);
  setWorldQuat(bone, qa.clone());
}

export function setWorldPos(bone: Bone, p: Vector3) {
  bone.parent!.updateWorldMatrix(true, false);
  bone.position.copy(bone.parent!.worldToLocal(p.clone()));
}

/**
 * 뼈의 Y축(길이 방향)을 dir로, 접히는 축을 hinge로 맞춘 월드 회전을 만든다.
 * axis는 이 리그에서 관절이 접히는 로컬 축이다.
 */
export function hingeBasis(dir: Vector3, hinge: Vector3, axis: "x" | "z", sign: 1 | -1, out = new Quaternion()) {
  vy.copy(dir).normalize();
  if (axis === "z") {
    vz.copy(hinge).multiplyScalar(sign);
    vz.addScaledVector(vy, -vz.dot(vy)).normalize();
    vx.crossVectors(vy, vz);
  } else {
    vx.copy(hinge).multiplyScalar(sign);
    vx.addScaledVector(vy, -vx.dot(vy)).normalize();
    vz.crossVectors(vx, vy);
  }
  return out.setFromRotationMatrix(m.makeBasis(vx, vy, vz));
}

/** 손가락 방향과 손바닥 방향으로 손목 회전을 만든다. 양손 모두 손바닥은 로컬 -Z다. */
export const handBasis = (fingers: Vector3, palm: Vector3) => hingeBasis(fingers, palm, "z", -1);

export type Limb = {
  upper: Bone;
  lower: Bone;
  upperLength: number;
  lowerLength: number;
  upperAxis: ["x" | "z", 1 | -1];
  lowerAxis: ["x" | "z", 1 | -1];
};

/**
 * 뼈 두 개짜리 IK. 끝점이 target에 닿도록 팔꿈치(무릎)를 pole 쪽으로 굽힌다.
 * 팔이 닿지 않으면 최대한 뻗고, 남은 거리를 돌려준다.
 */
export function solveTwoBone(limb: Limb, target: Vector3, pole: Vector3) {
  const { upperLength: a, lowerLength: b } = limb;
  const origin = worldPos(limb.upper);
  const toTarget = target.clone().sub(origin);
  const distance = toTarget.length();
  const reach = MathUtils.clamp(distance, Math.abs(a - b) + 0.01, (a + b) * 0.998);
  const dir = toTarget.normalize();
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const cos = MathUtils.clamp((a * a + reach * reach - b * b) / (2 * a * reach), -1, 1);
  const sin = Math.sqrt(1 - cos * cos);
  const mid = dir.clone().multiplyScalar(cos * a).addScaledVector(bend, sin * a);
  const upperDir = mid.clone().normalize();
  const lowerDir = dir.clone().multiplyScalar(reach).sub(mid).normalize();
  const hinge = new Vector3().crossVectors(upperDir, lowerDir).normalize();
  setWorldQuat(limb.upper, hingeBasis(upperDir, hinge, ...limb.upperAxis));
  setWorldQuat(limb.lower, hingeBasis(lowerDir, hinge, ...limb.lowerAxis));
  return Math.max(0, distance - reach);
}

/** 손목 회전의 비틀림 일부를 팔뚝에 나눠 준다. 안 나누면 손목 살이 꼬여 보인다. */
export function shareTwist(forearm: Bone, wristWorld: Quaternion, amount: number) {
  const q = worldQuat(forearm);
  const rel = q.clone().invert().multiply(wristWorld);
  const twist = new Quaternion(0, rel.y, 0, rel.w).normalize();
  if (twist.w < 0) twist.set(0, -twist.y, 0, -twist.w);
  setWorldQuat(forearm, q.multiply(new Quaternion().slerp(twist, amount)));
}

/** 프레임 속도와 무관하게 목표값으로 부드럽게 다가간다. */
export const damp = (from: number, to: number, speed: number, dt: number) => MathUtils.damp(from, to, speed, dt);

export const smoothstep = (x: number) => {
  const t = MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

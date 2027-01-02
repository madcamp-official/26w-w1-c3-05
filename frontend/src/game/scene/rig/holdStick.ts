import { type Object3D, Vector3 } from "three";
import { handBasis, setWorldQuat, shareTwist, solveTwoBone, worldQuat } from "./boneMath";
import { FINGERS, type MusicianRig, type Side } from "./MusicianRig";

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/**
 * 손바닥을 아래로 두고 엄지와 검지로 채를 쥔다. grip(쥐는 곳)과 along(채가 뻗는 방향)은 body 기준이다.
 * 팔이 짧아서 손목이 목표에 못 미친 거리(m)를 돌려준다.
 */
export function holdStick(rig: MusicianRig, body: Object3D, side: Side, grip: Vector3, along: Vector3) {
  const q = worldQuat(body);
  const dir = (d: Vector3) => d.clone().applyQuaternion(q).normalize();
  const x = side === "L" ? 1 : -1;
  const inward = v(-along.z, 0, along.x).multiplyScalar(-x).normalize();
  const down = new Vector3().crossVectors(along, v(along.z, 0, -along.x)).normalize();
  if (down.y > 0) down.negate();
  const fingers = along.clone().addScaledVector(inward, 0.28).addScaledVector(down, 0.12);
  const palm = down.clone().addScaledVector(inward, 0.3);
  const wristQ = handBasis(dir(fingers), dir(palm));
  const knuckle = body.localToWorld(grip.clone().addScaledVector(down, -0.03).addScaledVector(along, -0.02));
  const wrist = knuckle.sub(rig.knuckleOffset(side, "Index").applyQuaternion(wristQ));

  rig.reachShoulder(side, wrist, 0.9);
  const pole = v(0.75 * x, -1, -0.1).applyQuaternion(worldQuat(rig.bone("Chest")));
  const arm = rig.arms[side];
  const short = solveTwoBone(arm, wrist, pole);
  shareTwist(arm.lower, wristQ, 0.55);
  setWorldQuat(rig.bone(`Wrist${side}`), wristQ);
  FINGERS.forEach((f, i) => rig.curl(side, f, [0.95 + i * 0.1, 1.45, 0.9]));
  const at = (a: number, d: number, n: number) =>
    body.localToWorld(grip.clone().addScaledVector(along, a).addScaledVector(down, d).addScaledVector(inward, n));
  rig.pointThumb(side, [at(-0.04, 0.005, 0.03), at(0, 0, 0.018), at(0.05, -0.002, 0.008)]);
  return short;
}

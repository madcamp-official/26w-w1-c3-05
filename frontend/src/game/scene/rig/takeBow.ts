import { MathUtils, type Object3D, Quaternion, Vector3 } from "three";
import { handBasis, rotateWorld, setWorldQuat, shareTwist, solveTwoBone, worldPos, worldQuat } from "./boneMath";
import { FINGERS, type MusicianRig } from "./MusicianRig";
import type { GazeControl } from "./posture";

/** rise는 일어선 정도, lean은 숙인 정도(0~1). stare면 숙이면서 나를 돌아본다 */
export type Bow = { rise: number; lean: number; stare: boolean };

const deg = MathUtils.degToRad;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/**
 * 연주 자세에서 일어서서 인사하는 자세로 넘어간다. 앞서 계산한 연주 자세와 rise만큼 섞는다.
 * props는 손에 드는 악기이고, carry가 인사 자세에서의 위치로 옮긴다.
 */
export function takeBow(rig: MusicianRig, object: Object3D, bow: Bow, watcher: Vector3, gaze: GazeControl, props: Object3D[], carry: () => void) {
  if (bow.rise <= 0) return;
  const body = rig.snapshot();
  const held = props.map((o) => ({ o, p: o.position.clone(), q: o.quaternion.clone() }));

  rig.reset();
  rig.stand();
  rig.root.updateWorldMatrix(true, true);

  const q = worldQuat(object);
  const right = v(1, 0, 0).applyQuaternion(q);
  // 나를 돌아보는 단원은 얼굴이 보이도록 얕게 숙인다
  const angle = bow.lean * deg(bow.stare ? 20 : 40);
  for (const [name, share] of [["Abdomen", 0.55], ["Torso", 0.45]] as const) {
    rotateWorld(rig.bone(name), new Quaternion().setFromAxisAngle(right, angle * share));
  }
  rig.root.updateWorldMatrix(true, true);

  const chestQ = worldQuat(rig.bone("Chest"));
  const dir = (d: Vector3) => d.applyQuaternion(q).normalize();
  for (const side of ["L", "R"] as const) {
    const x = side === "L" ? 1 : -1;
    const wrist = object.localToWorld(v(0.27 * x, 0.86 - bow.lean * 0.08, 0.04 + bow.lean * 0.2));
    rig.reachShoulder(side, wrist, 0.5);
    solveTwoBone(rig.arms[side], wrist, v(0.6 * x, -0.2, -1).applyQuaternion(chestQ));
    const wristQ = handBasis(dir(v(0, -1, 0.12)), dir(v(-x, 0, 0)));
    shareTwist(rig.arms[side].lower, wristQ, 0.55);
    setWorldQuat(rig.bone(`Wrist${side}`), wristQ);
    for (const f of FINGERS) rig.curl(side, f, [0.6, 0.7, 0.45]);
  }

  gaze.lock(bow.stare ? 1 : 0);
  gaze.poseHead(rig, watcher);
  rig.root.updateWorldMatrix(true, true);
  carry();

  rig.blendFrom(body, bow.rise);
  for (const { o, p, q: from } of held) {
    o.position.lerpVectors(p, o.position.clone(), bow.rise);
    o.quaternion.copy(from.slerp(o.quaternion, bow.rise));
  }
}

/** 손에 쥔 물건을 놓는다. axis는 물건의 어느 축(로컬)을 along(몸 기준) 방향으로 둘지, grip은 그 축에서 손이 잡는 거리다. */
export function holdIn(rig: MusicianRig, object: Object3D, prop: Object3D, side: "L" | "R", axis: Vector3, along: Vector3, grip: number) {
  const hand = worldPos(rig.bone(`Middle2${side}`));
  const local = along.clone().normalize();
  prop.quaternion.setFromUnitVectors(axis, local);
  prop.position.copy(object.worldToLocal(hand)).addScaledVector(local, -grip);
}

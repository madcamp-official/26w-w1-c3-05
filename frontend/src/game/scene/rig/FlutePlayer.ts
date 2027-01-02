import { MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from "three";
import { FLUTE, KEY_SPOTS, createMyFlute } from "../props/fluteModel";
import type { Look } from "./appearance";
import { damp, handBasis, setWorldQuat, shareTwist, smoothstep, solveTwoBone, worldQuat } from "./boneMath";
import { fluteFingering } from "./fluteFingering";
import { moodOf } from "./gaze";
import { FINGERS, MusicianRig, type Side } from "./MusicianRig";
import { type PlayerInput, swayBody } from "./posture";

/** 내가 마지막으로 분 음. at은 누른 순간(clock 기준) */
export type Breath = { pitch: string; at: number; duration: number };

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const deg = MathUtils.degToRad;

/**
 * 플루트가 놓이는 자리(내 몸 기준, m와 도). 실제로는 입에 붙어 거의 안 보이므로, 앞으로 내밀어 두 손이 레인 오른쪽에 보이게 한다.
 * at은 왼손 중지 키의 위치, yaw는 발끝이 앞으로 나가는 각도, drop은 발끝이 처지는 각도, roll은 키가 나를 향해 도는 각도다.
 */
const HOLD = { at: v(-0.02, 1.53, 0.34), yaw: 14, drop: 5, roll: 22 };
const ANCHOR = KEY_SPOTS[2].z;
/** 손끝 두께를 감안해 끝 관절이 머무는, 덮개 위의 높이 */
const PAD = 0.0065;
/** 쉬는 손가락이 키에서 떠 있는 높이(검지~새끼). 짧은 손가락은 닿는 만큼만 든다 */
const HOVER = { L: [0.024, 0.024, 0.024, 0.01], R: [0.01, 0.016, 0.009, 0.006] };

/** 플루트를 부는 내 몸. 1인칭으로만 쓰고, 악보가 아니라 키 입력으로만 움직인다. */
export class FlutePlayer {
  readonly object = new Object3D();
  /** 팔이 짧아서 손목이 목표에 못 미친 거리(m) */
  readonly reachError = { L: 0, R: 0 };
  /** 손가락 끝이 목표에서 벗어난 거리(m). 왼손 검지~새끼, 오른손 검지~새끼 */
  readonly fingerError = Array<number>(8).fill(0);
  /** 키마다 눌린 정도(0~1). 순서는 KEY_SPOTS와 같다 */
  press: number[] = [...fluteFingering("B4")];
  private readonly rig: MusicianRig;
  private readonly flute = createMyFlute();
  private play = 0;
  private blowing = 0;

  constructor(source: Object3D, look: Look = { body: "man" }) {
    this.rig = new MusicianRig(source, look);
    this.rig.slimFingers(0.78);
    this.object.add(this.rig.root, this.flute.object);
  }

  setFirstPerson(on: boolean) {
    this.rig.setArmsOnly(on);
  }

  get fluteHeight() {
    return this.flute.object.position.y;
  }

  update(input: PlayerInput, blow: Breath | null) {
    const { clock, dt } = input;
    const resting = input.rest || moodOf(input.gauge) === "over";
    this.play = damp(this.play, resting ? 0 : 1, 2.6, dt);
    const since = blow ? clock - blow.at : Infinity;
    const sounding = blow !== null && since < blow.duration;
    this.blowing = damp(this.blowing, sounding ? 1 : 0, sounding ? 14 : 5, dt);

    // 음이 끝나도 다음 음을 칠 때까지 짚은 모양을 유지한다
    const want = fluteFingering(blow?.pitch ?? "B4");
    this.press = this.press.map((p, i) => damp(p, want[i], 45, dt));
    this.flute.press(this.press);

    this.object.updateWorldMatrix(true, false);
    this.rig.reset();
    swayBody(this.rig, this.object, input, 0.5, 0.12);
    this.rig.stand();
    this.rig.root.updateWorldMatrix(true, true);

    const frame = this.placeFlute(clock, since, blow?.duration ?? 0);
    this.poseLeftHand(frame);
    this.poseRightHand(frame);
  }

  /** 플루트를 놓고, 손 위치를 계산할 기준 축을 돌려준다. */
  private placeFlute(clock: number, since: number, duration: number) {
    const down = 1 - smoothstep(this.play);
    // 음을 시작할 때 살짝 끄덕이고, 부는 동안 악기를 조금 들어 올린다. 긴 음은 비브라토로 떤다
    const nod = since < 1 ? Math.sin(Math.min(1, since / 0.26) * Math.PI) : 0;
    const vibrato = duration > 0.7 && since < duration ? smoothstep((since - 0.25) / 0.4) * Math.sin(clock * 32) : 0;
    const breath = Math.sin(clock * 1.7);
    const tilt = HOLD.drop - this.blowing * 2 + nod * 1.6 + Math.sin(clock * 0.9) * 0.5 + down * 26;
    const origin = HOLD.at.clone().add(v(0, this.blowing * 0.006 - nod * 0.006 + breath * 0.0015 + vibrato * 0.0005 - down * 0.3, 0));

    const yaw = deg(HOLD.yaw);
    const along = v(-Math.cos(yaw) * Math.cos(deg(tilt)), -Math.sin(deg(tilt)), Math.sin(yaw) * Math.cos(deg(tilt)));
    const level = v(0, 1, 0).addScaledVector(along, -along.y).normalize();
    // +X(바깥쪽)에서 본 윗면을 내 쪽으로 기울인다
    const up = level.applyAxisAngle(along, deg(HOLD.roll + vibrato * 0.5));
    const out = new Vector3().crossVectors(up, along);
    const local = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(out, up, along));
    this.flute.object.quaternion.copy(local);
    this.flute.object.position.copy(origin).addScaledVector(along, -ANCHOR);

    const q = worldQuat(this.object);
    const dir = (o: number, u: number, a: number) =>
      v(0, 0, 0).addScaledVector(out, o).addScaledVector(up, u).addScaledVector(along, a).normalize().applyQuaternion(q);
    /** 플루트 기준 좌표(바깥쪽, 위, 발끝 쪽)의 월드 위치 */
    const at = (o: number, u: number, a: number) =>
      this.object.localToWorld(this.flute.object.position.clone().addScaledVector(out, o).addScaledVector(up, u).addScaledVector(along, a));
    return { dir, at };
  }

  /** 왼손은 플루트 바깥쪽에서 손바닥을 내 쪽으로 두고, 손가락을 위로 넘겨 누른다. 엄지는 밑면의 키를 받친다 */
  private poseLeftHand({ dir, at }: Frame) {
    const wristQ = handBasis(dir(-0.12, 1, -0.1), dir(-1, -0.12, 0.05));
    this.placeHand("L", wristQ, at(0.03, 0.006, KEY_SPOTS[1].z), v(0.5, -1, 0.1));
    FINGERS.forEach((_, i) => this.pressKey("L", i, { dir, at }, dir(-0.35, -1, 0), dir(0.5, 1, 0)));
    const open = (1 - this.press[0]) * 0.008;
    const z = KEY_SPOTS[0].z;
    this.rig.pointThumb("L", [at(0.02, -0.034, z - 0.006), at(0.008, -0.029 - open, z - 0.002), at(-0.003, -0.0215 - open, z + 0.002)]);
  }

  /** 오른손은 내 쪽에서 올라와 손가락을 둥글게 세워 누른다. 엄지는 검지 밑에서 관을 받친다 */
  private poseRightHand({ dir, at }: Frame) {
    const wristQ = handBasis(dir(0.3, 0.95, 0), dir(0.95, -0.3, 0));
    this.placeHand("R", wristQ, at(-0.034, -0.002, KEY_SPOTS[5].z + 0.004), v(-0.6, -1, -0.1));
    FINGERS.forEach((_, i) => this.pressKey("R", i, { dir, at }, dir(0.35, -1, 0), dir(-0.5, 1, 0)));
    const z = KEY_SPOTS[5].z;
    this.rig.pointThumb("R", [at(-0.03, -0.045, z - 0.006), at(-0.016, -0.028, z), at(0.002, -0.0185, z + 0.01)]);
  }

  /** 검지 뿌리 관절이 knuckle에 오도록 팔을 뻗는다. pole은 팔꿈치가 향하는 쪽(내 몸 기준) */
  private placeHand(side: Side, wristQ: Quaternion, knuckle: Vector3, pole: Vector3) {
    const wrist = knuckle.sub(this.rig.knuckleOffset(side, "Index").applyQuaternion(wristQ));
    this.rig.reachShoulder(side, wrist, 0.9);
    const arm = this.rig.arms[side];
    this.reachError[side] = solveTwoBone(arm, wrist, pole.applyQuaternion(worldQuat(this.object)));
    shareTwist(arm.lower, wristQ, 0.55);
    setWorldQuat(this.rig.bone(`Wrist${side}`), wristQ);
  }

  private pressKey(side: Side, i: number, { at }: Frame, press: Vector3, arch: Vector3) {
    const key = (side === "L" ? 1 : 5) + i;
    const { x, z, drop = 0 } = KEY_SPOTS[key];
    const off = 1 - this.press[key];
    const target = at(x, FLUTE.cup - drop + PAD - 0.0032 * this.press[key] + HOVER[side][i] * off, z);
    this.fingerError[key - 1] = this.rig.pressFinger(side, FINGERS[i], target, press, arch);
  }
}

type Frame = ReturnType<FlutePlayer["placeFlute"]>;

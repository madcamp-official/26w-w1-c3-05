import { MathUtils, type Object3D, Quaternion, Vector3 } from "three";
import { damp, rotateWorld, smoothstep, worldPos, worldQuat } from "./boneMath";
import type { Fingering } from "./bowing";
import { type Mood, stareAmount } from "./gaze";
import type { MusicianRig } from "./MusicianRig";

export type PlayerInput = {
  /** 악보 시각(초). 연주 중이 아니면 null */
  songTime: number | null;
  /** 계속 흐르는 시각. 호흡과 시선 주기에 쓴다 */
  clock: number;
  dt: number;
  gauge: number;
  bpm: number;
  /** 쳐다볼 대상(사용자 눈)의 월드 좌표 */
  watcher: Vector3;
  /** 실수 직후 잠깐 쳐다보게 할 시각(clock 기준) */
  glanceUntil: number;
  /** 사용자가 키로 낸 음. 내 악기만 쓴다 */
  manual: ManualNote | null;
  /** 연주가 끝나 악기를 내려놓았는지. 내 악기만 쓴다 */
  rest?: boolean;
};

/** 키를 한 번 친 음. at은 누른 순간(clock 기준), duration은 악보가 정하는 길이다. 키를 떼는 시점은 쓰지 않는다 */
export type ManualNote = { fingering: Fingering; at: number; duration: number };

const deg = MathUtils.degToRad;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const FORWARD = new Vector3(0, 0, 1);
const NECK_LIMIT = deg(105);
const TORSO_LIMIT = deg(60);

const turnBy = (axis: Vector3, angle: number) => new Quaternion().setFromAxisAngle(axis, angle);

/** 평소 시선과 사용자를 쳐다보는 시선 사이를 오간다. 목만으로 모자라면 상체까지 비튼다. */
export class GazeControl {
  torsoYaw = 0;
  private stare = 0;
  private delay = 0;

  /** rest는 평소 머리 방향(도) */
  constructor(private readonly phase: number, private readonly rest: { yaw: number; pitch: number; roll: number }) {}

  update(body: Object3D, input: PlayerInput, mood: Mood) {
    const glancing = input.clock < input.glanceUntil;
    const want = Math.max(stareAmount(mood, input.clock, this.phase), glancing ? 1 : 0);
    // 단원마다 반응이 조금씩 늦어서 차례로 돌아본다
    this.delay = want > 0 ? this.delay + input.dt : 0;
    const target = this.delay > this.phase * 0.5 ? want : 0;
    this.stare = damp(this.stare, target, target > this.stare ? 9 : 4, input.dt);

    const to = body.worldToLocal(input.watcher.clone());
    const yaw = Math.atan2(to.x, to.z);
    const lack = MathUtils.clamp(Math.abs(yaw) - NECK_LIMIT + deg(10), 0, TORSO_LIMIT);
    this.torsoYaw = Math.sign(yaw) * lack * smoothstep(this.stare);
  }

  /** 시선을 바로 정한다. 0은 평소 방향, 1은 대상을 똑바로 */
  lock(amount: number) {
    this.stare = amount;
  }

  poseHead(rig: MusicianRig, watcher: Vector3) {
    const chestQ = worldQuat(rig.bone("Chest"));
    const back = chestQ.clone().invert();
    const dir = watcher.clone().sub(worldPos(rig.bone("Head"))).applyQuaternion(back).normalize();
    const k = smoothstep(this.stare);
    const yaw = MathUtils.lerp(deg(this.rest.yaw), MathUtils.clamp(Math.atan2(dir.x, dir.z), -NECK_LIMIT, NECK_LIMIT), k);
    const pitch = MathUtils.lerp(deg(this.rest.pitch), MathUtils.clamp(-Math.asin(dir.y), deg(-30), deg(30)), k);
    const roll = MathUtils.lerp(deg(this.rest.roll), 0, k);
    for (const [name, share] of [["Neck", 0.42], ["Head", 0.58]] as const) {
      const local = turnBy(UP, yaw * share).multiply(turnBy(RIGHT, pitch * share)).multiply(turnBy(FORWARD, roll * share));
      rotateWorld(rig.bone(name), chestQ.clone().multiply(local).multiply(back));
    }
  }
}

/** 박자에 맞춰 상체를 흔든다. amount는 0~1, torsoYaw는 뒤를 돌아볼 때 상체가 도는 각도다. */
export function swayBody(rig: MusicianRig, body: Object3D, input: PlayerInput, phase: number, amount: number, torsoYaw = 0) {
  const beat = ((input.songTime ?? input.clock * 0.55) * input.bpm) / 60;
  const sway = Math.sin((beat / 4) * Math.PI * 2 + phase) * amount;
  const nod = Math.sin(beat * Math.PI * 2 + phase) * amount;
  const breath = Math.sin(input.clock * 1.7 + phase * 5);
  const q = worldQuat(body);
  const axis = (v: Vector3) => v.clone().applyQuaternion(q);
  const turn = (name: string, lean: number, twist: number, tilt: number) =>
    rotateWorld(rig.bone(name), turnBy(axis(FORWARD), tilt).multiply(turnBy(axis(UP), twist)).multiply(turnBy(axis(RIGHT), lean)));
  turn("Hips", deg(3), 0, sway * deg(2.5));
  turn("Abdomen", deg(1) + nod * deg(0.8), sway * deg(2) + torsoYaw * 0.45, sway * deg(2.5));
  turn("Torso", nod * deg(1) + breath * deg(0.4), sway * deg(3) + torsoYaw * 0.55, sway * deg(1.5));
}

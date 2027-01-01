import { MathUtils, type Mesh, type MeshStandardMaterial, Object3D, Quaternion, Vector3 } from "three";
import type { Note } from "../../score/types";
import { VIOLIN, createBow, createViolin } from "../props/violinModel";
import { damp, handBasis, setWorldQuat, shareTwist, smoothstep, solveTwoBone, worldPos, worldQuat } from "./boneMath";
import { BOW_MAX, BOW_MIN, type BowStroke, type Fingering, fingeringOf, planBowing, strokeAt } from "./bowing";
import { moodOf } from "./gaze";
import type { Look } from "./appearance";
import { FINGERS, MusicianRig } from "./MusicianRig";
import { GazeControl, type ManualNote, type PlayerInput, swayBody } from "./posture";

const UP = new Vector3(0, 1, 0);
const deg = MathUtils.degToRad;

/** 가슴 기준 바이올린 위치. 몸이 흔들리면 악기와 양손이 함께 움직인다. */
const HOLD = { x: 0.05, y: 0.095, z: 0.06, yaw: 46, pitch: 2, roll: 16 };
/** 캐릭터 팔이 실제 사람보다 짧아서 악기를 조금 줄인다. */
const INSTRUMENT_SCALE = 0.92;
/** 줄베개(너트)에서 각 손가락이 짚는 위치까지의 거리(m) */
const FINGER_AT = [0.035, 0.064, 0.088, 0.114];
/** 손가락 두께를 감안해 끝 관절이 머무는 높이 */
const FINGERBOARD_TOUCH = VIOLIN.stringHeight + 0.006;

/** 짧게 눌러도 활이 움직이는 게 보이도록 하는 최소 시간(초) */
const MIN_STROKE = 0.16;

type Hold = typeof HOLD;
/** self는 사용자 자신의 몸이다. 악보가 아니라 키 입력으로만 연주하고, 머리는 카메라가 대신한다. */
export type ViolinOptions = { self?: boolean; hold?: Hold };

export class ViolinPlayer {
  readonly object = new Object3D();
  /** 팔이 짧아서 손목이 목표에 못 미친 거리(m). 0이어야 손이 악기에 붙어 있다. */
  readonly reachError = { L: 0, R: 0 };
  /** 왼손 손가락 끝이 목표에서 벗어난 거리(m) */
  readonly fingerError = [0, 0, 0, 0];
  private readonly rig: MusicianRig;
  private readonly violin = createViolin();
  private readonly bow = createBow();
  private readonly strokes: BowStroke[];

  private bowAt = 0.3;
  private stringAngle = 0;
  private press = [0, 0, 0, 0];
  private fingerString = 2;
  private play = 0;
  private energy = 0.4;
  private readonly gaze: GazeControl;
  private manualSide = 1;
  private lastManual = -1;
  private lift = 0;
  private readonly self: boolean;
  private readonly hold: Hold;

  constructor(source: Object3D, score: Note[], private readonly phase = 0, look: Look = { body: "man" }, options: ViolinOptions = {}) {
    this.self = options.self ?? false;
    this.hold = options.hold ?? HOLD;
    this.rig = new MusicianRig(source, look);
    this.strokes = planBowing(score);
    this.gaze = new GazeControl(phase, { yaw: 24, pitch: 13, roll: -9 });
    this.violin.scale.setScalar(INSTRUMENT_SCALE);
    this.bow.scale.setScalar(INSTRUMENT_SCALE);
    if (this.self) darken(this.violin, 0.62); // 카메라 코앞이라 조명을 세게 받아 허옇게 뜬다
    this.object.add(this.rig.root, this.violin, this.bow);
  }

  update(input: PlayerInput) {
    const { dt } = input;
    const mood = moodOf(input.gauge);
    const stroke = this.self || input.songTime === null ? null : strokeAt(this.strokes, input.songTime);
    const manual = this.self ? soundingNote(input) : null;
    const note: Fingering | null = stroke ? fingeringOf(stroke.note.pitch) : (manual?.fingering ?? null);
    // 내 활은 소리를 내지 않을 때 줄에서 살짝 들어 둔다
    this.lift = damp(this.lift, this.self && !manual ? 1 : 0, 16, dt);

    this.play = damp(this.play, mood === "over" ? 0 : 1, 2.2, dt);
    this.energy = damp(this.energy, mood === "immersed" ? 1 : mood === "calm" ? 0.55 : 0.3, 1.5, dt);

    this.object.updateWorldMatrix(true, false);
    this.rig.reset();
    if (!this.self) this.gaze.update(this.object, input, mood);
    swayBody(this.rig, this.object, input, this.phase, stroke || manual ? this.energy * this.play : 0.18, this.gaze.torsoYaw);
    if (this.self) this.rig.stand();
    else this.rig.sit();
    this.rig.root.updateWorldMatrix(true, true);

    this.updateBowing(input, stroke, manual, note);
    const frame = this.placeViolin();
    this.poseLeftHand(frame, input, stroke, manual);
    this.poseRightHand(frame);
    if (!this.self) this.gaze.poseHead(this.rig, input.watcher);
  }

  /** 1인칭일 때는 팔과 손, 악기만 보인다. */
  setFirstPerson(on: boolean) {
    this.rig.setArmsOnly(on);
  }

  private updateBowing(input: PlayerInput, stroke: BowStroke | null, manual: ManualNote | null, note: Fingering | null) {
    if (stroke) {
      const t = (input.songTime! - stroke.start) / (stroke.end - stroke.start);
      // 활 방향이 바뀌는 순간만 살짝 늦추고 나머지는 일정한 속도로 민다
      const target = MathUtils.lerp(stroke.from, stroke.to, MathUtils.lerp(t, smoothstep(t), 0.5));
      this.bowAt = damp(this.bowAt, target, 30, input.dt);
    } else if (manual) {
      if (manual.at !== this.lastManual) {
        this.lastManual = manual.at;
        // 음마다 활 방향을 바꾸되, 남은 활이 짧으면 긴 쪽으로 간다
        this.manualSide *= -1;
        const room = this.manualSide > 0 ? BOW_MAX - this.bowAt : this.bowAt - BOW_MIN;
        if (room < 0.12) this.manualSide *= -1;
      }
      this.bowAt += this.manualSide * 0.5 * input.dt;
      // 길게 누르면 끝에서 방향을 바꿔 이어 간다
      if (this.bowAt > BOW_MAX || this.bowAt < BOW_MIN) {
        this.bowAt = MathUtils.clamp(this.bowAt, BOW_MIN, BOW_MAX);
        this.manualSide *= -1;
      }
    }
    if (note) {
      this.stringAngle = damp(this.stringAngle, (note.string - 1.5) * deg(9), 14, input.dt);
      this.fingerString = damp(this.fingerString, note.string, 18, input.dt);
    }
    // 낮은 손가락은 누른 채로 두는 실제 운지 습관을 따른다
    this.press = this.press.map((v, i) => {
      const finger = i + 1;
      const target = !note || note.finger === 0 ? 0 : finger === note.finger ? 1 : finger < note.finger ? 0.75 : 0;
      return damp(v, target, 26, input.dt);
    });
  }

  /** 바이올린을 어깨에 얹고, 손 위치를 계산할 기준 축을 돌려준다. */
  private placeViolin() {
    const chest = this.rig.bone("Chest");
    const chestQ = worldQuat(chest);
    const local = new Quaternion()
      .setFromAxisAngle(UP, deg(this.hold.yaw))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -deg(this.hold.pitch - (1 - this.play) * 14)))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), deg(this.hold.roll)));
    const q = chestQ.clone().multiply(local);
    const origin = worldPos(chest).add(new Vector3(this.hold.x, this.hold.y, this.hold.z).applyQuaternion(chestQ));
    this.setWorld(this.violin, origin, q);
    const along = new Vector3(0, 0, 1).applyQuaternion(q);
    const up = new Vector3(0, 1, 0).applyQuaternion(q);
    const left = new Vector3(1, 0, 0).applyQuaternion(q);
    const at = (x: number, y: number, z: number) =>
      origin
        .clone()
        .addScaledVector(left, x * INSTRUMENT_SCALE)
        .addScaledVector(up, y * INSTRUMENT_SCALE)
        .addScaledVector(along, z * INSTRUMENT_SCALE);
    return { q, along, up, left, at, chestQ };
  }

  private poseLeftHand(frame: ReturnType<ViolinPlayer["placeViolin"]>, input: PlayerInput, stroke: BowStroke | null, manual: ManualNote | null) {
    const { along, up, left, at, chestQ } = frame;
    // 긴 음에서만 비브라토를 건다
    const held = stroke ? input.songTime! - stroke.start : manual ? input.clock - manual.at - 0.25 : 0;
    const long = stroke ? stroke.note.duration > 0.7 : held > 0;
    const vibrato = long ? smoothstep((held - 0.15) / 0.3) * Math.sin(input.clock * 34) * this.play : 0;
    const cross = (this.fingerString - 1.5) * 0.004;

    const fingers = up.clone().multiplyScalar(0.94).addScaledVector(left, 0.16).addScaledVector(along, -0.14).normalize();
    const palm = left.clone().addScaledVector(along, -0.35 + vibrato * 0.05).normalize();
    const wristQ = handBasis(fingers, palm);
    // 새끼손가락은 짧아서, 짚을 때 손 전체를 몸 쪽으로 당기고 줄 가까이 올린다
    const pinky = this.press[3];
    const knuckle = at(-0.038 - cross + pinky * 0.014, 0.002 + pinky * 0.014, VIOLIN.nut - 0.03 - pinky * 0.02 + vibrato * 0.0025);
    const wrist = knuckle.addScaledVector(fingers, -0.145);

    const pole = new Vector3(0.1, -1, -0.15).applyQuaternion(chestQ);
    this.rig.reachShoulder("L", wrist, 0.9);
    this.reachError.L = solveTwoBone(this.rig.arms.L, wrist, pole);
    shareTwist(this.rig.arms.L.lower, wristQ, 0.55);
    setWorldQuat(this.rig.bone("WristL"), wristQ);

    // 짚는 손가락은 줄 위에, 쉬는 손가락은 줄에서 살짝 떠 있게 둔다
    const stringX = (1.5 - this.fingerString) * 0.0075;
    FINGERS.forEach((name, i) => {
      const p = this.press[i];
      this.rig.curl("L", name, [0.55, 0.8, 0.55]);
      const lift = (1 - p) * (0.022 + i * 0.002) * (this.self ? 1.6 : 1); // 내 손은 차이가 잘 보이게 더 크게 든다
      this.fingerError[i] = this.rig.touch("L", name, at(stringX - lift * 0.5, FINGERBOARD_TOUCH + lift, VIOLIN.nut - FINGER_AT[i]));
    });
    const mix = (u: number, l: number, a: number) =>
      up.clone().multiplyScalar(u).addScaledVector(left, l).addScaledVector(along, a);
    this.rig.aimThumb("L", [mix(0.8, 0.55, 0.05), mix(0.95, 0.2, -0.1), mix(1, -0.1, -0.1)]);
  }

  private poseRightHand(frame: ReturnType<ViolinPlayer["placeViolin"]>) {
    const { along, up, left, at, chestQ } = frame;
    const tilt = new Quaternion().setFromAxisAngle(along, this.stringAngle);
    const bowUp = up.clone().applyQuaternion(tilt);
    // 접점에서 손잡이 쪽을 향하는 방향. 줄과 직각을 유지한다
    const toFrog = left.clone().negate().applyQuaternion(tilt);
    const contact = at((1.5 - this.fingerString) * 0.011, VIOLIN.stringHeight, VIOLIN.contact);

    const rest = 1 - this.play;
    const frog = contact
      .clone()
      .addScaledVector(toFrog, this.bowAt * VIOLIN.hairLength * INSTRUMENT_SCALE)
      .addScaledVector(bowUp, rest * 0.03 + this.lift * 0.02);
    if (rest > 0.001) {
      // 연주를 멈추면 활을 무릎 쪽으로 내린다
      const lap = this.object.localToWorld(this.self ? new Vector3(-0.2, 0.98, 0.36) : new Vector3(-0.16, 0.66, 0.42));
      frog.lerp(lap, smoothstep(rest));
      const down = new Vector3(0.35, 0.28, 0.9).applyQuaternion(chestQ).negate().normalize();
      toFrog.lerp(down, smoothstep(rest)).normalize();
      bowUp.addScaledVector(toFrog, -bowUp.dot(toFrog)).normalize();
    }
    // 활의 로컬 +Z는 손잡이에서 활 끝, +Y는 활대 쪽
    const bowQ = handBasis(bowUp, toFrog); // Y=bowUp, -Z=toFrog
    this.setWorld(this.bow, frog, bowQ);

    const forward = new Vector3().crossVectors(bowUp, toFrog);
    const fingers = forward.clone().multiplyScalar(0.72).addScaledVector(bowUp, -0.62).addScaledVector(toFrog, -0.2).normalize();
    const palm = bowUp.clone().multiplyScalar(-0.72).addScaledVector(forward, -0.62).normalize();
    const wristQ = handBasis(fingers, palm);
    const grip = frog.clone().addScaledVector(bowUp, VIOLIN.stickGap).addScaledVector(toFrog, -0.035);
    const wrist = grip.addScaledVector(fingers, -0.155).addScaledVector(palm, -0.022);

    // 내 오른팔은 시야를 가리지 않게 팔꿈치를 낮춘다
    const pole = (this.self ? new Vector3(-0.5, -1, -0.1) : new Vector3(-0.9, -0.55, -0.25)).applyQuaternion(chestQ);
    this.rig.reachShoulder("R", wrist, 0.9);
    this.reachError.R = solveTwoBone(this.rig.arms.R, wrist, pole);
    shareTwist(this.rig.arms.R.lower, wristQ, 0.55);
    setWorldQuat(this.rig.bone("WristR"), wristQ);
    this.rig.curl("R", "Index", [0.35, 0.6, 0.4]);
    this.rig.curl("R", "Middle", [0.5, 0.7, 0.4]);
    this.rig.curl("R", "Ring", [0.5, 0.7, 0.4]);
    this.rig.curl("R", "Pinky", [0.3, 0.75, 0.4]);
    const mix = (f: number, p: number, t: number) =>
      fingers.clone().multiplyScalar(f).addScaledVector(palm, p).addScaledVector(toFrog, -t);
    this.rig.aimThumb("R", [mix(0.8, 0.5, 0.25), mix(0.95, 0.3, 0), mix(0.9, -0.1, -0.1)]);
  }

  private setWorld(o: Object3D, p: Vector3, q: Quaternion) {
    const inv = worldQuat(this.object).invert();
    o.position.copy(this.object.worldToLocal(p.clone()));
    o.quaternion.copy(inv.multiply(q));
  }
}

/** 지금 소리가 나고 있는 키. 뗀 뒤에도 최소 시간은 채운다. */
function soundingNote({ manual, clock }: PlayerInput): ManualNote | null {
  if (!manual) return null;
  if (manual.releasedAt === null) return manual;
  return clock < Math.max(manual.releasedAt, manual.at + MIN_STROKE) ? manual : null;
}

function darken(o: Object3D, amount: number) {
  o.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    const m = (mesh.material as MeshStandardMaterial).clone();
    m.color.multiplyScalar(amount);
    mesh.material = m;
  });
}

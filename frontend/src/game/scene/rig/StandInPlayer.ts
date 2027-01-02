import { Group, Object3D, Quaternion, Vector3 } from "three";
import { createBaton, createFlute, createMallet } from "../props/instrumentBlockout";
import { damp, handBasis, setWorldQuat, shareTwist, smoothstep, solveTwoBone, worldPos, worldQuat } from "./boneMath";
import { moodOf } from "./gaze";
import type { Look } from "./appearance";
import { FINGERS, MusicianRig, type Side } from "./MusicianRig";
import { type Bow, holdIn, takeBow } from "./takeBow";
import { GazeControl, type PlayerInput, swayBody } from "./posture";

export type StandInRole = "flute" | "piano" | "marimba" | "timpani" | "conductor";

/** 손 하나의 목표. 좌표와 방향은 모두 frame 기준이다. */
type Hand = { at: Vector3; fingers: Vector3; palm: Vector3; curl: number; stick?: Vector3 };
type Pose = {
  seated: boolean;
  /** chest면 상체가 흔들릴 때 손도 함께 움직이고, root면 악기 앞에 고정된다 */
  frame: "chest" | "root";
  head: { yaw: number; pitch: number; roll: number };
  /** lowered는 게임 오버 때 1이 된다 */
  hands: (beat: number, play: number, lowered: number) => Record<Side, Hand>;
};

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** 박마다 한 번 내려치고 튀어 오르는 높이(0~1) */
const strike = (beat: number) => Math.abs(Math.sin(beat * Math.PI)) ** 0.7;

/** 4박 지휘 궤적: 아래 → 안쪽 → 바깥쪽 → 위 */
const PATTERN = [v(0.03, -0.2, 0.05), v(0.12, -0.06, 0), v(-0.14, -0.04, 0), v(0, 0.17, -0.04)];
function beatPath(beat: number) {
  const i = Math.floor(beat);
  const at = (n: number) => PATTERN[((n % 4) + 4) % 4];
  const t = smoothstep(beat - i);
  return at(i).clone().lerp(at(i + 1), t).add(v(0, Math.sin(t * Math.PI) * 0.06, 0));
}

const mallets = (height: number, reach: number, spread: number, rate: number, travel: number) => (beat: number, play: number): Record<Side, Hand> => {
  const hand = (side: Side): Hand => {
    const x = side === "L" ? 1 : -1;
    const b = beat * rate + (side === "L" ? 0 : 0.5);
    const up = strike(b) * play;
    const walk = Math.sin(beat * 0.8 + x) * travel * play;
    return {
      at: v(spread * x + walk, height + up * 0.09, reach),
      fingers: v(-0.12 * x, -0.1 + up * 0.35, 1),
      palm: v(-0.35 * x, -1, 0),
      curl: 1.15,
      stick: v(-0.2 * x, -0.38 + up * 0.5, 1),
    };
  };
  return { L: hand("L"), R: hand("R") };
};

const POSES: Record<StandInRole, Pose> = {
  flute: {
    seated: true,
    frame: "chest",
    head: { yaw: 6, pitch: 8, roll: 6 },
    hands: () => ({
      L: { at: v(-0.05, 0.14, 0.27), fingers: v(-0.75, 0.55, -0.15), palm: v(-0.2, 0.1, -1), curl: 0.75 },
      R: { at: v(-0.3, 0.07, 0.13), fingers: v(-0.15, 0.55, 0.8), palm: v(0.1, -0.75, 0.6), curl: 0.6 },
    }),
  },
  piano: {
    seated: true,
    frame: "root",
    head: { yaw: 0, pitch: 16, roll: 0 },
    hands: (beat, play) => {
      const hand = (side: Side): Hand => {
        const x = side === "L" ? 1 : -1;
        const press = strike(beat * (side === "L" ? 1 : 2)) * play;
        return {
          at: v(0.2 * x + Math.sin(beat * 0.6 + x) * 0.1 * play, 0.8 + press * 0.025, 0.36),
          fingers: v(0, -0.12, 1),
          palm: v(0, -1, -0.1),
          curl: 0.42,
        };
      };
      return { L: hand("L"), R: hand("R") };
    },
  },
  marimba: { seated: false, frame: "root", head: { yaw: 0, pitch: 24, roll: 0 }, hands: mallets(1.13, 0.27, 0.2, 2, 0.14) },
  timpani: { seated: false, frame: "root", head: { yaw: 0, pitch: 14, roll: 0 }, hands: mallets(1.13, 0.3, 0.24, 1, 0) },
  conductor: {
    seated: false,
    frame: "root",
    head: { yaw: 0, pitch: 6, roll: 0 },
    hands: (beat, play, lowered) => {
      const p = beatPath(beat).multiplyScalar(play).add(v(0, -0.5 * lowered, -0.06 * lowered));
      return {
        R: { at: v(-0.36 + p.x, 1.45 + p.y, 0.26 + p.z), fingers: v(0.15, 0.25, 1), palm: v(0.35, -1, 0), curl: 1, stick: v(0.25, 0.75 - 1.5 * lowered, 1) },
        L: { at: v(0.4 - p.x * 0.7, 1.42 + p.y * (0.7 + 0.3 * lowered), 0.24), fingers: v(-0.1, 0.55, 0.8), palm: v(-0.55, -0.6, 0.3), curl: 0.3 },
      };
    },
  },
};

/**
 * 배치 확인용 임시 연주자. 자세와 덩치만 맞고 음표에 맞춘 운지는 없다.
 * 악기별 연주 클래스가 완성되면 하나씩 바꿔 낀다.
 */
export class StandInPlayer {
  readonly object = new Object3D();
  readonly reachError = { L: 0, R: 0 };
  private readonly rig: MusicianRig;
  private readonly pose: Pose;
  private readonly gaze: GazeControl;
  private readonly sticks: Partial<Record<Side, Group>> = {};
  private readonly flute?: Group;
  private play = 0;
  private energy = 0.4;
  private lowered = 0;

  constructor(source: Object3D, readonly role: StandInRole, private readonly phase = 0, look: Look = { body: "man" }) {
    this.rig = new MusicianRig(source, look);
    this.pose = POSES[role];
    this.gaze = new GazeControl(role === "conductor" ? 0 : phase, this.pose.head);
    this.object.add(this.rig.root);
    if (role === "marimba" || role === "timpani") {
      for (const side of ["L", "R"] as const) this.object.add((this.sticks[side] = createMallet(role)));
    }
    if (role === "conductor") this.object.add((this.sticks.R = createBaton()));
    if (role === "flute") this.object.add((this.flute = createFlute()));
  }

  /** 일어서서 인사한다. update 바로 뒤에 부른다. 채와 지휘봉, 플루트는 손에 든 채로 내린다 */
  takeBow(bow: Bow, watcher: Vector3) {
    const sticks = Object.entries(this.sticks) as [Side, Group][];
    const props = [...sticks.map(([, stick]) => stick), ...(this.flute ? [this.flute] : [])];
    takeBow(this.rig, this.object, bow, watcher, this.gaze, props, () => {
      for (const [side, stick] of sticks) holdIn(this.rig, this.object, stick, side, v(0, 0, 1), v(0, -1, 0.3), 0);
      if (this.flute) holdIn(this.rig, this.object, this.flute, "R", v(0, 0, 1), v(0.1, -1, 0.2), 0);
    });
  }

  update(input: PlayerInput) {
    const mood = moodOf(input.gauge);
    this.play = damp(this.play, mood === "over" || input.songTime === null ? 0 : 1, 3, input.dt);
    this.energy = damp(this.energy, mood === "immersed" ? 1 : mood === "calm" ? 0.55 : 0.3, 1.5, input.dt);

    this.lowered = damp(this.lowered, mood === "over" ? 1 : 0, 1.6, input.dt);

    this.object.updateWorldMatrix(true, false);
    this.rig.reset();
    this.gaze.update(this.object, input, mood);
    swayBody(this.rig, this.object, input, this.phase, 0.15 + this.energy * this.play * 0.85, this.gaze.torsoYaw);
    if (this.pose.seated) this.rig.sit();
    else this.rig.stand();
    this.rig.root.updateWorldMatrix(true, true);

    const beat = ((input.songTime ?? 0) * input.bpm) / 60;
    const frame = this.pose.frame === "chest" ? this.rig.bone("Chest") : this.object;
    const origin = worldPos(frame);
    const q = worldQuat(frame);
    const chestQ = worldQuat(this.rig.bone("Chest"));
    const hands = this.pose.hands(beat, this.play, smoothstep(this.lowered));
    // 서서 치는 연주자가 뒤를 돌아보면 손도 상체를 조금 따라간다
    const follow = this.pose.seated ? 0 : this.gaze.torsoYaw * 0.8;
    const dir = (d: Vector3) => d.clone().applyQuaternion(q).normalize();

    for (const side of ["L", "R"] as const) {
      const hand = hands[side];
      const wrist = hand.at.clone().applyAxisAngle(v(0, 1, 0), follow).applyQuaternion(q).add(origin);
      const arm = this.rig.arms[side];
      this.rig.reachShoulder(side, wrist, 0.7);
      const pole = v(side === "L" ? 0.75 : -0.75, -1, -0.35).applyQuaternion(chestQ);
      this.reachError[side] = solveTwoBone(arm, wrist, pole);
      const wristQ = handBasis(dir(hand.fingers), dir(hand.palm));
      shareTwist(arm.lower, wristQ, 0.55);
      setWorldQuat(this.rig.bone(`Wrist${side}`), wristQ);
      for (const f of FINGERS) this.rig.curl(side, f, [hand.curl, hand.curl * 1.15, hand.curl * 0.7]);

      const stick = this.sticks[side];
      if (stick && hand.stick) {
        const grip = worldPos(this.rig.bone(`Middle2${side}`)).addScaledVector(dir(hand.palm), 0.022);
        stick.position.copy(this.object.worldToLocal(grip));
        const local = hand.stick.clone().normalize();
        stick.quaternion.setFromUnitVectors(v(0, 0, 1), this.pose.frame === "root" ? local : local.applyQuaternion(q));
      }
    }

    if (this.flute) {
      const at = v(0.07, 0.235, 0.165).applyQuaternion(q).add(origin);
      this.flute.position.copy(this.object.worldToLocal(at));
      const along = dir(v(-0.95, -0.2, 0.06)).applyQuaternion(worldQuat(this.object).invert());
      this.flute.quaternion.copy(new Quaternion().setFromUnitVectors(v(0, 0, 1), along));
    }
    this.gaze.poseHead(this.rig, input.watcher);
  }
}

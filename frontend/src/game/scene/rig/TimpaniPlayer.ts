import { type Mesh, type MeshStandardMaterial, MathUtils, Object3D, Vector3 } from "three";
import { MALLET, createKettledrum, createTimpaniMallet } from "../props/timpaniModel";
import type { Look } from "./appearance";
import { damp, handBasis, setWorldQuat, shareTwist, smoothstep, solveTwoBone, worldQuat } from "./boneMath";
import { moodOf } from "./gaze";
import { FINGERS, MusicianRig, type Side } from "./MusicianRig";
import { type PlayerInput, swayBody } from "./posture";

/** 북을 한 번 쳤다. drum은 왼쪽(낮은 음)부터 0~3, at은 친 순간(clock 기준). 롤이면 duration 동안 굴린다 */
export type DrumHit = { drum: number; at: number; duration: number; roll: boolean };

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** 가죽의 높이와 북 네 개의 자리(m). 내 몸 기준이고 +X가 왼쪽이다. 화면 가운데의 레인을 피해 둘씩 양옆에 둔다 */
const TOP = 1.44;
/** 가죽에서 무대 바닥까지. 내 몸은 어깨가 화면에 걸리지 않게 바닥보다 낮춰 두어 TOP과 다르다 */
const STAND = 1.4;
export const DRUMS = [
  { x: 0.78, z: 0.6, r: 0.24 },
  { x: 0.67, z: 1.03, r: 0.222 },
  { x: -0.66, z: 1.02, r: 0.206 },
  { x: -0.76, z: 0.62, r: 0.192 },
] as const;
/** 몸 가까운 쪽에서 가죽 가장자리와 이만큼(반지름 비율) 떨어진 곳을 친다. 팀파니는 한가운데를 치지 않는다 */
const SPOT = 0.42;
/** 칠 때 채가 아래로 기우는 각도(라디안)와, 들었을 때 더 세우는 각도 */
const DIP = 0.2;
const LIFT = 0.45;
/** 채가 내려오는 시간과 튀어 오르는 시간(초). 소리는 누르는 즉시 나므로 내려오는 시간은 아주 짧다 */
const DOWN = 0.03;
const UP = 0.2;
/** 롤을 굴릴 때 1초에 치는 횟수. 먼 북에는 반대 손이 닿지 않아 한 손으로 굴린다 */
const ROLL_RATE = 9;
/** 가죽이 떨리는 크기(m)와 빠르기, 잦아드는 시간(초) */
const RIPPLE = { depth: 0.006, rate: 95, decay: 0.16 };

type Hand = { side: Side; drum: number; at: number; from: number; lift: number; aim: Vector3; stick: Object3D };

/** 팀파니를 치는 내 몸. 1인칭으로만 쓰고, 악보가 아니라 키 입력으로만 움직인다. */
export class TimpaniPlayer {
  readonly object = new Object3D();
  /** 가죽의 높이 */
  readonly top = TOP;
  /** 팔이 짧아서 손목이 목표에 못 미친 거리(m) */
  readonly reachError = { L: 0, R: 0 };
  private readonly rig: MusicianRig;
  private readonly drums = DRUMS.map(({ x, z, r }) => {
    const drum = createKettledrum(r, STAND);
    drum.object.position.set(x, TOP, z);
    drum.object.rotation.y = Math.atan2(x, z); // 페달이 내 쪽을 본다
    return { ...drum, tone: (drum.head.material as MeshStandardMaterial).color.clone(), hit: -10 };
  });
  private readonly hands: Record<Side, Hand>;
  private play = 0;

  constructor(source: Object3D, look: Look = { body: "man" }) {
    this.rig = new MusicianRig(source, look);
    this.rig.slimFingers(0.82);
    const hand = (side: Side, drum: number): Hand => ({ side, drum, at: -10, from: 1, lift: 1, aim: spotOf(drum, side), stick: createTimpaniMallet() });
    this.hands = { L: hand("L", 1), R: hand("R", 2) };
    this.object.add(this.rig.root, ...this.drums.map((d) => d.object), this.hands.L.stick, this.hands.R.stick);
  }

  setFirstPerson(on: boolean) {
    this.rig.setArmsOnly(on);
  }

  /** 채 머리의 위치(내 몸 기준) */
  tip(side: Side) {
    const { stick } = this.hands[side];
    return v(0, 0, MALLET.length).applyQuaternion(stick.quaternion).add(stick.position);
  }

  /** hits는 북마다 마지막으로 친 것 */
  update(input: PlayerInput, hits: readonly (DrumHit | undefined)[]) {
    const { clock, dt } = input;
    const resting = input.rest || moodOf(input.gauge) === "over";
    this.play = damp(this.play, resting ? 0 : 1, 3, dt);

    // 한 손이 맡은 두 북을 한 프레임 안에 다 쳤으면 나중에 친 쪽으로 간다
    const fresh = hits.filter((hit) => hit !== undefined && hit.at !== this.drums[hit.drum].hit) as DrumHit[];
    for (const hit of fresh.sort((a, b) => a.at - b.at)) {
      // 왼쪽 두 북은 왼손, 오른쪽 두 북은 오른손으로 친다. 키를 누르는 손과 같다
      const hand = this.hands[hit.drum < 2 ? "L" : "R"];
      hand.drum = hit.drum;
      hand.at = hit.at;
      hand.from = hand.lift;
      this.drums[hit.drum].hit = hit.at;
    }

    this.object.updateWorldMatrix(true, false);
    this.rig.reset();
    swayBody(this.rig, this.object, input, 0.5, 0.12);
    this.rig.stand();
    this.rig.root.updateWorldMatrix(true, true);

    for (const hand of Object.values(this.hands)) this.poseHand(hand, hits[hand.drum], input);
    this.shake(hits, clock);
  }

  private poseHand(hand: Hand, hit: DrumHit | undefined, { clock, dt }: PlayerInput) {
    const since = clock - hand.at;
    const rolling = hit !== undefined && hit.roll && hit.at === hand.at && since < hit.duration;
    if (rolling && since > DOWN) hand.lift = 0.3 * Math.abs(Math.sin((since - DOWN) * Math.PI * ROLL_RATE));
    else if (since < DOWN) hand.lift = MathUtils.lerp(hand.from, 0, since / DOWN);
    else {
      // 가죽에서 바로 튀어 오르고, 위에서 천천히 멈춘다
      const t = MathUtils.clamp((since - DOWN) / UP, 0, 1);
      hand.lift = since < 2 ? Math.max(1 - (1 - t) ** 2.4, 0) : 1;
    }
    hand.aim.lerp(spotOf(hand.drum, hand.side), 1 - Math.exp(-(since < DOWN * 2 ? 90 : 18) * dt));
    // 기다리는 동안 채 끝이 숨 쉬듯 조금 움직인다
    const idle = smoothstep((since - 0.5) / 1) * Math.sin(clock * 1.9 + (hand.side === "L" ? 0 : 1.3)) * 0.06;
    const lift = hand.lift + idle * hand.lift;

    const down = 1 - smoothstep(this.play);
    const x = hand.side === "L" ? 1 : -1;
    const base = v(0.2 * x, 0, 0.12);
    const flat = hand.aim.clone().sub(base).setY(0).normalize();
    const angle = DIP - lift * LIFT + down * 0.5;
    const along = flat.clone().multiplyScalar(Math.cos(angle)).add(v(0, -Math.sin(angle), 0));
    // 닿는 순간의 손 위치를 기준으로, 손목으로 채를 들면서 손도 조금 들린다
    const contact = flat.clone().multiplyScalar(-Math.cos(DIP) * MALLET.length).add(v(0, Math.sin(DIP) * MALLET.length, 0));
    const grip = hand.aim.clone().add(contact).add(v(0, lift * 0.035 - down * 0.32, 0));

    hand.stick.position.copy(grip);
    hand.stick.quaternion.setFromUnitVectors(v(0, 0, 1), along);
    this.holdStick(hand.side, grip, along);
  }

  /** 손바닥을 아래로 두고 엄지와 검지로 채를 쥔다 */
  private holdStick(side: Side, grip: Vector3, along: Vector3) {
    const q = worldQuat(this.object);
    const dir = (d: Vector3) => d.clone().applyQuaternion(q).normalize();
    const x = side === "L" ? 1 : -1;
    const inward = v(-along.z, 0, along.x).multiplyScalar(-x).normalize();
    const down = new Vector3().crossVectors(along, v(along.z, 0, -along.x)).normalize();
    if (down.y > 0) down.negate();
    const fingers = along.clone().addScaledVector(inward, 0.28).addScaledVector(down, 0.12);
    const palm = down.clone().addScaledVector(inward, 0.3);
    const wristQ = handBasis(dir(fingers), dir(palm));
    const knuckle = this.object.localToWorld(grip.clone().addScaledVector(down, -0.03).addScaledVector(along, -0.02));
    const wrist = knuckle.sub(this.rig.knuckleOffset(side, "Index").applyQuaternion(wristQ));

    this.rig.reachShoulder(side, wrist, 0.9);
    const pole = v(0.75 * x, -1, -0.1).applyQuaternion(worldQuat(this.rig.bone("Chest")));
    const arm = this.rig.arms[side];
    this.reachError[side] = solveTwoBone(arm, wrist, pole);
    shareTwist(arm.lower, wristQ, 0.55);
    setWorldQuat(this.rig.bone(`Wrist${side}`), wristQ);
    FINGERS.forEach((f, i) => this.rig.curl(side, f, [0.95 + i * 0.1, 1.45, 0.9]));
    const at = (a: number, d: number, n: number) =>
      this.object.localToWorld(grip.clone().addScaledVector(along, a).addScaledVector(down, d).addScaledVector(inward, n));
    this.rig.pointThumb(side, [at(-0.04, 0.005, 0.03), at(0, 0, 0.018), at(0.05, -0.002, 0.008)]);
  }

  /** 친 북의 가죽이 떨리고 잠깐 밝아진다 */
  private shake(hits: readonly (DrumHit | undefined)[], clock: number) {
    this.drums.forEach((drum, i) => {
      const hit = hits[i];
      const rolled = hit?.roll && clock - hit.at < hit.duration;
      const since = rolled ? ((clock - hit.at) % (1 / ROLL_RATE)) + 0.02 : clock - drum.hit;
      const k = since < 0 ? 0 : Math.exp(-since / RIPPLE.decay);
      drum.head.position.y = -Math.cos(since * RIPPLE.rate) * k * RIPPLE.depth;
      ((drum.head as Mesh).material as MeshStandardMaterial).color.copy(drum.tone).multiplyScalar(1 + k * 0.35);
    });
  }
}

/** 채 머리가 닿는 곳. 가죽 위 머리 반지름만큼 떠 있어야 표면에 닿는다 */
function spotOf(drum: number, side: Side) {
  const { x, z, r } = DRUMS[drum];
  const toMe = v((side === "L" ? 0.1 : -0.1) - x, 0, 0.1 - z).normalize();
  return v(x, TOP + MALLET.head, z).addScaledVector(toMe, r * (1 - SPOT));
}

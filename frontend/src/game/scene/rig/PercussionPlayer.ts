import { type MeshStandardMaterial, MathUtils, Object3D, Vector3 } from "three";
import { BEATER, YARN, createBassDrum, createBeater, createSuspendedCymbal, createYarnMallet } from "../props/percussionModel";
import type { Look } from "./appearance";
import { damp, smoothstep } from "./boneMath";
import { moodOf } from "./gaze";
import { holdStick } from "./holdStick";
import { MusicianRig, type Side } from "./MusicianRig";
import { type PlayerInput, swayBody } from "./posture";
import type { DrumHit } from "./TimpaniPlayer";

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/**
 * 큰북과 심벌의 자리(m). 내 몸 기준이고 +X가 왼쪽이다.
 * 가로 레인이 화면 가운데를 지나므로 둘 다 그 띠보다 아래, 양옆에 보이게 둔다. tilt는 내 쪽으로 기운 각도다.
 */
export const BASS_DRUM = { x: 0.56, y: 1.36, z: 0.86, r: 0.34, depth: 0.4, tilt: 0.4 };
export const CYMBAL_AT = { x: -0.54, y: 1.44, z: 0.84, r: 0.25, tilt: 0.3 };
/** 악기 높이의 기준(내 몸의 원점)에서 무대 바닥까지. 내 몸은 어깨가 화면에 걸리지 않게 바닥보다 낮춰 두었다 */
const SUNK = 0.04;
/** 닿는 곳. 가운데에서 내 쪽으로 반지름의 이만큼 떨어져 있다. 큰북은 가운데를 살짝 비키고 심벌은 가장자리 쪽을 친다 */
const SPOT = { drum: 0.08, cymbal: 0.66 };
/** 닿을 때 채가 아래로 기우는 각도(라디안)와, 들었을 때 더 세우는 각도 */
const SWING: Record<Side, { dip: number; lift: number }> = { L: { dip: 0.08, lift: 0.5 }, R: { dip: 0.16, lift: 0.5 } };
/** 채가 내려오는 시간과 튀어 오르는 시간(초). 소리는 누르는 즉시 나므로 내려오는 시간은 아주 짧다 */
const DOWN = 0.03;
const UP = 0.24;
/** 큰북 가죽이 부푸는 높이(m)와 빠르기, 잦아드는 시간(초) */
const RIPPLE = { depth: 0.016, rate: 62, decay: 0.24 };
/** 심벌이 흔들리는 빠르기(라디안/초)와 잦아드는 정도, 한 번 칠 때 받는 속도(라디안/초) */
const ROCK = { rate: 11, damping: 2.6, push: 2.6 };
const GLOW = { strength: 0.22, decay: 0.28 };

type Hand = { side: Side; at: number; from: number; lift: number; aim: Vector3; length: number; stick: Object3D };

/** 왼손으로 큰북, 오른손으로 세워 둔 심벌을 치는 내 몸. 악보가 아니라 키 입력으로만 움직인다. */
export class PercussionPlayer {
  readonly object = new Object3D();
  /** 팔이 짧아서 손목이 목표에 못 미친 거리(m) */
  readonly reachError = { L: 0, R: 0 };
  /** 심벌이 지금 기운 각도(라디안). 0이면 가만히 있는 것이다 */
  rock = 0;
  private spin = 0;
  private pushed = -10;
  private play = 0;
  private readonly rig: MusicianRig;
  private readonly drum = createBassDrum(BASS_DRUM.r, BASS_DRUM.depth, BASS_DRUM.tilt, BASS_DRUM.y - SUNK);
  private readonly cymbal = createSuspendedCymbal(CYMBAL_AT.r, CYMBAL_AT.tilt, CYMBAL_AT.y - SUNK);
  private readonly skin = this.drum.head.material as MeshStandardMaterial;
  private readonly tone = this.skin.color.clone();
  private readonly hands: Record<Side, Hand>;

  constructor(source: Object3D, look: Look = { body: "man" }) {
    this.rig = new MusicianRig(source, look);
    this.rig.slimFingers(0.82);
    for (const [prop, { x, y, z }] of [[this.drum, BASS_DRUM], [this.cymbal, CYMBAL_AT]] as const) {
      prop.object.position.set(x, y, z);
      prop.object.rotation.y = Math.atan2(x, z + 0.4); // 앞면이 내 눈 쪽을 본다
    }
    const hand = (side: Side, aim: Vector3, length: number, stick: Object3D): Hand => ({ side, at: -10, from: 1, lift: 1, aim, length, stick });
    this.hands = {
      L: hand("L", this.drumSpot(), BEATER.length, createBeater()),
      R: hand("R", this.cymbalSpot(), YARN.length, createYarnMallet()),
    };
    this.object.add(this.rig.root, this.drum.object, this.cymbal.object, this.hands.L.stick, this.hands.R.stick);
  }

  setFirstPerson(on: boolean) {
    this.rig.setArmsOnly(on);
  }

  /** 채 머리의 위치(내 몸 기준) */
  tip(side: Side) {
    const { stick, length } = this.hands[side];
    return v(0, 0, length).applyQuaternion(stick.quaternion).add(stick.position);
  }

  /** 칠 때 채 머리가 있어야 하는 곳(내 몸 기준) */
  spot(side: Side) {
    return this.hands[side].aim.clone();
  }

  /** hits[0]은 큰북, hits[1]은 심벌을 마지막으로 친 것 */
  update(input: PlayerInput, hits: readonly (DrumHit | undefined)[]) {
    const { clock, dt } = input;
    const resting = input.rest || moodOf(input.gauge) === "over";
    this.play = damp(this.play, resting ? 0 : 1, 3, dt);
    for (const [i, side] of (["L", "R"] as const).entries()) {
      const hit = hits[i];
      const hand = this.hands[side];
      if (!hit || hit.at === hand.at) continue;
      hand.at = hit.at;
      hand.from = hand.lift;
    }

    this.object.updateWorldMatrix(true, false);
    this.rig.reset();
    swayBody(this.rig, this.object, input, 0.5, 0.12);
    this.rig.stand();
    this.rig.root.updateWorldMatrix(true, true);
    for (const hand of Object.values(this.hands)) this.poseHand(hand, input);
    this.shakeDrum(clock);
    this.shakeCymbal(clock, dt);
  }

  private poseHand(hand: Hand, { clock }: PlayerInput) {
    const { side, length, aim } = hand;
    const since = clock - hand.at;
    if (since < DOWN) hand.lift = MathUtils.lerp(hand.from, 0, since / DOWN);
    else {
      // 닿자마자 튀어 오르고, 위에서 천천히 멈춘다
      const t = MathUtils.clamp((since - DOWN) / UP, 0, 1);
      hand.lift = 1 - (1 - t) ** 2.4;
    }
    // 기다리는 동안 채 끝이 숨 쉬듯 조금 움직인다
    const idle = smoothstep((since - 0.5) / 1) * Math.sin(clock * 1.9 + (side === "L" ? 0 : 1.3)) * 0.06;
    const lift = hand.lift + idle * hand.lift;
    const down = 1 - smoothstep(this.play);

    const { dip, lift: raise } = SWING[side];
    const flat = aim.clone().sub(v(side === "L" ? 0.2 : -0.2, 0, 0.12)).setY(0).normalize();
    const pointing = (angle: number) => flat.clone().multiplyScalar(Math.cos(angle)).add(v(0, -Math.sin(angle), 0));
    const along = pointing(dip - lift * raise + down * 0.5);
    // 닿는 순간의 손 위치를 기준으로, 손목으로 채를 들면서 손도 조금 들린다. 쉴 때는 몸 쪽으로 내린다
    const hold = aim.clone().addScaledVector(pointing(dip), -length).add(v(0, lift * 0.035 - down * 0.32, 0)).addScaledVector(flat, -down * 0.12);

    hand.stick.position.copy(hold);
    hand.stick.quaternion.setFromUnitVectors(v(0, 0, 1), along);
    this.reachError[side] = holdStick(this.rig, this.object, side, hold, along);
  }

  /** 가죽이 부풀었다 꺼지며 떨리고 잠깐 밝아진다 */
  private shakeDrum(clock: number) {
    const since = clock - this.hands.L.at - DOWN;
    const k = since < 0 ? 0 : Math.exp(-since / RIPPLE.decay);
    // 잦아든 뒤에는 꼭짓점을 다시 계산하지 않는다
    if (k > 0.005) this.drum.swell(-Math.cos(since * RIPPLE.rate) * k * RIPPLE.depth);
    this.skin.color.copy(this.tone).multiplyScalar(1 + k * 0.35);
  }

  /** 채가 누른 쪽이 내려갔다가 축을 중심으로 출렁인다. 이어서 치면 흔들림이 쌓인다 */
  private shakeCymbal(clock: number, dt: number) {
    const { at } = this.hands.R;
    const since = clock - at - DOWN;
    if (since >= 0 && this.pushed !== at) {
      this.pushed = at;
      this.spin = MathUtils.clamp(this.spin + ROCK.push, -ROCK.push, ROCK.push * 1.4);
    }
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      this.spin += (-1 * ROCK.rate * ROCK.rate * this.rock - 2 * ROCK.damping * this.spin) * step;
      this.rock += this.spin * step;
    }
    const k = since < 0 ? 0 : Math.exp(-since / GLOW.decay);
    // 내 쪽(-Z) 가장자리가 내려가는 방향이 음수다. 친 직후에는 잘게 떨린다
    this.cymbal.plate.rotation.set(-this.rock, 0, this.rock * 0.35 + Math.sin(clock * 90) * 0.012 * k);
    this.cymbal.metal.emissiveIntensity = GLOW.strength * k;
  }

  private drumSpot() {
    const at = v(0, BEATER.head, -BASS_DRUM.r * SPOT.drum);
    return this.toBody(this.drum.face, this.drum.object, at);
  }

  private cymbalSpot() {
    const d = CYMBAL_AT.r * SPOT.cymbal;
    return this.toBody(this.cymbal.axis, this.cymbal.object, v(0, this.cymbal.surface(d) + YARN.head, -d));
  }

  private toBody(part: Object3D, prop: Object3D, at: Vector3) {
    return at.applyEuler(part.rotation).applyEuler(prop.rotation).add(prop.position);
  }
}

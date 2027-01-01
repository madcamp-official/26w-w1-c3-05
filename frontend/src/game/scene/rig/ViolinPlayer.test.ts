import { Quaternion, type Object3D, type SkinnedMesh, Vector3 } from "three";
import { MY_HOLD, MY_LOOK } from "../layout";
import { beforeAll, describe, expect, it } from "vitest";
import type { Note } from "../../score/types";
import { KEY_NOTES } from "../../score/keys";
import { DEMO_BPM, DEMO_LENGTH, canonDemo } from "../../score/canonDemo";
import { loadModel } from "../testModels";
import { BOW_MAX, BOW_MIN, fingeringOf, planBowing, strokeAt } from "./bowing";
import type { PlayerInput } from "./posture";
import { ViolinPlayer } from "./ViolinPlayer";

const WATCHER = new Vector3(0, 1.22, 0);
let source: Record<"man" | "woman", Object3D>;

beforeAll(async () => {
  source = { man: await loadModel("man"), woman: await loadModel("woman") };
});

function seated(body: "man" | "woman" = "man", height = 1) {
  const player = new ViolinPlayer(source[body], canonDemo, 0, { body, height });
  player.object.position.set(0.95, 0, 1.75);
  player.object.rotation.y = (-62 * Math.PI) / 180;
  return player;
}

const input = (over: Partial<PlayerInput>): PlayerInput => ({
  songTime: null, clock: 0, dt: 1 / 60, gauge: 70, bpm: DEMO_BPM, watcher: WATCHER, glanceUntil: -1, manual: null, ...over,
});

/** 얼굴 정면과 사용자 방향 사이의 각도(도) */
function faceAngle(player: ViolinPlayer) {
  const head = player.object.getObjectByName("Head")!;
  const face = new Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new Quaternion()));
  const to = WATCHER.clone().sub(head.getWorldPosition(new Vector3()));
  return (face.angleTo(to) * 180) / Math.PI;
}

describe("활 계획", () => {
  it("음표마다 방향을 바꾸고 팔이 닿는 범위를 벗어나지 않는다", () => {
    const strokes = planBowing(canonDemo);
    expect(strokes).toHaveLength(canonDemo.length);
    for (const [i, s] of strokes.entries()) {
      for (const at of [s.from, s.to]) {
        expect(at).toBeGreaterThanOrEqual(BOW_MIN);
        expect(at).toBeLessThanOrEqual(BOW_MAX);
      }
      expect(Math.abs(s.to - s.from)).toBeGreaterThan(0.1);
      if (i) expect(Math.sign(s.to - s.from)).toBe(-Math.sign(strokes[i - 1].to - strokes[i - 1].from));
    }
  });

  it("쉬는 구간과 곡이 끝난 뒤에는 활 동작이 없다", () => {
    const strokes = planBowing(canonDemo);
    expect(strokeAt(strokes, -0.1)).toBeNull();
    expect(strokeAt(strokes, 0)?.note.pitch).toBe("F#5");
    expect(strokeAt(strokes, DEMO_LENGTH + 0.1)).toBeNull();
  });
});

describe("바이올린 단원", () => {
  it.each([
    [95, "man", 1],
    [10, "man", 0.97],
    [95, "woman", 1],
    [10, "woman", 0.96],
  ] as const)("인내심 %i, %s, 키 %f배: 곡 내내 두 손이 악기에 붙어 있고 손가락이 줄에 닿는다", (gauge, body, height) => {
    const player = seated(body, height);
    const strokes = planBowing(canonDemo);
    const worst = { L: 0, R: 0 };
    let pressed = 0;
    for (let t = 0; t < DEMO_LENGTH; t += 1 / 60) {
      player.update(input({ songTime: t, clock: t, gauge }));
      const stroke = strokeAt(strokes, t)!;
      const { finger } = fingeringOf(stroke.note.pitch);
      // 손가락이 내려올 시간(0.2초)을 준 뒤에 잰다
      if (finger > 0 && t - stroke.start > 0.2) pressed = Math.max(pressed, player.fingerError[finger - 1]);
      for (const side of ["L", "R"] as const) worst[side] = Math.max(worst[side], player.reachError[side]);
    }
    expect(pressed).toBeLessThan(0.004);
    expect(worst.L).toBeLessThan(0.005);
    expect(worst.R).toBeLessThan(0.005);
  });

  it("새끼손가락을 쓰는 음도 줄에 닿는다", () => {
    const high: Note = { noteId: 0, key: "K", pitch: "B5", sounds: [], startTime: 0, duration: 1, measure: 1, isRest: false };
    const player = new ViolinPlayer(source.man, [high]);
    for (let t = 0; t < 0.5; t += 1 / 60) player.update(input({ clock: t, songTime: t }));
    expect(player.fingerError[3]).toBeLessThan(0.004);
    expect(player.reachError.L).toBeLessThan(0.005);
  });

  it("틀리면 사용자를 쳐다보고 시간이 지나면 다시 악보로 돌아간다", () => {
    const player = seated();
    const run = (from: number, to: number) => {
      for (let t = from; t < to; t += 1 / 60) player.update(input({ songTime: t, clock: t, glanceUntil: 3 }));
      return faceAngle(player);
    };
    player.update(input({ songTime: 0 }));
    expect(faceAngle(player)).toBeGreaterThan(60);
    expect(run(1, 2)).toBeLessThan(12);
    expect(run(3, 6)).toBeGreaterThan(60);
  });
});

describe("내 바이올린", () => {
  const mine = () => new ViolinPlayer(source[MY_LOOK.body], [], 0, MY_LOOK, { self: true, hold: MY_HOLD });
  const press = (player: ViolinPlayer, i: number, seconds = 0.5) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      player.update(input({ clock: t, manual: { fingering: KEY_NOTES[i].fingering, at: 0, releasedAt: null } }));
    }
  };
  const tips = (player: ViolinPlayer) =>
    ["Index", "Middle", "Ring", "Pinky"].map((f) => player.object.getObjectByName(`${f}4L`)!.children[0].getWorldPosition(new Vector3()));

  it.each(KEY_NOTES.map((n, i) => [n.key, n.name, i] as const))("%s(%s): 짚는 손가락이 줄에 닿고 두 손이 악기에 붙어 있다", (_key, _name, i) => {
    const player = mine();
    press(player, i);
    const { finger } = KEY_NOTES[i].fingering;
    if (finger > 0) expect(player.fingerError[finger - 1]).toBeLessThan(0.004);
    expect(player.reachError.L).toBeLessThan(0.005);
    expect(player.reachError.R).toBeLessThan(0.005);
  });

  it("일곱 키의 왼손 모양이 모두 다르다", () => {
    const shapes = KEY_NOTES.map((_, i) => {
      const player = mine();
      press(player, i);
      return tips(player);
    });
    for (const [i, a] of shapes.entries()) {
      for (const b of shapes.slice(i + 1)) {
        expect(Math.max(...a.map((p, f) => p.distanceTo(b[f])))).toBeGreaterThan(0.006);
      }
    }
  });

  it("길게 눌러도 활이 범위를 벗어나지 않고, 떼면 활이 줄에서 뜬다", () => {
    const player = mine();
    const bow = () => player.object.children[2].getWorldPosition(new Vector3());
    press(player, 1, 6);
    expect(player.reachError.R).toBeLessThan(0.005);
    const on = bow();
    const note = { fingering: KEY_NOTES[1].fingering, at: 0, releasedAt: 6 };
    for (let t = 6; t < 7; t += 1 / 60) player.update(input({ clock: t, manual: note }));
    expect(bow().y - on.y).toBeGreaterThan(0.01);
  });

  it("1인칭에서는 팔만 남고, 다른 시점으로 가면 온몸이 돌아온다", () => {
    const player = mine();
    const visible = () => {
      let triangles = 0;
      player.object.children[0].traverse((o) => {
        const mesh = o as SkinnedMesh;
        if (mesh.isSkinnedMesh && mesh.visible) triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
      });
      return triangles;
    };
    const full = visible();
    player.setFirstPerson(true);
    expect(visible()).toBeGreaterThan(500);
    expect(visible()).toBeLessThan(full * 0.6);
    player.setFirstPerson(false);
    expect(visible()).toBe(full);
  });
});

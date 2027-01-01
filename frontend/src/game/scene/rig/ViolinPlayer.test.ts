import { Quaternion, type Object3D, type SkinnedMesh, Vector3 } from "three";
import { MY_HOLD, MY_LOOK } from "../layout";
import { beforeAll, describe, expect, it } from "vitest";
import type { Note } from "../../score/types";
import { KEY_NOTES } from "../../score/keys";
import { BPM, CHARTS, CHART_LENGTH, ENTRY } from "../../score/canon";
import { loadModel } from "../testModels";
import { BOW_MAX, BOW_MIN, fingeringOf, planBowing, strokeAt } from "./bowing";
import type { PlayerInput } from "./posture";
import { ViolinPlayer } from "./ViolinPlayer";

const chart = CHARTS.hard;
const WATCHER = new Vector3(0, 1.22, 0);
let source: Record<"man" | "woman", Object3D>;

beforeAll(async () => {
  source = { man: await loadModel("man"), woman: await loadModel("woman") };
});

function seated(body: "man" | "woman" = "man", height = 1) {
  const player = new ViolinPlayer(source[body], chart, 0, { body, height });
  player.object.position.set(0.95, 0, 1.75);
  player.object.rotation.y = (-62 * Math.PI) / 180;
  return player;
}

const input = (over: Partial<PlayerInput>): PlayerInput => ({
  songTime: null, clock: 0, dt: 1 / 60, gauge: 70, bpm: BPM, watcher: WATCHER, glanceUntil: -1, manual: null, ...over,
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
    const strokes = planBowing(chart);
    expect(strokes).toHaveLength(chart.length);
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
    const strokes = planBowing(chart);
    expect(strokeAt(strokes, -0.1)).toBeNull();
    expect(strokeAt(strokes, ENTRY - 0.1)).toBeNull(); // 앞의 두 마디는 쉰다
    expect(strokeAt(strokes, ENTRY)?.note.pitch).toBe("F#5");
    expect(strokeAt(strokes, CHART_LENGTH + 0.1)).toBeNull();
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
    const strokes = planBowing(chart);
    const worst = { L: 0, R: 0 };
    let pressed = 0;
    for (let t = ENTRY; t < CHART_LENGTH; t += 1 / 60) {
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
      player.update(input({ clock: t, manual: { fingering: KEY_NOTES[i].fingering, at: 0, duration: 10 } }));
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

  it.each(KEY_NOTES.filter((n) => n.fingering.finger > 0).map((n) => [n.key, n.fingering.finger] as const))(
    "%s: 짚는 손가락은 지판 위로 솟았다가 손끝을 세워 내려온다",
    (key, finger) => {
      const player = mine();
      press(player, KEY_NOTES.findIndex((n) => n.key === key));
      const violin = player.object.children[1];
      const name = ["Index", "Middle", "Ring", "Pinky"][finger - 1];
      const last = player.object.getObjectByName(`${name}4L`)!;
      const [joint, tip] = [last, last.children[0]].map((o) => violin.worldToLocal(o.getWorldPosition(new Vector3())));
      const down = new Vector3(0, -1, 0);
      expect((tip.clone().sub(joint).angleTo(down) * 180) / Math.PI).toBeLessThan(35);
      expect(Math.abs(tip.x)).toBeLessThan(0.017); // 지판 폭 안쪽
    },
  );

  it.each([...new Set(chart.map((n) => n.pitch))])("악보의 %s도 내 손이 닿는다", (pitch) => {
    const player = mine();
    const fingering = fingeringOf(pitch);
    for (let t = 0; t < 0.5; t += 1 / 60) player.update(input({ clock: t, manual: { fingering, at: 0, duration: 10 } }));
    if (fingering.finger > 0) expect(player.fingerError[fingering.finger - 1]).toBeLessThan(0.004);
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

  it("한 번 치면 활이 곧바로 움직이고, 음 길이가 끝나면 줄에서 뜬다", () => {
    const player = mine();
    const bow = () => player.object.children[2].getWorldPosition(new Vector3());
    const run = (from: number, to: number, manual: PlayerInput["manual"]) => {
      for (let t = from; t < to; t += 1 / 60) player.update(input({ clock: t, manual }));
      return bow();
    };
    const idle = run(0, 1, null);
    const note = { fingering: KEY_NOTES[1].fingering, at: 1, duration: 0.5 };
    const early = run(1, 1.1, note);
    expect(early.distanceTo(idle)).toBeGreaterThan(0.03); // 0.1초 안에 눈에 띄게 움직인다
    const on = run(1.1, 1.45, note);
    expect(run(1.45, 2.4, note).y - on.y).toBeGreaterThan(0.01);
  });

  it("음이 끝나도 다음 음까지 손가락을 짚고 있다", () => {
    const player = mine();
    const note = { fingering: KEY_NOTES[3].fingering, at: 0, duration: 0.3 };
    for (let t = 0; t < 2; t += 1 / 60) player.update(input({ clock: t, manual: note }));
    const pressed = tips(player);
    const rest = mine();
    for (let t = 0; t < 2; t += 1 / 60) rest.update(input({ clock: t }));
    expect(pressed[1].distanceTo(tips(rest)[1])).toBeGreaterThan(0.01);
  });

  it("빠르게 연달아 쳐도 활과 손이 악기에서 벗어나지 않는다", () => {
    const player = mine();
    const gap = 0.12; // 어려움의 16분음표보다 빠른 간격
    let manual: PlayerInput["manual"] = null;
    let worst = 0;
    for (let t = 0, n = -1; t < 6; t += 1 / 60) {
      if (Math.floor(t / gap) !== n) {
        n = Math.floor(t / gap);
        manual = { fingering: KEY_NOTES[(n * 3) % 7].fingering, at: t, duration: 0.2 };
      }
      player.update(input({ clock: t, manual }));
      worst = Math.max(worst, player.reachError.L, player.reachError.R);
    }
    expect(worst).toBeLessThan(0.005);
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

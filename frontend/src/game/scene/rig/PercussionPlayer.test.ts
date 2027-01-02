import { Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { BPM } from "../../score/canonInC";
import { loadModel } from "../testModels";
import { PercussionPlayer } from "./PercussionPlayer";
import type { PlayerInput } from "./posture";
import type { DrumHit } from "./TimpaniPlayer";

const input = (clock: number): PlayerInput => ({
  songTime: null, clock, dt: 1 / 60, gauge: 70, bpm: BPM, watcher: new Vector3(0, 1.86, -0.75), glanceUntil: -1, manual: null,
});
let model: Awaited<ReturnType<typeof loadModel>>;
beforeAll(async () => {
  model = await loadModel("man");
});

/** from초부터 to초까지 60fps로 움직이며 매 프레임 watch를 부른다 */
function run(player: PercussionPlayer, from: number, to: number, hits: (DrumHit | undefined)[], watch?: () => void) {
  for (let t = from; t <= to + 1e-6; t += 1 / 60) {
    player.update(input(t), hits);
    watch?.();
  }
}
const hit = (drum: number, at: number): DrumHit => ({ drum, at, duration: 0.5, roll: false });
const SIDES = ["L", "R"] as const;
/** 채 머리와 치는 곳 사이의 거리 */
const gap = (player: PercussionPlayer, side: "L" | "R") => player.tip(side).distanceTo(player.spot(side));

describe("PercussionPlayer", () => {
  it("F는 왼손이 큰북에, J는 오른손이 심벌에 0.05초 안에 닿았다가 튀어 오른다", () => {
    SIDES.forEach((side, i) => {
      const other = SIDES[1 - i];
      const player = new PercussionPlayer(model);
      run(player, 0, 1, []);
      const waiting = gap(player, side);
      const hits = Object.assign([], { [i]: hit(i, 1) });
      let near = Infinity;
      let otherNear = Infinity;
      run(player, 1, 1.05, hits, () => {
        near = Math.min(near, gap(player, side));
        otherNear = Math.min(otherNear, gap(player, other));
      });
      expect(near).toBeLessThan(0.03);
      expect(otherNear).toBeGreaterThan(0.1);
      run(player, 1.06, 1.5, hits);
      expect(gap(player, side)).toBeGreaterThan(waiting - 0.03);
    });
  });

  it("둘을 함께 치면 양손이 같이 내려간다", () => {
    const player = new PercussionPlayer(model);
    run(player, 0, 1, []);
    run(player, 1, 1 + 2 / 60, [hit(0, 1), hit(1, 1)]);
    for (const side of SIDES) expect(gap(player, side)).toBeLessThan(0.05);
  });

  it("치는 동안 손이 채에서 떨어지지 않는다", () => {
    const player = new PercussionPlayer(model);
    run(player, 0, 0.5, [hit(0, 0), hit(1, 0)], () => {
      for (const side of SIDES) expect(player.reachError[side], side).toBeLessThan(0.01);
    });
  });

  it("심벌은 쳤을 때만 흔들리고 3초 안에 멎으며, 빠르게 이어 쳐도 뒤집히지 않는다", () => {
    const player = new PercussionPlayer(model);
    run(player, 0, 0.5, [hit(0, 0)]);
    expect(player.rock).toBe(0);
    let most = 0;
    for (let n = 0; n < 16; n++) {
      const at = 1 + n * 0.12;
      run(player, at, at + 0.1, [undefined, hit(1, at)], () => (most = Math.max(most, Math.abs(player.rock))));
    }
    expect(most).toBeGreaterThan(0.1);
    expect(most).toBeLessThan(0.45);
    run(player, 3, 6, [undefined, hit(1, 1 + 15 * 0.12)]);
    expect(Math.abs(player.rock)).toBeLessThan(0.01);
  });
});
